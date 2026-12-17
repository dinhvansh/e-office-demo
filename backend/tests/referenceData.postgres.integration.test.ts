import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { once } from "node:events";
import { prisma } from "../src/config/prisma";
import { env } from "../src/config/env";
import { compileReferenceSourceConfig } from "../src/modules/dynamicForms/referenceData.compiler";
import { referenceDataService } from "../src/modules/dynamicForms/referenceData.service";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";

test("Reference-data sync paginates, deactivates missing values and resolves only the release-pinned tenant cache", { skip: !enabled }, async t => {
  const prefix = `reference-data-${process.pid}-${Date.now()}`;
  let secondSnapshot = false; const requestedPages: number[] = [];
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname !== "/vendors") { response.statusCode = 404; response.end("{}"); return; }
    const page = Number(url.searchParams.get("page") ?? 1); requestedPages.push(page);
    const items = secondSnapshot
      ? page === 1 ? [{ code: "V001", name: "Vendor One Updated", active: true, currency: "VND" }] : []
      : page === 1 ? [{ code: "V001", name: "Vendor One", active: true, currency: "VND" }] : [{ code: "V002", name: "Vendor Two", active: true, currency: "USD" }];
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ result: { items, hasMore: !secondSnapshot && page === 1 } }));
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const address = server.address(); if (!address || typeof address === "string") throw new Error("Mock ERP did not bind");
  const config = { reference_data: { ERP_VENDOR: { operation: { method: "GET", path: "/vendors" }, items_path: "$.result.items", key_path: "$.code", label_path: "$.name", active_path: "$.active", attributes: [{ key: "currency", source: "$.currency" }], pagination: { mode: "PAGE", page_param: "page", size_param: "pageSize", page_size: 1, max_pages: 5, has_more_path: "$.result.hasMore" }, max_age_seconds: 3_600 } } };
  const tenant = await prisma.tenants.create({ data: { name: prefix, domain: `${prefix}.test`, status: "active" } });
  const actor = await prisma.users.create({ data: { tenant_id: tenant.id, email: `${prefix}@test.local`, password_hash: "test-only", status: "active" } });
  const documentType = await prisma.document_types.create({ data: { tenant_id: tenant.id, code: prefix, name: prefix } });
  const connection = await prisma.integration_connections.create({ data: { tenant_id: tenant.id, name: prefix, connector_type: "EPICOR_REST", status: "ACTIVE", base_url: `http://127.0.0.1:${address.port}`, credential_reference: "none", config_json: config, created_by: actor.id } });
  const priorBindings = env.ERP_CONNECTION_BINDINGS;
  t.after(() => { env.ERP_CONNECTION_BINDINGS = priorBindings; });
  env.ERP_CONNECTION_BINDINGS = JSON.stringify([{ tenantId: tenant.id, connectionId: connection.id,
    origin: connection.base_url, reference: "none" }]);
  const form = await prisma.form_definitions.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, code: `${prefix}_form`, name: prefix } });
  const compiledSchema = { schema: "dynamic-form/v1", definition: { sections: [{ id: "general", title: "General", columns: 1, fields: [{ key: "payment.vendor", label: "Vendor", type: "REFERENCE", reference_source: "ERP_VENDOR", required: true, read_only: false, sensitive: false, width: "FULL" }] }] }, field_catalog: [{ key: "payment.vendor", type: "REFERENCE", sensitive: false, read_only: false, reference_source: "ERP_VENDOR" }], computed_order: [] };
  const formVersion = await prisma.form_definition_versions.create({ data: { tenant_id: tenant.id, form_definition_id: form.id, version_no: 1, definition_json: compiledSchema.definition, compiled_schema_json: compiledSchema, definition_hash: "a".repeat(64) } });
  const mapping = await prisma.integration_mapping_versions.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, integration_connection_id: connection.id, version_no: 1, request_mapping_json: {}, response_mapping_json: { references: [] }, connector_contract_version: "test" } });
  const release = await prisma.document_type_releases.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, version_no: 1, creation_mode: "FORM_ONLY", form_schema_version_id: formVersion.id, integration_mapping_version_id: mapping.id } });
  const instance = await prisma.form_instances.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, document_type_release_id: release.id, form_schema_version_id: formVersion.id, owner_id: actor.id, user_input_json: { payment: { vendor: "V001" } }, computed_json: {}, references_json: {}, system_context_json: {}, canonical_data_json: {}, data_hash: "b".repeat(64) } });
  const previousFlag = env.ERP_INTEGRATION_ENABLED; env.ERP_INTEGRATION_ENABLED = "true";
  try {
    const compiled = compileReferenceSourceConfig(config, "ERP_VENDOR");
    const first = await referenceDataService.enqueueSync({ tenantId: tenant.id, connectionId: connection.id, sourceKey: "ERP_VENDOR", actorId: actor.id, idempotencyKey: `${prefix}-first` });
    await referenceDataService.process(tenant.id, { tenant_id: tenant.id, integration_connection_id: connection.id, source_key: "ERP_VENDOR", sync_batch_id: first.sync_batch_id, requested_by: actor.id, expected_config_hash: compiled.config_hash });
    assert.deepEqual(requestedPages, [1, 2]);
    const firstRows = await prisma.integration_reference_data.findMany({ where: { tenant_id: tenant.id }, orderBy: { external_key: "asc" } });
    assert.deepEqual(firstRows.map((row) => [row.external_key, row.display_label, row.active]), [["V001", "Vendor One", true], ["V002", "Vendor Two", true]]);
    assert.deepEqual(firstRows[0].attributes_json, { currency: "VND" });
    const resolved = await referenceDataService.resolveForRelease({ tenantId: tenant.id, releaseId: release.id, compiledSchema, userInput: { payment: { vendor: "V001" } } });
    assert.deepEqual(resolved.issues, []);
    assert.equal((resolved.references as { "payment.vendor": { key: string; label: string } })["payment.vendor"].key, "V001");
    const listed = await referenceDataService.listForInstance({ tenantId: tenant.id, instanceId: instance.id, actorId: actor.id, sourceKey: "ERP_VENDOR", limit: 1 });
    assert.equal(listed.items.length, 1); assert.ok(listed.next_cursor); assert.equal(listed.stale, false);

    const query = { tenantId: tenant.id, instanceId: instance.id, actorId: actor.id, sourceKey: "ERP_VENDOR" };
    const resolve = () => referenceDataService.resolveForRelease({ tenantId: tenant.id, releaseId: release.id, compiledSchema, userInput: { payment: { vendor: "V001" } } });
    await assert.rejects(referenceDataService.listForInstance({ ...query, tenantId: tenant.id + 1 }), { code: "FORM_INSTANCE_NOT_FOUND" });
    await assert.rejects(referenceDataService.listForInstance({ ...query, sourceKey: "ERP_OTHER" }), { code: "REFERENCE_DATA_SOURCE_DENIED" });
    const registry = env.ERP_CONNECTION_BINDINGS;
    env.ERP_CONNECTION_BINDINGS = "[]";
    await assert.rejects(referenceDataService.listForInstance(query), { code: "REFERENCE_DATA_CONNECTION_MISSING" });
    assert.equal((await resolve()).issues[0]?.code, "REFERENCE_DATA_CONNECTION_MISSING");
    env.ERP_CONNECTION_BINDINGS = registry;
    const where = { id: connection.id, tenant_id: tenant.id };
    await prisma.integration_connections.update({ where, data: { status: "DISABLED" } });
    assert.equal((await resolve()).issues[0]?.code, "REFERENCE_DATA_CONNECTION_MISSING");
    await prisma.integration_connections.update({ where, data: { status: "ACTIVE" } });
    await prisma.integration_reference_data.update({ where: { id: firstRows[0].id, tenant_id: tenant.id }, data: { synced_at: new Date(0) } });
    assert.equal((await referenceDataService.listForInstance(query)).stale, true);
    const stale = await resolve();
    assert.equal(stale.issues[0]?.code, "REFERENCE_DATA_STALE");
    assert.equal(stale.references["payment.vendor"], null);

    secondSnapshot = true; requestedPages.length = 0;
    const second = await referenceDataService.enqueueSync({ tenantId: tenant.id, connectionId: connection.id, sourceKey: "ERP_VENDOR", actorId: actor.id, idempotencyKey: `${prefix}-second` });
    await referenceDataService.process(tenant.id, { tenant_id: tenant.id, integration_connection_id: connection.id, source_key: "ERP_VENDOR", sync_batch_id: second.sync_batch_id, requested_by: actor.id, expected_config_hash: compiled.config_hash });
    const secondRows = await prisma.integration_reference_data.findMany({ where: { tenant_id: tenant.id }, orderBy: { external_key: "asc" } });
    assert.deepEqual(secondRows.map((row) => [row.external_key, row.display_label, row.active]), [["V001", "Vendor One Updated", true], ["V002", "Vendor Two", false]]);
    const missing = await referenceDataService.resolveForRelease({ tenantId: tenant.id, releaseId: release.id, compiledSchema, userInput: { payment: { vendor: "V002" } } });
    assert.equal(missing.issues[0]?.code, "REFERENCE_NOT_FOUND");
  } finally {
    env.ERP_INTEGRATION_ENABLED = previousFlag;
    server.close(); await once(server, "close");
    await prisma.outbox_events.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.dynamic_form_audit_events.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_instances.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_type_releases.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.integration_reference_data.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.integration_mapping_versions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_definition_versions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_definitions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.integration_connections.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_types.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.users.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.tenants.delete({ where: { id: tenant.id } });
  }
});
