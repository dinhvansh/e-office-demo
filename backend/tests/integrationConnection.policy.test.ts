import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";
import { integrationAdminService } from "../src/modules/dynamicForms/integrationAdmin.service";
import { connectionView, validateConnectionInput } from "../src/modules/dynamicForms/integrationConnection.policy";

const row = {
  id: 4, tenant_id: 7, created_by: 1, name: "Sandbox", connector_type: "REST", status: "DISABLED",
  base_url: "https://erp.example", credential_reference: "env:TEST_LABEL",
  config_json: { headers: { "X-Test": "hidden" }, reference_data: { VENDORS: { path: "/private" } } },
  created_at: new Date(), updated_at: new Date(),
};

test("draft connections accept only origins and opaque credential labels", () => {
  for (const url of ["invalid", "https://name:pass@erp.example", "https://erp.example/?key=test", "https://erp.example/foo", "http://erp.example", "https://erp.example/#key"]) {
    assert.throws(() => validateConnectionInput(url, "none"), { code: "INTEGRATION_CONNECTION_INVALID" });
  }
  for (const value of ["", "secret", "env:lower-case", "Bearer token"]) {
    assert.throws(() => validateConnectionInput(row.base_url, value), { code: "INTEGRATION_CONNECTION_INVALID" });
  }
  validateConnectionInput(row.base_url, row.credential_reference);
});

test("connection summaries preserve source names without legacy credentials or operation details", () => {
  const view = connectionView({ ...row, base_url: "https://user:pass@erp.example" });
  assert.equal(view.base_url, null);
  assert.deepEqual(view.config_json, { reference_data: { VENDORS: {} } });
  assert.doesNotMatch(JSON.stringify(view), /pass|hidden|private|TEST_LABEL/);
});

test("foreign bindings and conflicting updates cannot activate a connection", async t => {
  const db = prisma.integration_connections;
  const saved = { findFirst: db.findFirst, update: db.update };
  const flag = env.ERP_INTEGRATION_ENABLED, bindings = env.ERP_CONNECTION_BINDINGS;
  t.after(() => { Object.assign(db, saved); env.ERP_INTEGRATION_ENABLED = flag; env.ERP_CONNECTION_BINDINGS = bindings; });
  env.ERP_INTEGRATION_ENABLED = "true";
  const config = { operations: { create: { path: "/create" }, upload: { path: "/upload" }, lookup: { path: "/lookup/{idempotency_key}" } } };
  let writes = 0;
  Object.assign(db, {
    findFirst: async () => ({ ...row, config_json: config }),
    update: async ({ where }: { where: unknown }) => {
      writes++;
      assert.deepEqual(where, { id: 4, tenant_id: 7, updated_at: row.updated_at });
      throw new Prisma.PrismaClientKnownRequestError("stale", { code: "P2025", clientVersion: "test" });
    },
  });
  const activate = () => integrationAdminService.updateConnection({ tenantId: 7, id: 4, status: "ACTIVE" });
  const binding = { tenantId: 8, connectionId: 4, origin: row.base_url, reference: row.credential_reference, slot: "TEST_SLOT" };
  env.ERP_CONNECTION_BINDINGS = JSON.stringify([binding]);
  await assert.rejects(activate(), { code: "INTEGRATION_DESTINATION_DENIED" });
  assert.equal(writes, 0);
  env.ERP_CONNECTION_BINDINGS = JSON.stringify([{ ...binding, tenantId: 7 }]);
  for (const invalid of [
    { create: { path: "/create", method: "GET" } },
    { create: { path: "/create", idempotency_header: "Authorization" } },
    { lookup: { path: "/lookup/{idempotency_key}", method: "POST" } },
    { lookup: { path: "/lookup" } },
    { lookup: { path: "/lookup#{idempotency_key}" } },
    { upload: { path: "/upload", method: "GET" } },
    { upload: { path: "/upload", content_mode: "TEXT" } },
  ]) {
    await assert.rejects(integrationAdminService.updateConnection({
      tenantId: 7, id: 4, status: "ACTIVE", config: { operations: { ...config.operations, ...invalid } },
    }), { code: "INTEGRATION_CONNECTION_INVALID" });
  }
  assert.equal(writes, 0);
  await assert.rejects(activate(), { code: "INTEGRATION_CONNECTION_CHANGED" });
  assert.equal(writes, 1);
});

test("PostgreSQL keeps disabled drafts private and activates only the registered tenant connection", {
  skip: process.env.RUN_POSTGRES_INTEGRATION !== "1",
}, async t => {
  const prefix = "w4-connection-" + Date.now();
  const priorFlag = env.ERP_INTEGRATION_ENABLED, priorBindings = env.ERP_CONNECTION_BINDINGS;
  const tenant = await prisma.tenants.create({ data: { name: prefix, domain: prefix + ".test", status: "active" } });
  t.after(async () => {
    env.ERP_INTEGRATION_ENABLED = priorFlag;
    env.ERP_CONNECTION_BINDINGS = priorBindings;
    await prisma.integration_connections.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.users.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.tenants.delete({ where: { id: tenant.id } });
  });
  env.ERP_INTEGRATION_ENABLED = "true";
  const actor = await prisma.users.create({ data: { tenant_id: tenant.id, email: prefix + "@example.test", password_hash: "test-only", status: "active" } });
  const draft = await integrationAdminService.createConnection({
    tenantId: tenant.id, actorId: actor.id, name: prefix, connectorType: "REST", baseUrl: row.base_url,
    credentialReference: row.credential_reference,
    config: { operations: { create: { path: "/create" }, upload: { path: "/upload" }, lookup: { path: "/lookup/{idempotency_key}" } } },
  });
  assert.equal(draft.status, "DISABLED");
  assert.doesNotMatch(JSON.stringify(await integrationAdminService.listConnections(tenant.id)), /TEST_LABEL|\/create/);
  const update = { tenantId: tenant.id, id: draft.id, status: "ACTIVE" as const };
  await assert.rejects(integrationAdminService.updateConnection({ ...update, tenantId: tenant.id + 1 }), { code: "INTEGRATION_CONNECTION_NOT_FOUND" });
  env.ERP_CONNECTION_BINDINGS = "[]";
  await assert.rejects(integrationAdminService.updateConnection(update), { code: "INTEGRATION_DESTINATION_DENIED" });
  env.ERP_CONNECTION_BINDINGS = JSON.stringify([{ tenantId: tenant.id, connectionId: draft.id, origin: row.base_url, reference: row.credential_reference, slot: "TEST_SLOT" }]);
  assert.equal((await integrationAdminService.updateConnection(update)).status, "ACTIVE");
  await assert.rejects(integrationAdminService.updateConnection({ ...update, baseUrl: "https://other.example" }), { code: "INTEGRATION_DESTINATION_DENIED" });
  env.ERP_CONNECTION_BINDINGS = "[]";
  assert.equal((await integrationAdminService.updateConnection({ ...update, status: "DISABLED" })).status, "DISABLED");
});
