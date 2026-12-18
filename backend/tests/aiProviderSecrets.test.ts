import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { destinations, seal, unlock, updateKeys, type Tx } from "../src/modules/ai/providerSecrets";
import { discover } from "../src/modules/ai/providerAdmin";
import { prisma } from "../src/config/prisma";
import { policy } from "../src/modules/ai/library";

test("encrypted keys bind to tenant, environment, profile, protocol and endpoint", async t => {
  const old = process.env;
  const dir = mkdtempSync(join(tmpdir(), "provider-"));
  process.env = { ...old, AI_KEY_DIRECTORY: dir, AI_EXTERNAL_ENABLED: "false", NODE_ENV: "production",
    AI_LOCAL_TEST: "true", AI_PROVIDER_ORIGINS: "https://example.test,https://invalid:99999,http://127.0.0.1:5481" };
  t.after(() => { process.env = old; rmSync(dir, { recursive: true, force: true }); });
  assert.deepEqual(destinations(), ["https://api.openai.com", "https://api.anthropic.com", "https://example.test"]);
  const identity = { tenantId: 42, env: "DEV" };
  const connection = { origin: "https://api.openai.com", model: "test", inputMicros: 1, outputMicros: 2, enabled: false };
  const [p] = policy.parse({ version: 1, quota: 1, budgetCents: 10, profiles: [{ id: "QA", region: "us",
    protocol: "chat", retention: "none", purposes: ["APP_BRIEF_TO_DRAFT"], connection }] }).profiles;
  const key = randomUUID();
  const encrypted = seal(identity, p, key);
  assert.ok(!encrypted.includes(key));
  assert.equal(unlock(identity, p, encrypted), key);
  assert.throws(() => unlock({ ...identity, tenantId: 43 }, p, encrypted));
  assert.throws(() => unlock({ ...identity, env: "TEST" }, p, encrypted));
  assert.throws(() => unlock(identity, { ...p, id: "QB" }, encrypted));
  assert.throws(() => unlock(identity, { ...p, protocol: "messages" }, encrypted));
  assert.throws(() => unlock(identity, p, encrypted.slice(4)));
  const changed = { ...p, connection: { ...connection, origin: "https://example.test" } };
  assert.throws(() => unlock(identity, changed, encrypted));
  let saved = [{ id: p.id, sealed: encrypted }];
  const tx = { tenant_settings: { findUnique: async () => ({ setting_value: saved }),
    upsert: async ({ update }: { update: { setting_value: typeof saved } }) => { saved = update.setting_value; } } } as unknown as Tx;
  await assert.rejects(updateKeys(tx, identity, 1, [p], [{ ...p, connection: { ...connection, enabled: true } }], []));
  await updateKeys(tx, identity, 1, [p], [p], []);
  assert.equal(saved[0].sealed, encrypted);
  await updateKeys(tx, identity, 1, [p], [changed], []);
  assert.deepEqual(saved, []);
  await updateKeys(tx, identity, 1, [], [p], [{ id: p.id, key }]);
  assert.equal(unlock(identity, p, saved[0].sealed), key);
  await updateKeys(tx, identity, 1, [p], [p], [{ id: p.id, key: null }]);
  assert.deepEqual(saved, []);
});

test("model discovery checks the operator switch and never forwards a local key to a hosted origin", async t => {
  const old = process.env;
  process.env = { ...old, NODE_ENV: "test", AI_LOCAL_TEST: "true", AI_EXTERNAL_ENABLED: "false" };
  t.after(() => { process.env = old; });
  const session = { tenantId: 42, userId: 1 };
  const request = { origin: "http://127.0.0.1:5481", protocol: "chat", key: randomUUID() };
  t.mock.method(prisma, "$transaction", async (run: (tx: unknown) => Promise<void>) =>
    run({ $queryRaw: async () => [{ role: "super_admin" }] }));
  let metadataBytes = 970000;
  const network = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, request.origin + "/v1/models");
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer " + request.key);
    return Response.json({ models: [{ description: "x".repeat(metadataBytes) }], data: [{ id: "demo" }, { id: request.key }, { id: "demo" }, { id: "<bad>" }] });
  });
  await assert.rejects(discover(session, request));
  process.env.AI_EXTERNAL_ENABLED = "true";
  await assert.rejects(discover(session, { ...request, origin: "https://api.openai.com" }));
  await assert.rejects(discover(session, { ...request, origin: "http://localhost:9999" }));
  assert.equal(network.mock.callCount(), 0);
  assert.deepEqual(await discover(session, request), ["demo"]);
  assert.equal(network.mock.callCount(), 1);
  metadataBytes = 2 * 1024 * 1024;
  await assert.rejects(discover(session, request));
  assert.equal(network.mock.callCount(), 2);
});
