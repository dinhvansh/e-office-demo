import { authorizationService } from "../src/modules/authorization/authorization.service";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";
import { dynamicFormAuditService } from "../src/modules/dynamicForms/dynamicFormAudit.service";
import { connectionView } from "../src/modules/dynamicForms/integrationConnection.policy";
import { testSandbox } from "../src/modules/dynamicForms/integrationSandbox.service";
import { documentSyncStatus, externalReferences } from "../src/modules/dynamicForms/integrationStatus.service";
import { integrationAdminController } from "../src/modules/dynamicForms/integrationAdmin.controller";

test("sandbox probe rejects caller payloads before reading a connection", async () => {
  await assert.rejects(integrationAdminController.testSandbox({
    body: { url: "https://unapproved.example", payload: "forbidden" },
  } as never, {} as never), { name: "ZodError" });
});

test("only the operator-marked tenant sandbox receives a fixed HEAD and remote errors stay private", async t => {
  const requests: string[] = [];
  let status = 204;
  const server = createServer((req, res) => {
    requests.push(req.method + " " + req.url);
    res.writeHead(status, { location: "/unexpected", "x-private": "private" }).end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const db = prisma.integration_connections;
  const prior = { flag: env.ERP_INTEGRATION_ENABLED, bindings: env.ERP_CONNECTION_BINDINGS, find: db.findFirst, audit: dynamicFormAuditService.record };
  t.after(() => {
    server.close();
    env.ERP_INTEGRATION_ENABLED = prior.flag;
    env.ERP_CONNECTION_BINDINGS = prior.bindings;
    db.findFirst = prior.find;
    dynamicFormAuditService.record = prior.audit;
  });
  const audits: unknown[] = [];
  Object.assign(dynamicFormAuditService, { record: async (_db: unknown, input: unknown) => { audits.push(input); } });
  Object.assign(db, { findFirst: async ({ where }: { where: { id: number; tenant_id: number; status: string } }) => {
    assert.equal(where.status, "ACTIVE");
    return where.tenant_id === 7 && where.id === 4 ? { base_url: origin, credential_reference: "none" } : null;
  } });
  const entry = { origin, tenantId: 7, connectionId: 4, reference: "none" };
  const run = () => testSandbox(7, 4, 9);
  env.ERP_INTEGRATION_ENABLED = "false";
  env.ERP_CONNECTION_BINDINGS = JSON.stringify([{ ...entry, sandbox: true }]);
  await assert.rejects(run(), { code: "INTEGRATION_DESTINATION_DENIED" });
  env.ERP_INTEGRATION_ENABLED = "true";
  await assert.rejects(testSandbox(8, 4, 9), { code: "INTEGRATION_SANDBOX_UNAVAILABLE" });
  env.ERP_CONNECTION_BINDINGS = JSON.stringify([entry]);
  await assert.rejects(run(), { code: "INTEGRATION_SANDBOX_UNAVAILABLE" });
  assert.deepEqual(requests, []);
  env.ERP_CONNECTION_BINDINGS = JSON.stringify([{ ...entry, sandbox: true }]);
  assert.deepEqual(await run(), { reachable: true });
  status = 302;
  assert.deepEqual(await run(), { reachable: false });
  status = 500;
  assert.deepEqual(await run(), { reachable: false });
  assert.deepEqual(requests, Array(3).fill("HEAD /health"));
  assert.equal(audits.length, 3);
  assert.deepEqual(audits[0], { tenantId: 7, aggregateType: "integration_connection", aggregateId: 4, actorId: 9,
    event: "erp.sandbox_tested", metadata: { reachable: true } });
  assert.doesNotMatch(JSON.stringify(audits), /private|unexpected|127\.0\.0\.1/);
});

test("bounded document history omits secret fields and masks unknown classifications at both endpoints", async t => {
  const records = prisma.integration_sync_records, steps = prisma.integration_sync_steps, refs = prisma.integration_external_references;
  const saved = [records.findMany, steps.findMany, refs.findMany] as const;
  t.after(() => { records.findMany = saved[0]; steps.findMany = saved[1]; refs.findMany = saved[2]; });
  const row = { id: 1, status: "UNKNOWN_COMMIT", last_error_code: "PRIVATE", last_error_sanitized: "PRIVATE", idempotency_key: "PRIVATE", attempt_count: 1 };
  type Query = { where: Record<string, unknown>; take: number };
  Object.assign(records, { findMany: ({ where, take }: Query) => {
    assert.equal(take, 10);
    assert.equal(where.document_id, 11);
    return where.tenant_id === 7 ? [row, { ...row, id: 2 }] : [];
  } });
  Object.assign(steps, { findMany: ({ where, take }: Query) => {
    assert.deepEqual(where, { tenant_id: 7, sync_record_id: 1 });
    assert.equal(take, 10);
    return [{ ...row, last_error_code: "INTEGRATION_HTTP_503", request_hash: "PRIVATE" }];
  } });
  Object.assign(refs, { findMany: ({ where, take }: Query) => {
    assert.equal(where.tenant_id, 7);
    assert.equal(where.document_id, 11);
    assert.equal(take, 100);
    return ["SENSITIVE", "UNKNOWN", "OPERATOR_ONLY"].map(classification => ({
      classification, reference_key: "PO", reference_value: classification === "OPERATOR_ONLY" ? "PO-1" : "PRIVATE", value_hash: "PRIVATE",
    }));
  } });
  assert.equal(await documentSyncStatus(8, 11), null);
  const status = await documentSyncStatus(7, 11);
  assert.equal(status?.history.length, 1);
  assert.equal(status?.steps[0].last_error_code, "INTEGRATION_HTTP_503");
  assert.equal(status?.references[2].reference_value, "PO-1");
  assert.doesNotMatch(JSON.stringify([status, await externalReferences(7, 11)]), /PRIVATE|idempotency_key|request_hash|value_hash/);
});

test("recovery rejects unknown and inaccessible document jobs before queueing", async t => {
  const records = prisma.integration_sync_records;
  const find = records.findFirst;
  const access = authorizationService.canAccessDocumentWithAudit;
  t.after(() => { records.findFirst = find; authorizationService.canAccessDocumentWithAudit = access; });
  Object.assign(records, { findFirst: ({ where }: { where: { id: number; tenant_id: number } }) => {
    assert.equal(where.tenant_id, 7);
    return where.id === 1 ? { document_id: 9 } : null;
  } });
  let checks = 0;
  Object.assign(authorizationService, { canAccessDocumentWithAudit: async (...args: unknown[]) => {
    assert.deepEqual(args, [3, 7, 9, "read"]);
    checks++;
    return { allowed: false };
  } });
  for (const action of ["retry", "reconcile"] as const) {
    for (const id of [1, 2]) {
      const req = { auth: { userId: 3, tenantId: 7 }, params: { id }, body: {} };
      await assert.rejects(integrationAdminController[action](req as never, {} as never), { code: "INTEGRATION_SYNC_NOT_FOUND" });
    }
  }
  assert.equal(checks, 2);
});

test("PostgreSQL sandbox test records only an audit outcome and no business command", {
  skip: process.env.RUN_POSTGRES_INTEGRATION !== "1",
}, async t => {
  const prefix = "w4-probe-" + Date.now();
  const prior = { flag: env.ERP_INTEGRATION_ENABLED, bindings: env.ERP_CONNECTION_BINDINGS };
  const tenant = await prisma.tenants.create({ data: { name: prefix, domain: prefix + ".test", status: "active" } });
  const tenant_id = tenant.id;
  const server = createServer((_req, res) => res.writeHead(204).end());
  t.after(async () => {
    server.close();
    env.ERP_INTEGRATION_ENABLED = prior.flag;
    env.ERP_CONNECTION_BINDINGS = prior.bindings;
    await prisma.dynamic_form_audit_events.deleteMany({ where: { tenant_id } });
    await prisma.integration_connections.deleteMany({ where: { tenant_id } });
    await prisma.users.deleteMany({ where: { tenant_id } });
    await prisma.tenants.delete({ where: { id: tenant_id } });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const actor = await prisma.users.create({ data: { tenant_id, email: prefix + "@example.test", password_hash: "test-only", status: "active" } });
  const row = await prisma.integration_connections.create({ data: {
    tenant_id, name: prefix, base_url: origin, credential_reference: "none", connector_type: "REST", status: "ACTIVE", created_by: actor.id,
  } });
  env.ERP_INTEGRATION_ENABLED = "true";
  env.ERP_CONNECTION_BINDINGS = JSON.stringify([{ origin, connectionId: row.id, tenantId: tenant_id, reference: "none", sandbox: true }]);
  assert.equal(connectionView(row).sandbox_available, true);
  await assert.rejects(testSandbox(tenant_id + 1, row.id, actor.id), { code: "INTEGRATION_SANDBOX_UNAVAILABLE" });
  assert.deepEqual(await testSandbox(tenant_id, row.id, actor.id), { reachable: true });
  const audits = await prisma.dynamic_form_audit_events.findMany({ where: { tenant_id }, select: { event: true, metadata_json: true, actor_id: true } });
  assert.deepEqual(audits, [{ event: "erp.sandbox_tested", metadata_json: { reachable: true }, actor_id: actor.id }]);
  assert.equal(await prisma.outbox_events.count({ where: { tenant_id } }), 0);
  assert.equal(await prisma.integration_sync_records.count({ where: { tenant_id } }), 0);
  env.ERP_CONNECTION_BINDINGS = "[]";
  assert.equal(connectionView(row).sandbox_available, false);
  await assert.rejects(testSandbox(tenant_id, row.id, actor.id), { code: "INTEGRATION_DESTINATION_DENIED" });
  assert.deepEqual(await prisma.integration_connections.findFirst({ where: { tenant_id, id: row.id } }), row);
});
