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

test("ERP sync persists required references atomically and uploads the verified Final PDF", { skip: !enabled }, async t => {
  const prefix = `erp-sync-${process.pid}-${Date.now()}`;
  let createCalls = 0; let uploadCalls = 0; let receivedIdempotency = "";
  const server = http.createServer((request, response) => {
    if (request.url === "/create") { createCalls += 1; receivedIdempotency = String(request.headers["idempotency-key"] || ""); response.setHeader("content-type", "application/json"); response.end(JSON.stringify({ result: { id: "epicor-1", documentNumber: "ERP-001" } })); return; }
    if (request.url === "/documents/epicor-1/attachments") { uploadCalls += 1; let bytes = 0; request.on("data", (chunk) => { bytes += chunk.length; }); request.on("end", () => { assert.ok(bytes > 5); response.setHeader("content-type", "application/json"); response.end("{}"); }); return; }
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
  const schema = await prisma.form_definition_versions.create({ data: { tenant_id: tenant.id, form_definition_id: form.id, version_no: 1, status: "PUBLISHED", definition_json: {}, compiled_schema_json: { field_catalog: [{ key: "payment.amount", type: "MONEY" }] }, definition_hash: "a".repeat(64) } });
  const template = await prisma.document_templates.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, code: prefix, name: prefix } });
  const templateVersion = await prisma.document_template_versions.create({ data: { tenant_id: tenant.id, template_id: template.id, version_no: 1, status: "PUBLISHED", source_storage_key: `${prefix}.docx`, source_sha256: "b".repeat(64), source_size: 10 } });
  const connection = await prisma.integration_connections.create({ data: { tenant_id: tenant.id, name: prefix, connector_type: "EPICOR_REST", status: "ACTIVE", base_url: `http://127.0.0.1:${address.port}`, credential_reference: "none", config_json: { operations: { create: { method: "POST", path: "/create", idempotency_header: "Idempotency-Key" }, lookup: { method: "GET", path: "/lookup/{idempotency_key}" }, upload: { method: "POST", path: "/documents/{EPICOR_ID}/attachments", content_mode: "BINARY" } } }, created_by: owner.id } });
  const priorBindings = env.ERP_CONNECTION_BINDINGS;
  t.after(() => { env.ERP_CONNECTION_BINDINGS = priorBindings; });
  env.ERP_CONNECTION_BINDINGS = JSON.stringify([{ tenantId: tenant.id, connectionId: connection.id,
    origin: connection.base_url, reference: "none" }]);
  const requestMapping = { create: { amount: { from: "user_input.payment.amount" } } }; const responseMapping = { references: [{ key: "EPICOR_ID", source: "$.result.id", required: true, canonical_target: "external_document_id" }, { key: "ERP_DOCUMENT_NUMBER", source: "$.result.documentNumber", canonical_target: "external_document_number" }] }; const compiled = compileIntegrationMapping({ requestMapping, responseMapping, connectorContractVersion: "test-v1" });
  const mapping = await prisma.integration_mapping_versions.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, integration_connection_id: connection.id, version_no: 1, status: "PUBLISHED", request_mapping_json: requestMapping, response_mapping_json: responseMapping, required_response_references_json: ["EPICOR_ID"], mapping_hash: compiled.mappingHash, connector_contract_version: "test-v1" } });
  const release = await prisma.document_type_releases.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, version_no: 1, status: "PUBLISHED", creation_mode: "FORM_ONLY", form_schema_version_id: schema.id, template_version_id: templateVersion.id, integration_mapping_version_id: mapping.id, release_hash: "c".repeat(64) } });
  const document = await prisma.documents.create({ data: { tenant_id: tenant.id, owner_id: owner.id, document_type_id: documentType.id, file_path: storageKey, signed_file_path: storageKey, hash: pdfHash, status: "completed", source_kind: "native" } });
  await prisma.form_instances.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, document_type_release_id: release.id, form_schema_version_id: schema.id, template_version_id: templateVersion.id, owner_id: owner.id, user_input_json: { payment: { amount: 125 } }, canonical_data_json: { user_input: { payment: { amount: 125 } }, computed: {}, references: {}, system_context: {} }, data_hash: "d".repeat(64), status: "MATERIALIZED", document_id: document.id, materialized_at: new Date() } });
  try {
    const record = await integrationSyncService.enqueueCompletedDocument({ tenantId: tenant.id, documentId: document.id, triggerEventId: "test-final-artifact" });
    assert.ok(record); await integrationSyncService.process(tenant.id, record!.id);
    const completed = await prisma.integration_sync_records.findUniqueOrThrow({ where: { id: record!.id } });
    const references = await prisma.integration_external_references.findMany({ where: { tenant_id: tenant.id, document_id: document.id }, orderBy: { reference_key: "asc" } });
    const webhookIntents = await prisma.outbox_events.findMany({ where: { tenant_id: tenant.id, aggregate_id: String(record!.id), event_type: { in: ["ERP_REFERENCES_UPDATED", "ERP_SYNC_COMPLETED"] } }, orderBy: { created_at: "asc" } });
    assert.equal(completed.status, "SYNCED"); assert.equal(completed.external_document_id, "epicor-1"); assert.equal(completed.external_document_number, "ERP-001"); assert.deepEqual(references.map((item) => [item.reference_key, item.reference_value]), [["EPICOR_ID", "epicor-1"], ["ERP_DOCUMENT_NUMBER", "ERP-001"]]); assert.equal(createCalls, 1); assert.equal(uploadCalls, 1); assert.equal(receivedIdempotency, record!.idempotency_key);
    assert.deepEqual(webhookIntents.map((event) => event.event_type), ["ERP_REFERENCES_UPDATED", "ERP_SYNC_COMPLETED"]);
    await integrationSyncService.process(tenant.id, record!.id); assert.equal(createCalls, 1); assert.equal(uploadCalls, 1);
  } finally {
    server.close(); await once(server, "close"); await storageService.delete(storageKey).catch(() => undefined);
    await prisma.outbox_events.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.dynamic_form_audit_events.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.integration_external_references.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.integration_sync_steps.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.integration_sync_records.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.form_instances.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.documents.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.document_type_configurations.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.document_type_releases.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.integration_mapping_versions.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.integration_connections.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.document_template_versions.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.document_templates.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.form_definition_versions.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.form_definitions.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.document_types.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.users.deleteMany({ where: { tenant_id: tenant.id } }); await prisma.tenants.delete({ where: { id: tenant.id } });
  }
});
