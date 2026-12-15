import { env } from "../src/config/env";
import { tenantsRouter } from "../src/modules/tenants/tenants.routes";
import { webhooksRouter } from "../src/modules/webhooks/webhooks.routes";
import { settingsService } from "../src/modules/settings/settings.service";
import { errorHandler } from "../src/core/middlewares/errorHandler";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import test, { type TestContext } from "node:test";
import express, { type ErrorRequestHandler } from "express";
import { prisma } from "../src/config/prisma";
import { authGuard } from "../src/modules/auth/auth.middleware";
import { apiTokensService as tokens } from "../src/modules/webhooks/apiTokens.service";

const options = { skip: process.env.RUN_POSTGRES_INTEGRATION !== "1" };

async function fixture(t: TestContext) {
  const key = randomUUID();
  const tenant = await prisma.tenants.create({ data: { name: key, status: "active" } });
  const tenantId = tenant.id;
  t.after(async () => {
    await prisma.users.deleteMany({ where: { tenant_id: tenantId } });
    await prisma.roles.deleteMany({ where: { tenant_id: tenantId } });
    await prisma.tenants.delete({ where: { id: tenantId } });
  });
  const user = await prisma.users.create({
    data: { tenant_id: tenantId, email: key + "@example.test", password_hash: "unused", status: "active" },
  });
  return { tenantId, userId: user.id };
}

test("simultaneous first issuances preserve both entries without exposing hashes", options, async (t) => {
  const { tenantId, userId } = await fixture(t);
  const issued = await Promise.all(["one", "two"].map(name => tokens.createForTenant(tenantId, userId, name)));
  const listed = await tokens.listForTenant(tenantId);
  assert.deepEqual(listed.map(x => x.name).sort(), ["one", "two"]);
  for (const entry of issued) {
    assert.equal("token_hash" in entry.metadata, false);
    assert.equal(JSON.stringify(listed).includes(entry.token), false);
    assert.equal((await tokens.authenticate(entry.token))?.id, entry.metadata.id);
  }
  assert.ok(listed.every(x => !("token_hash" in x)));
});

test("AT35 revocation survives overlapping usage and issuance, including a delayed touch", options, async (t) => {
  const { tenantId, userId } = await fixture(t);
  const first = await tokens.createForTenant(tenantId, userId, "one");
  const id = first.metadata.id;
  const [revoked, second] = await Promise.all([
    tokens.revokeForTenant(tenantId, id, userId),
    tokens.createForTenant(tenantId, userId, "two"),
    tokens.touchLastUsed(tenantId, id),
  ]);
  assert.ok(revoked?.revoked_at);
  await tokens.touchLastUsed(tenantId, id);
  assert.deepEqual(await tokens.revokeForTenant(tenantId, id, userId), revoked);
  assert.equal(Boolean(await tokens.authenticate(first.token)), false);
  assert.equal((await tokens.authenticate(second.token))?.id, second.metadata.id);
  assert.equal((await tokens.listForTenant(tenantId)).length, 2);
});

test("tenant boundaries apply to issuance, usage, listing and revocation", options, async (t) => {
  const a = await fixture(t);
  const b = await fixture(t);
  const issued = await tokens.createForTenant(a.tenantId, a.userId, "one");
  await assert.rejects(tokens.createForTenant(b.tenantId, a.userId, "invalid"), { statusCode: 403 });
  assert.equal(await tokens.revokeForTenant(b.tenantId, issued.metadata.id, b.userId), null);
  await tokens.touchLastUsed(b.tenantId, issued.metadata.id);
  assert.deepEqual(await tokens.listForTenant(b.tenantId), []);
  assert.deepEqual(await tokens.listForTenant(a.tenantId), [issued.metadata]);
});

test("HTTP guard records accepted use and rejects subsequent requests after revocation", options, async (t) => {
  const { tenantId, userId } = await fixture(t);
  const { token, metadata } = await tokens.createForTenant(tenantId, userId, "local");
  const app = express();
  app.get("/session", authGuard, (req, res) => { res.json(req.auth); });
  const errors: ErrorRequestHandler = (err, _req, res, _next) => { res.sendStatus(err.statusCode ?? 500); };
  app.use(errors);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const check = () => fetch("http://127.0.0.1:" + address.port + "/session", {
    headers: { Authorization: "Bearer " + token },
  });
  await prisma.users.update({ where: { id: userId }, data: { status: "disabled" } });
  assert.equal((await check()).status, 403);
  await prisma.users.update({ where: { id: userId }, data: { status: "active" } });
  await prisma.tenants.update({ where: { id: tenantId }, data: { status: "disabled" } });
  assert.equal((await check()).status, 403);
  await prisma.tenants.update({ where: { id: tenantId }, data: { status: "active" } });
  assert.equal((await tokens.listForTenant(tenantId))[0].last_used_at, null);
  const result = await check();
  assert.equal(result.status, 200);
  assert.equal((await result.json()).tenantId, tenantId);
  await t.waitFor(async () => assert.ok((await tokens.listForTenant(tenantId))[0].last_used_at));
  await tokens.revokeForTenant(tenantId, metadata.id, userId);
  assert.equal((await check()).status, 401);
});

test("invalid settings are preserved when issuance cannot complete", options, async (t) => {
  const { tenantId, userId } = await fixture(t);
  const setting = await prisma.tenant_settings.create({
    data: { tenant_id: tenantId, setting_key: "api_tokens", setting_value: [{ legacy: true }] },
  });
  await assert.rejects(tokens.createForTenant(tenantId, userId, "one"), { statusCode: 500 });
  const after = await prisma.tenant_settings.findUniqueOrThrow({ where: { id: setting.id } });
  assert.deepEqual(after.setting_value, setting.setting_value);
});

test("inconsistent tenant metadata cannot authenticate or appear in a tenant list", options, async (t) => {
  const a = await fixture(t);
  const b = await fixture(t);
  const issued = await tokens.createForTenant(a.tenantId, a.userId, "one");
  await prisma.tenant_settings.updateMany({
    where: { tenant_id: a.tenantId, setting_key: "api_tokens" },
    data: { tenant_id: b.tenantId },
  });
  assert.deepEqual(await tokens.listForTenant(b.tenantId), []);
  assert.equal(Boolean(await tokens.authenticate(issued.token)), false);
});

test("AT34 machine token is audience-bound, expiring and limited to tenant profile GET", options, async t => {
  const { tenantId, userId } = await fixture(t);
  const original = env.SCOPED_API_TOKEN_AUDIENCE;
  t.after(() => { env.SCOPED_API_TOKEN_AUDIENCE = original; });
  env.SCOPED_API_TOKEN_AUDIENCE = undefined;
  const legacy = await tokens.createForTenant(tenantId, userId, "legacy");
  env.SCOPED_API_TOKEN_AUDIENCE = "fixture";
  const issued = await tokens.createForTenant(tenantId, userId, "scoped");
  assert.equal(issued.metadata.scope, "tenant.profile.read");
  assert.equal(Date.parse(issued.metadata.expires_at!) - Date.parse(issued.metadata.created_at), 3600_000);
  assert.ok(!("api_tokens" in await settingsService.getAllSettings(tenantId)));
  const app = express();
  app.use(express.json());
  app.use("/tenants", tenantsRouter);
  app.use("/webhooks", webhooksRouter);
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const call = (path = "/tenants/me", method = "GET", bearer = issued.token) =>
    fetch("http://127.0.0.1:" + address.port + path, { method, headers: { Authorization: "Bearer " + bearer } });
  const permission = await prisma.permissions.upsert({
    where: { resource_action: { resource: "webhooks", action: "create" } },
    create: { resource: "webhooks", action: "create" }, update: {},
  });
  await prisma.roles.create({ data: { tenant_id: tenantId, name: "Issuer",
    user_roles: { create: { user_id: userId } }, role_permissions: { create: { permission_id: permission.id } } } });
  const session = jwt.sign({ sub: userId, tenantId }, env.JWT_SECRET, { expiresIn: "2m" });
  const issue = (body: unknown) => fetch("http://127.0.0.1:" + address.port + "/webhooks/api-tokens", {
    method: "POST", headers: { Authorization: "Bearer " + session, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal((await issue({ name: "profile" })).status, 400);
  assert.equal((await issue({ name: "profile", scope: "tenant.profile.read", tenant_id: tenantId })).status, 400);
  const result = await issue({ name: "profile", scope: "tenant.profile.read" });
  assert.equal(result.status, 201);
  const payload = (await result.json()).data;
  assert.ok(!("token_hash" in payload.metadata));
  assert.equal((await call(undefined, "GET", legacy.token)).status, 401);
  for (const [path, method] of [["/tenants/me", "PUT"], ["/tenants/me/stats", "GET"],
    ["/webhooks/api-tokens", "POST"], ["/webhooks/api-tokens", "GET"], ["/tenants/me", "HEAD"]]) {
    const response = await call(path, method);
    assert.equal(response.status, 403);
    if (method !== "HEAD") assert.equal((await response.json()).error.code, "TOKEN_SCOPE_DENIED");
  }
  assert.ok((await tokens.listForTenant(tenantId)).every(row => !row.last_used_at));
  const response = await call();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.tenant.id, tenantId);
  await t.waitFor(async () => assert.ok((await tokens.listForTenant(tenantId)).some(row => row.last_used_at)));
  env.SCOPED_API_TOKEN_AUDIENCE = "different";
  assert.equal((await call()).status, 401);
  env.SCOPED_API_TOKEN_AUDIENCE = undefined;
  assert.equal((await call()).status, 401);
  env.SCOPED_API_TOKEN_AUDIENCE = "fixture";
  const where = { tenant_id: tenantId, setting_key: "api_tokens" };
  const data = (await prisma.tenant_settings.findFirstOrThrow({ where })).setting_value as Record<string, string>[];
  const stored = data.find(row => row.id === issued.metadata.id);
  assert.equal(stored?.token_hash, "v2:" + createHash("sha256").update(issued.token).digest("hex"));
  for (const changes of [{ expires_at: new Date(0).toISOString() }, { expires_at: "invalid" },
    { scope: "other" }, { tenant_id: tenantId + 1 }, { expires_at: new Date(Date.now() + 7200_000).toISOString() }]) {
    await prisma.tenant_settings.updateMany({ where, data: {
      setting_value: data.map(row => row.id === issued.metadata.id ? { ...row, ...changes } : row),
    } });
    assert.equal((await call()).status, 401);
  }
  await prisma.tenant_settings.updateMany({ where, data: { setting_value: data } });
  await tokens.revokeForTenant(tenantId, issued.metadata.id, userId);
  assert.equal((await call()).status, 401);
});
