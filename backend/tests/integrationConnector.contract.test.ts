import { env } from "../src/config/env";
import assert from "node:assert/strict";
import http from "node:http";
import test, { afterEach } from "node:test";
import { once } from "node:events";
import { integrationConnectorForTests } from "../src/modules/dynamicForms/integrationSync.service";

const priorBindings = env.ERP_CONNECTION_BINDINGS;
const priorFlag = env.ERP_INTEGRATION_ENABLED;
afterEach(() => {
  env.ERP_CONNECTION_BINDINGS = priorBindings;
  env.ERP_INTEGRATION_ENABLED = priorFlag;
});

async function server(handler: http.RequestListener) {
  env.ERP_INTEGRATION_ENABLED = "true";
  const instance = http.createServer(handler);
  instance.listen(0, "127.0.0.1");
  await once(instance, "listening");
  const address = instance.address();
  if (!address || typeof address === "string") throw new Error("Test server did not bind");
  env.ERP_CONNECTION_BINDINGS = JSON.stringify([{ tenantId: 1, connectionId: 2,
    reference: "none", origin: `http://127.0.0.1:${address.port}` }]);
  return { instance, baseUrl: `http://127.0.0.1:${address.port}` };
}

test("generic ERP connector sends idempotency and never follows a configured host escape", async () => {
  const received: { key?: string; body?: string } = {};
  const mock = await server((request, response) => { received.key = String(request.headers["idempotency-key"] || ""); let body = ""; request.on("data", (chunk) => { body += chunk; }); request.on("end", () => { received.body = body; response.setHeader("content-type", "application/json"); response.end(JSON.stringify({ result: { id: "erp-1" } })); }); });
  try {
    const result = await integrationConnectorForTests.call({ tenantId: 1, connectionId: 2, baseUrl: mock.baseUrl, credentialReference: "none", config: {}, operation: { method: "POST", path: "/documents", idempotency_header: "Idempotency-Key" }, fallbackMethod: "POST", refs: {}, idempotencyKey: "sync-1", body: { amount: 10 }, createCall: true });
    assert.deepEqual(result, { result: { id: "erp-1" } }); assert.equal(received.key, "sync-1"); assert.equal(received.body, '{"amount":10}');
    await assert.rejects(() => integrationConnectorForTests.call({ tenantId: 1, connectionId: 2, baseUrl: mock.baseUrl, credentialReference: "none", config: {}, operation: { path: "//evil.example/x" }, fallbackMethod: "GET", refs: {}, idempotencyKey: "sync-1" }));
  } finally { mock.instance.close(); await once(mock.instance, "close"); }
});

test("generic ERP connector treats create timeout and 5xx as uncertain, preserving lookup retry and not-found", async () => {
  const slow = await server((_request, response) => setTimeout(() => { response.end("{}"); }, 250));
  try { await assert.rejects(() => integrationConnectorForTests.call({ tenantId: 1, connectionId: 2, baseUrl: slow.baseUrl, credentialReference: "none", config: {}, operation: { path: "/create", timeout_ms: 100 }, fallbackMethod: "POST", refs: {}, idempotencyKey: "sync-timeout", body: {}, createCall: true }), (error: unknown) => (error as { kind?: string }).kind === "UNKNOWN_COMMIT"); } finally { slow.instance.close(); await once(slow.instance, "close"); }
  const failures = await server((request, response) => { response.statusCode = request.url === "/lookup" ? 404 : 503; response.end("{}"); });
  try {
    await assert.rejects(() => integrationConnectorForTests.call({ tenantId: 1, connectionId: 2, baseUrl: failures.baseUrl, credentialReference: "none", config: {}, operation: { path: "/create" }, fallbackMethod: "POST", refs: {}, idempotencyKey: "sync-5xx", body: {}, createCall: true }), { kind: "UNKNOWN_COMMIT" });
    await assert.rejects(() => integrationConnectorForTests.call({ tenantId: 1, connectionId: 2, baseUrl: failures.baseUrl, credentialReference: "none", config: {}, operation: { path: "/search" }, fallbackMethod: "GET", refs: {}, idempotencyKey: "lookup-5xx" }), { kind: "RETRYABLE" });
    await assert.rejects(() => integrationConnectorForTests.call({ tenantId: 1, connectionId: 2, baseUrl: failures.baseUrl, credentialReference: "none", config: {}, operation: { path: "/lookup" }, fallbackMethod: "GET", refs: {}, idempotencyKey: "sync-404" }), (error: unknown) => (error as { kind?: string }).kind === "NOT_FOUND");
  } finally { failures.instance.close(); await once(failures.instance, "close"); }
});

test("AT36 only an unambiguous operator-approved destination can reach the connector", async () => {
  let calls = 0;
  const mock = await server((_req, res) => { calls++; res.end("{}"); });
  try {
    const request = { tenantId: 1, connectionId: 2, baseUrl: mock.baseUrl, credentialReference: "none",
      config: {}, operation: { path: "/test" }, fallbackMethod: "GET", refs: {}, idempotencyKey: "test" };
    const rule = JSON.parse(env.ERP_CONNECTION_BINDINGS)[0];
    env.ERP_INTEGRATION_ENABLED = "false";
    await assert.rejects(integrationConnectorForTests.call(request), { code: "INTEGRATION_DESTINATION_DENIED" });
    env.ERP_INTEGRATION_ENABLED = "true";
    for (const rules of [[], [rule, rule], [{ ...rule, tenantId: 3 }], [{ ...rule, connectionId: 4 }],
      [{ ...rule, origin: "https://other.example" }], [{ ...rule, reference: "env:FIXTURE" }]]) {
      env.ERP_CONNECTION_BINDINGS = JSON.stringify(rules);
      await assert.rejects(integrationConnectorForTests.call(request), { code: "INTEGRATION_DESTINATION_DENIED" });
    }
    env.ERP_CONNECTION_BINDINGS = "invalid";
    await assert.rejects(integrationConnectorForTests.call(request), { code: "INTEGRATION_DESTINATION_DENIED" });
    assert.equal(calls, 0);
  } finally { mock.instance.close(); await once(mock.instance, "close"); }
});

test("operator binding determines the credential slot and header for an approved connection", async t => {
  const key = "EOFFICE_ERP_SECRET_CONTRACT_TEST";
  const previous = process.env[key];
  t.after(() => {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  });
  let calls = 0;
  const mock = await server((req, res) => {
    calls++;
    res.end(JSON.stringify({ received: req.headers["x-api-key"] === "synthetic-fixture" && !req.headers.authorization }));
  });
  try {
    const request = { tenantId: 1, connectionId: 2, baseUrl: mock.baseUrl, credentialReference: "env:FIXTURE",
      config: {}, operation: { path: "/test" }, fallbackMethod: "GET", refs: {}, idempotencyKey: "test" };
    env.ERP_CONNECTION_BINDINGS = JSON.stringify([{ tenantId: 1, connectionId: 2,
      origin: mock.baseUrl, reference: "env:FIXTURE", slot: "CONTRACT_TEST", header: "X-API-Key" }]);
    delete process.env[key];
    await assert.rejects(integrationConnectorForTests.call(request), { code: "INTEGRATION_DESTINATION_DENIED" });
    assert.equal(calls, 0);
    process.env[key] = "synthetic-fixture";
    assert.deepEqual(await integrationConnectorForTests.call(request), { received: true });
    assert.equal(calls, 1);
  } finally { mock.instance.close(); await once(mock.instance, "close"); }
});

test("a successful HTTP create with unreadable JSON cannot be replayed as an ordinary failure", async () => {
  const mock = await server((_req, response) => response.end("not-json"));
  try {
    await assert.rejects(integrationConnectorForTests.call({
      tenantId: 1, connectionId: 2, baseUrl: mock.baseUrl, credentialReference: "none", config: {},
      operation: { path: "/create" }, fallbackMethod: "POST", refs: {}, idempotencyKey: "lost-body", createCall: true,
    }), { kind: "UNKNOWN_COMMIT", code: "INTEGRATION_CREATE_UNKNOWN_COMMIT" });
  } finally { mock.instance.close(); await once(mock.instance, "close"); }
});

test("ERP connector cancels declared and streamed oversized responses without waiting for EOF", async () => {
  const mock = await server((request, response) => {
    if (request.url === "/declared") {
      response.writeHead(200, { "Content-Length": 6 * 1024 * 1024 });
      response.flushHeaders();
      return;
    }
    // Each character takes three UTF-8 bytes. A character-count limit would miss this.
    const chunk = "€".repeat(32 * 1024);
    response.write('"');
    for (let i = 0; i < 55; i++) response.write(chunk);
    // Intentionally keep the socket open to require early cancellation.
  });
  try {
    for (const path of ["/declared", "/stream"]) {
      await assert.rejects(integrationConnectorForTests.call({
        tenantId: 1, connectionId: 2, baseUrl: mock.baseUrl, credentialReference: "none", config: {},
        operation: { path, timeout_ms: 5000 }, fallbackMethod: "GET", refs: {}, idempotencyKey: "bounded",
      }), { kind: "PERMANENT", code: "INTEGRATION_RESPONSE_TOO_LARGE" });
    }
  } finally {
    const closed = once(mock.instance, "close");
    mock.instance.close();
    mock.instance.closeAllConnections();
    await closed;
  }
});
