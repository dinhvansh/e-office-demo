import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { once } from "node:events";
import { integrationConnectorForTests } from "../src/modules/dynamicForms/integrationSync.service";

async function server(handler: http.RequestListener) {
  const instance = http.createServer(handler);
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  const address = instance.address();
  if (!address || typeof address === "string") throw new Error("Test server did not bind");
  return { instance, baseUrl: `http://127.0.0.1:${address.port}` };
}

test("generic ERP connector sends idempotency and never follows a configured host escape", async () => {
  const received: { key?: string; body?: string } = {};
  const mock = await server((request, response) => { received.key = String(request.headers["idempotency-key"] || ""); let body = ""; request.on("data", (chunk) => { body += chunk; }); request.on("end", () => { received.body = body; response.setHeader("content-type", "application/json"); response.end(JSON.stringify({ result: { id: "erp-1" } })); }); });
  try {
    const result = await integrationConnectorForTests.call({ baseUrl: mock.baseUrl, credentialReference: "none", config: {}, operation: { method: "POST", path: "/documents", idempotency_header: "Idempotency-Key" }, fallbackMethod: "POST", refs: {}, idempotencyKey: "sync-1", body: { amount: 10 }, createCall: true });
    assert.deepEqual(result, { result: { id: "erp-1" } }); assert.equal(received.key, "sync-1"); assert.equal(received.body, '{"amount":10}');
    await assert.rejects(() => integrationConnectorForTests.call({ baseUrl: mock.baseUrl, credentialReference: "none", config: {}, operation: { path: "//evil.example/x" }, fallbackMethod: "GET", refs: {}, idempotencyKey: "sync-1" }));
  } finally { mock.instance.close(); await once(mock.instance, "close"); }
});

test("generic ERP connector distinguishes create timeout, retryable 5xx and lookup not-found", async () => {
  const slow = await server((_request, response) => setTimeout(() => { response.end("{}"); }, 250));
  try { await assert.rejects(() => integrationConnectorForTests.call({ baseUrl: slow.baseUrl, credentialReference: "none", config: {}, operation: { path: "/create", timeout_ms: 100 }, fallbackMethod: "POST", refs: {}, idempotencyKey: "sync-timeout", body: {}, createCall: true }), (error: unknown) => (error as { kind?: string }).kind === "UNKNOWN_COMMIT"); } finally { slow.instance.close(); await once(slow.instance, "close"); }
  const failures = await server((request, response) => { response.statusCode = request.url === "/lookup" ? 404 : 503; response.end("{}"); });
  try {
    await assert.rejects(() => integrationConnectorForTests.call({ baseUrl: failures.baseUrl, credentialReference: "none", config: {}, operation: { path: "/create" }, fallbackMethod: "POST", refs: {}, idempotencyKey: "sync-5xx", body: {}, createCall: true }), (error: unknown) => (error as { kind?: string }).kind === "RETRYABLE");
    await assert.rejects(() => integrationConnectorForTests.call({ baseUrl: failures.baseUrl, credentialReference: "none", config: {}, operation: { path: "/lookup" }, fallbackMethod: "GET", refs: {}, idempotencyKey: "sync-404" }), (error: unknown) => (error as { kind?: string }).kind === "NOT_FOUND");
  } finally { failures.instance.close(); await once(failures.instance, "close"); }
});
