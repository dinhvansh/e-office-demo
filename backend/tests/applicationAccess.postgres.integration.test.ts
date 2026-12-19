import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../src/config/prisma";
import { client, type Audit, type Binding, type Grant } from "../tools/access/sdk";
import { cli, session } from "../tools/access/adapters";

test("EX14 isolated HTTP checks Core permissions on each CLI and MCP call", {
  skip: process.env.RUN_POSTGRES_INTEGRATION !== "1", timeout: 60000,
}, async t => {
  const [db] = await prisma.$queryRaw<{ ns: string }[]>`SELECT current_schema() AS ns`;
  assert.ok(["applications_ci", "wave5check"].includes(db.ns));
  const { app } = await import("../src/app");
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => { server.close(); await prisma.$disconnect(); });
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const url = "http://127.0.0.1:" + addr.port + "/api/v1";
  const password = randomUUID(), password_hash = await bcrypt.hash(password, 5);
  async function actor() {
    const tenant = await prisma.tenants.create({ data: { name: randomUUID(), status: "active" } });
    const email = randomUUID() + "@example.test";
    const user = await prisma.users.create({ data: { email, password_hash, tenant_id: tenant.id, role: "super_admin", status: "active" } });
    const response = await fetch(url + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }) });
    assert.equal(response.status, 200);
    return { user, tenant, token: (await response.json()).data.tokens.accessToken };
  }
  const a = await actor(), b = await actor();
  const doc = await prisma.documents.create({ data: { tenant_id: a.tenant.id, owner_id: a.user.id, status: "draft",
    title: "PRIVATE_TITLE", file_path: "PRIVATE_FILE" } });
  const setting = await prisma.tenant_settings.create({ data: { tenant_id: a.tenant.id, setting_key: "dynamic_forms_enabled",
    setting_value: true, updated_by: a.user.id } });
  const events: Audit[] = [];
  let token = a.token;
  const grant: Grant = { channel: "cli", issuer: "sandbox", audience: "eoffice-sandbox", expiresAt: Date.now() + 60000,
    revoked: false, subject: a.user.id, tenant: a.tenant.id, kind: "human",
    scopes: ["identity:read", "capabilities:read", "requests:catalog:read", "documents:metadata:read", "tasks:read"] };
  const binding: Binding = { actor: a.user.id, tenant: a.tenant.id, current: () => grant, audit: e => events.push(e),
    get: (path, requestId, signal) => fetch(url + path, { signal, redirect: "error",
      headers: { Authorization: "Bearer " + token, "X-Request-Id": requestId } }) };
  const api = client(binding, "cli");
  const who = await cli(api, ["--profile", "sandbox", "whoami", "--json"]);
  assert.deepEqual(who.body, { ok: true, data: { user: { id: a.user.id }, tenant: { id: a.tenant.id } } });
  assert.deepEqual(await api.document(doc.id), { id: doc.id, version: 1, status: "draft" });
  assert.deepEqual((await api.tasks(1)).tasks, []);
  assert.deepEqual(await api.read("types"), []);
  token = b.token;
  await assert.rejects(api.read("types"), /DENIED/);
  const foreign = client({ ...binding, actor: b.user.id, tenant: b.tenant.id,
    current: () => ({ ...grant, subject: b.user.id, tenant: b.tenant.id }) }, "cli");
  await assert.rejects(foreign.document(doc.id), /DENIED/);
  token = a.token;
  grant.channel = "mcp";
  const dispatch = session(client(binding, "mcp"));
  const rpc = (method: string, params = {}, id: number | undefined = 1) =>
    dispatch(JSON.stringify({ jsonrpc: "2.0", id: method.startsWith("notifications/") ? undefined : id, method, params }));
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "test", version: "1" }, capabilities: {} });
  await rpc("notifications/initialized");
  const tool = { name: "eoffice_request_types_list", arguments: {} };
  assert.match(JSON.stringify(await rpc("tools/list")), /eoffice_request_types_list/);
  assert.doesNotMatch(JSON.stringify(await rpc("tools/call", tool)), /isError/);
  await prisma.tenant_settings.update({ where: { tenant_id_setting_key: { tenant_id: a.tenant.id, setting_key: setting.setting_key } },
    data: { setting_value: false } });
  assert.match(JSON.stringify(await rpc("tools/call", tool)), /DENIED/);
  await prisma.tenant_settings.update({ where: { tenant_id_setting_key: { tenant_id: a.tenant.id, setting_key: setting.setting_key } },
    data: { setting_value: true } });
  await prisma.users.updateMany({ where: { tenant_id: a.tenant.id, id: a.user.id }, data: { role: "user" } });
  assert.match(JSON.stringify(await rpc("tools/call", tool)), /DENIED/);
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE_|example.test|Bearer/);
  assert.ok(events.some(e => e.outcome === "DENIED" && e.channel === "mcp"));
});
