import purchase from "../examples/golden-paths/purchase_request.json";
import { compileFormSchema } from "../src/modules/dynamicForms/formSchema.compiler";
import { evaluateForm } from "../src/modules/dynamicForms/formRuntime.engine";
import { asInputJson, canonicalFormSnapshot } from "../src/modules/dynamicForms/canonicalJson";
import { integrationAdminService } from "../src/modules/dynamicForms/integrationAdmin.service";
import { env } from "../src/config/env";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import test from "node:test";
import { once } from "node:events";
import { prisma } from "../src/config/prisma";
import { storageService } from "../src/core/storage/storage.service";
import { compileIntegrationMapping } from "../src/modules/dynamicForms/integrationMapping.compiler";
import { integrationSyncService } from "../src/modules/dynamicForms/integrationSync.service";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";

for (const scenario of ["success", "rateLimited", "tampered", "ambiguous", "uploadRetry", "missingReference", "changedMapping", "expiredWorker", "unkeyedLookup", "base64"] as const) {
test("ERP sync verifies pinned artifacts and reconciles without duplicate writes: " + scenario, { skip: !enabled }, async t => {
  const prefix = `erp-sync-${process.pid}-${Date.now()}`;
  let createCalls = 0; let uploadCalls = 0; let receivedIdempotency = "";
  let lookupCalls = 0;
  const createKeys: string[] = [];
  const uploadKeys: string[] = [];
  const uploadHashes: string[] = [];
  const isPurchase = scenario === "ambiguous";
  const { compiledSchema } = compileFormSchema(purchase.form);
  const evaluated = evaluateForm({ compiledSchema, userInput: purchase.sample });
  assert.deepEqual(evaluated.issues, []);
  const snapshot = canonicalFormSnapshot({ userInput: evaluated.userInput, computed: evaluated.computed, references: {}, systemContext: {} });
  let receivedPurchase = "";
  const createResult = JSON.stringify(isPurchase ? { id: "epicor-1" } : { result: { id: "epicor-1", documentNumber: "ERP-001" } });
  const server = http.createServer((request, response) => {
    if (request.url === "/create") {
      createCalls += 1;
      receivedIdempotency = String(request.headers["idempotency-key"] || "");
      createKeys.push(receivedIdempotency);
      if (scenario === "rateLimited" && createCalls === 1) {
        response.statusCode = 429;
        response.end("{}");
        return;
      }
      if (isPurchase) {
        request.setEncoding("utf8");
        request.on("data", chunk => { receivedPurchase += chunk; });
        request.on("end", () => request.socket.destroy());
        return;
      }
      response.setHeader("content-type", "application/json");
      response.end(scenario === "missingReference" ? "{}" : createResult);
      return;
    }
    if (request.method === "GET" && request.url === "/lookup/" + encodeURIComponent(receivedIdempotency)) {
      lookupCalls++;
      if (scenario === "ambiguous" && lookupCalls < 4) {
        response.statusCode = lookupCalls === 1 ? 503 : lookupCalls === 2 ? 429 : 404;
        response.end("{}");
        return;
      }
      response.end(createResult);
      return;
    }
    if (request.url === "/documents/epicor-1/attachments") {
      uploadCalls += 1;
      uploadKeys.push(String(request.headers["idempotency-key"] || ""));
      const chunks: Buffer[] = [];
      request.on("data", chunk => chunks.push(chunk));
      request.on("end", () => {
        const bytes = Buffer.concat(chunks);
        const body = scenario === "base64" ? Buffer.from(JSON.parse(bytes.toString()).file_base64, "base64") : bytes;
        uploadHashes.push(crypto.createHash("sha256").update(body).digest("hex"));
        if (scenario === "uploadRetry" && uploadCalls === 1) response.statusCode = 503;
        response.end("{}");
      });
      return;
    }
    response.statusCode = 404; response.end("{}");
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const address = server.address(); if (!address || typeof address === "string") throw new Error("Mock ERP did not bind");
  const pdf = Buffer.from("%PDF-1.4\n%%EOF\n"); const pdfHash = crypto.createHash("sha256").update(pdf).digest("hex"); const storageKey = `storage/erp-test/${prefix}.pdf`;
  await storageService.put({ key: storageKey, body: pdf, contentType: "application/pdf" });
  const tenant = await prisma.tenants.create({ data: { name: prefix, domain: `${prefix}.test`, status: "active" } });
  const owner = await prisma.users.create({ data: { tenant_id: tenant.id, email: `${prefix}@test.local`, password_hash: "test-only", status: "active" } });
  const documentType = await prisma.document_types.create({ data: { tenant_id: tenant.id, code: prefix, name: prefix, require_numbering: false } });
  const form = await prisma.form_definitions.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, code: prefix, name: prefix } });
  const schema = await prisma.form_definition_versions.create({ data: { tenant_id: tenant.id, form_definition_id: form.id, version_no: 1, status: "PUBLISHED", definition_json: {}, compiled_schema_json: isPurchase ? asInputJson(compiledSchema) : { field_catalog: [{ key: "payment.amount", type: "MONEY" }] }, definition_hash: "a".repeat(64) } });
  const template = await prisma.document_templates.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, code: prefix, name: prefix } });
  const templateVersion = await prisma.document_template_versions.create({ data: { tenant_id: tenant.id, template_id: template.id, version_no: 1, status: "PUBLISHED", source_storage_key: `${prefix}.docx`, source_sha256: "b".repeat(64), source_size: 10 } });
  const connection = await prisma.integration_connections.create({ data: { tenant_id: tenant.id, name: prefix, connector_type: "EPICOR_REST", status: "ACTIVE", base_url: `http://127.0.0.1:${address.port}`, credential_reference: "none", config_json: { operations: { create: { method: "POST", path: "/create" }, lookup: { method: "GET", path: scenario === "unkeyedLookup" ? "/lookup" : "/lookup/{idempotency_key}" }, upload: { method: "POST", path: isPurchase ? "/documents/{PURCHASE_ID}/attachments" : "/documents/{EPICOR_ID}/attachments", content_mode: scenario === "base64" ? "BASE64_JSON" : "BINARY" } } }, created_by: owner.id } });
  const priorBindings = env.ERP_CONNECTION_BINDINGS;
  t.after(() => { env.ERP_CONNECTION_BINDINGS = priorBindings; });
  env.ERP_CONNECTION_BINDINGS = JSON.stringify([{ tenantId: tenant.id, connectionId: connection.id,
    origin: connection.base_url, reference: "none" }]);
  const requestMapping = isPurchase ? purchase.mapping.requestMapping : { create: { amount: { from: "user_input.payment.amount" } } }; const responseMapping = isPurchase ? purchase.mapping.responseMapping : { references: [{ key: "EPICOR_ID", source: "$.result.id", required: true, canonical_target: "external_document_id" }, { key: "ERP_DOCUMENT_NUMBER", source: "$.result.documentNumber", canonical_target: "external_document_number" }] }; const compiled = compileIntegrationMapping({ requestMapping, responseMapping, connectorContractVersion: isPurchase ? purchase.mapping.connectorContractVersion : "test-v1" });
  const mapping = await prisma.integration_mapping_versions.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, integration_connection_id: connection.id, version_no: 1, status: "PUBLISHED", request_mapping_json: requestMapping, response_mapping_json: responseMapping, required_response_references_json: [isPurchase ? "PURCHASE_ID" : "EPICOR_ID"], mapping_hash: scenario === "changedMapping" ? "f".repeat(64) : compiled.mappingHash, connector_contract_version: isPurchase ? purchase.mapping.connectorContractVersion : "test-v1" } });
  const release = await prisma.document_type_releases.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, version_no: 1, status: "PUBLISHED", creation_mode: "FORM_ONLY", form_schema_version_id: schema.id, template_version_id: templateVersion.id, integration_mapping_version_id: mapping.id, release_hash: "c".repeat(64) } });
  const document = await prisma.documents.create({ data: { tenant_id: tenant.id, owner_id: owner.id, document_type_id: documentType.id, file_path: storageKey, signed_file_path: storageKey, hash: pdfHash, status: "completed", source_kind: "native" } });
  await prisma.form_instances.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, document_type_release_id: release.id, form_schema_version_id: schema.id, template_version_id: templateVersion.id, owner_id: owner.id, user_input_json: isPurchase ? purchase.sample : { payment: { amount: 125 } }, canonical_data_json: isPurchase ? asInputJson(snapshot.canonical) : { user_input: { payment: { amount: 125 } }, computed: {}, references: {}, system_context: {} }, data_hash: isPurchase ? snapshot.hash : "d".repeat(64), status: "MATERIALIZED", document_id: document.id, materialized_at: new Date() } });
  try {
    const enqueue = () => integrationSyncService.enqueueCompletedDocument({ tenantId: tenant.id, documentId: document.id, triggerEventId: "test-final-artifact" });
    const [record, duplicate] = await Promise.all([enqueue(), enqueue()]);
    assert.equal(record?.id, duplicate?.id);
    assert.equal(await prisma.outbox_events.count({ where: { tenant_id: tenant.id, event_type: "ERP_DOCUMENT_SYNC_REQUESTED" } }), 1);
    assert.ok(record);
    const readRecord = () => prisma.integration_sync_records.findUniqueOrThrow({ where: { id: record.id } });
    const processSync = (reconcile = false) => integrationSyncService.process(tenant.id, record.id, reconcile);
    await assert.rejects(integrationSyncService.process(tenant.id + 1, record.id), { code: "INTEGRATION_SYNC_NOT_FOUND" });
    if (scenario === "tampered" || scenario === "changedMapping") {
      if (scenario === "tampered") await prisma.documents.update({ where: { id: document.id }, data: { hash: "a".repeat(64) } });
      await processSync();
      const failed = await readRecord();
      assert.equal(failed.status, "PERMANENT_FAILED");
      assert.equal(failed.last_error_code, scenario === "tampered" ? "FINAL_ARTIFACT_INVALID" : "INTEGRATION_MAPPING_NOT_READY");
      assert.equal(createCalls + lookupCalls + uploadCalls, 0);
      return;
    }
    if (scenario === "unkeyedLookup") {
      await processSync();
      assert.equal((await readRecord()).status, "RECONCILIATION_REQUIRED");
      assert.equal(createCalls + lookupCalls + uploadCalls, 0);
      return;
    }
    if (scenario === "expiredWorker") {
      await prisma.integration_sync_records.update({ where: { id: record.id }, data: { status: "PROCESSING", next_attempt_at: new Date(Date.now() - 60000) } });
      await prisma.integration_sync_steps.updateMany({ where: { sync_record_id: record.id, tenant_id: tenant.id, step_type: "CREATE_EXTERNAL_DOCUMENT" },
        data: { status: "PROCESSING", started_at: new Date(Date.now() - 700000) } });
      receivedIdempotency = record.idempotency_key;
      await integrationSyncService.enqueueDueReconciliation();
      await integrationSyncService.enqueueDueReconciliation();
      assert.equal(await prisma.outbox_events.count({ where: { tenant_id: tenant.id, deduplication_key: { startsWith: `erp-retry:${record.id}:PROCESSING:` } } }), 1);
    }
    await Promise.all([processSync(), processSync()]);
    if (scenario === "rateLimited") {
      assert.equal((await readRecord()).status, "RETRYABLE_FAILED");
      await integrationAdminService.retry(tenant.id, record.id, owner.id);
      await processSync();
      assert.equal(lookupCalls, 0);
      assert.deepEqual(createKeys, [record.idempotency_key, record.idempotency_key]);
    }
    if (scenario === "expiredWorker") assert.equal(lookupCalls, 1);
    if (scenario === "ambiguous" || scenario === "missingReference") {
      if (scenario === "ambiguous") {
        assert.equal((await readRecord()).status, "UNKNOWN_COMMIT");
        await assert.rejects(integrationAdminService.retry(tenant.id, record.id, owner.id), { code: "INTEGRATION_RETRY_INVALID" });
        await processSync(true);
        assert.equal((await readRecord()).status, "UNKNOWN_COMMIT");
        await processSync();
        assert.equal(lookupCalls, 2);
        assert.equal((await readRecord()).status, "UNKNOWN_COMMIT");
        await processSync();
      }
      assert.equal((await readRecord()).status, "RECONCILIATION_REQUIRED");
      await processSync();
      assert.equal(uploadCalls, 0);
      await assert.rejects(integrationAdminService.reconcile(tenant.id + 1, record.id, owner.id), { code: "INTEGRATION_RECONCILIATION_INVALID" });
      const attempts = await Promise.allSettled([0, 1].map(() => integrationAdminService.reconcile(tenant.id, record.id, owner.id)));
      assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
      await processSync(true);
      assert.equal(lookupCalls, scenario === "ambiguous" ? 4 : 1);
    }
    if (scenario === "uploadRetry") {
      assert.equal((await readRecord()).status, "RETRYABLE_FAILED");
      await assert.rejects(integrationAdminService.retry(tenant.id + 1, record.id, owner.id), { code: "INTEGRATION_RETRY_INVALID" });
      const attempts = await Promise.allSettled([0, 1].map(() => integrationAdminService.retry(tenant.id, record.id, owner.id)));
      assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
      assert.deepEqual(attempts.find(result => result.status === "fulfilled"), { status: "fulfilled", value: { id: record.id, status: "PENDING" } });
      await processSync();
    }
    if (scenario === "ambiguous" || scenario === "missingReference" || scenario === "uploadRetry") {
      const action = scenario === "uploadRetry" ? "retry" : "reconcile";
      assert.equal(await prisma.dynamic_form_audit_events.count({ where: { tenant_id: tenant.id, actor_id: owner.id, event: `erp.${action}_requested` } }), 1);
      assert.equal(await prisma.outbox_events.count({ where: { tenant_id: tenant.id, deduplication_key: { startsWith: `erp-operator-${action}:${record.id}:` } } }), 1);
    }
    assert.deepEqual([...new Set(uploadHashes)], [pdfHash]);
    assert.deepEqual([...new Set(uploadKeys)], [record.idempotency_key + ":pdf:" + pdfHash]);
    const completed = await prisma.integration_sync_records.findUniqueOrThrow({ where: { id: record!.id } });
    const references = await prisma.integration_external_references.findMany({ where: { tenant_id: tenant.id, document_id: document.id }, orderBy: { reference_key: "asc" } });
    const webhookIntents = await prisma.outbox_events.findMany({ where: { tenant_id: tenant.id, aggregate_id: String(record!.id), event_type: { in: ["ERP_REFERENCES_UPDATED", "ERP_SYNC_COMPLETED"] } }, orderBy: { created_at: "asc" } });
    assert.equal(completed.status, "SYNCED"); assert.equal(completed.external_document_id, "epicor-1"); assert.equal(completed.external_document_number, isPurchase ? null : "ERP-001");
    if (isPurchase) assert.deepEqual(JSON.parse(receivedPurchase), {
      vendor: purchase.sample.purchase.vendor, budget: purchase.sample.purchase.budget,
      items: purchase.sample.purchase.lines, total: 1_400_000,
    });
    assert.deepEqual(references.map((item) => [item.reference_key, item.reference_value]), isPurchase ? [["PURCHASE_ID", "epicor-1"]] : [["EPICOR_ID", "epicor-1"], ["ERP_DOCUMENT_NUMBER", "ERP-001"]]); assert.equal(createCalls, scenario === "expiredWorker" ? 0 : scenario === "rateLimited" ? 2 : 1); assert.equal(uploadCalls, scenario === "uploadRetry" ? 2 : 1); assert.equal(receivedIdempotency, record!.idempotency_key);
    assert.deepEqual(webhookIntents.map((event) => event.event_type), ["ERP_REFERENCES_UPDATED", "ERP_SYNC_COMPLETED"]);
    await integrationSyncService.process(tenant.id, record!.id); assert.equal(createCalls, scenario === "expiredWorker" ? 0 : scenario === "rateLimited" ? 2 : 1); assert.equal(uploadCalls, scenario === "uploadRetry" ? 2 : 1);
  } finally {
    server.close(); await once(server, "close"); await storageService.delete(storageKey).catch(() => undefined);
    await prisma.outbox_events.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.dynamic_form_audit_events.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.integration_external_references.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.integration_sync_steps.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.integration_sync_records.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.form_instances.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.documents.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.document_type_configurations.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.document_type_releases.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.integration_mapping_versions.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.integration_connections.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.document_template_versions.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.document_templates.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.form_definition_versions.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.form_definitions.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.document_types.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.users.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.tenants.delete({ where: { id: tenant.id } });
  }
});
}
