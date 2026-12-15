import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import test from "node:test";
import express from "express";
import { env } from "../src/config/env";
import { redis } from "../src/config/redis";
import { allowPrincipal, closeQuotaClient, sharedLoginQuota, takeQuota } from "../src/middleware/sharedQuotas";

test("shared quotas serialize two clients and isolate tenants", { skip: process.env.RUN_REDIS_QUOTA_TEST !== "1" }, async t => {
  assert.equal(env.NODE_ENV, "test");
  const other = redis.duplicate();
  const previous = env.SHARED_QUOTAS_ENABLED;
  t.after(() => { env.SHARED_QUOTAS_ENABLED = previous; closeQuotaClient(); other.disconnect(); redis.disconnect(); });
  const group = randomUUID();
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) =>
    takeQuota(i % 2 ? redis : other, group, [["tenant", 5], ["user", 3]])));
  assert.equal(results.filter(n => n === 0).length, 3);
  assert.ok(results.filter(Boolean).every(n => n > 0 && n <= 60000));
  assert.equal(await takeQuota(other, group, [["tenant", 5], ["another", 3]]), 0);
  assert.equal(await takeQuota(redis, group + "-other", [["tenant", 5], ["user", 3]]), 0);
  const tenant = Math.floor(Math.random() * 1000000000) + 1;
  const app = express();
  app.use(express.json());
  app.post("/login", sharedLoginQuota, (_req, res) => { res.sendStatus(204); });
  app.post("/write", async (req, res) => {
    if (await allowPrincipal(req, res, tenant, 1) && await allowPrincipal(req, res, tenant, 1)) res.sendStatus(204);
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const post = (path: string) => fetch("http://127.0.0.1:" + address.port + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: group + "@example.test" }),
  });
  env.SHARED_QUOTAS_ENABLED = "true";
  for (let i = 0; i < 10; i++) assert.equal((await post("/login")).status, 204);
  const limited = await post("/login");
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("Retry-After")) > 0);
  for (let i = 0; i < 60; i++) assert.equal((await post("/write")).status, 204);
  assert.equal((await post("/write")).status, 429);
  closeQuotaClient();
  assert.equal((await post("/write")).status, 503);
  env.SHARED_QUOTAS_ENABLED = "false";
  assert.equal((await post("/write")).status, 204);
});
