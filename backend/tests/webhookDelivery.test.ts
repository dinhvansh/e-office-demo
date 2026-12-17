import assert from "node:assert/strict";
import test from "node:test";
import crypto from "node:crypto";
import { createServer } from "node:http";
import { request } from "undici";
import { DeliveryError } from "../src/modules/outbox/deliveryError";
import { toPublicWebhook } from "../src/modules/webhooks/webhooks.controller";
import { WebhookUrlSafetyError } from "../src/modules/webhooks/webhookUrlSafety";
import { webhooksRepository } from "../src/modules/webhooks/webhooks.repository";
import { createPinnedLookup, WebhookService } from "../src/modules/webhooks/webhooks.service";

const webhook = (id: number) => ({
  id,
  tenant_id: 7,
  url: `https://hooks.example.test/${id}`,
  events: ["sign.completed"],
  secret: "test-secret-at-least-16-characters",
  active: true,
  consecutive_failures: 0,
  last_success_at: null,
  last_failure_at: null,
  last_error: null,
  deleted_at: null,
  created_at: new Date(),
  updated_at: new Date(),
});

const response = (statusCode: number, body = "ok") => ({
  statusCode,
  body: (async function* () { yield Buffer.from(body); })(),
});

const repositoryMethods = [
  "findActiveByTenantId", "findTerminalDelivery", "nextAttemptNo", "createLog", "recordSuccess", "recordFailure",
] as const;

const snapshotRepository = (repository: Record<string, unknown>) => Object.fromEntries(
  repositoryMethods.map((name) => [name, repository[name]]),
);

test("pinned DNS lookup supports Node 24 single and all-address callback shapes", async () => {
  const lookup = createPinnedLookup({ address: "93.184.216.34", family: 4 });
  const single = await new Promise<{ address: string | object[]; family?: number }>((resolve, reject) => {
    lookup("hooks.example.test", { all: false }, (error, address, family) => {
      if (error) reject(error);
      else resolve({ address, family });
    });
  });
  assert.equal(single.address, "93.184.216.34");
  assert.equal(single.family, 4);

  const all = await new Promise<string | object[]>((resolve, reject) => {
    lookup("hooks.example.test", { all: true }, (error, addresses) => {
      if (error) reject(error);
      else resolve(addresses);
    });
  });
  assert.deepEqual(all, [{ address: "93.184.216.34", family: 4 }]);
});

test("Node 24 Undici connects through the pinned resolver without ERR_INVALID_IP_ADDRESS", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(204);
    response.end();
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");

  const repository = webhooksRepository as unknown as Record<string, (...args: never[]) => Promise<unknown>>;
  const originals = snapshotRepository(repository);
  const logs: Array<Record<string, unknown>> = [];
  repository.findActiveByTenantId = async () => [{ ...webhook(1), url: `http://hooks.example.test:${address.port}/test` }];
  repository.findTerminalDelivery = async () => null;
  repository.nextAttemptNo = async () => 1;
  repository.createLog = async (data: Record<string, unknown>) => { logs.push(data); return data; };
  repository.recordSuccess = async () => undefined;
  repository.recordFailure = async () => undefined;

  const service = new WebhookService(request, async (value) => ({ url: new URL(value), address: "127.0.0.1", family: 4 }));
  try {
    await service.emit(7, "sign.completed", {}, { sourceEventId: "pinned-transport", emittedAt: new Date() });
    assert.equal(logs.length, 1);
    assert.equal(logs[0].outcome, "SUCCEEDED");
  } finally {
    Object.assign(repository, originals);
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("public webhook DTO never exposes the signing secret", () => {
  const result = toPublicWebhook({ ...webhook(1), last_error: "legacy-private" });
  assert.equal(JSON.stringify(result).includes("legacy-private"), false);
  assert.equal("secret" in result, false);
  assert.equal(result.has_secret, true);
});

test("delivery signs the exact body, includes stable id and records success", async () => {
  const repository = webhooksRepository as unknown as Record<string, (...args: never[]) => Promise<unknown>>;
  const originals = snapshotRepository(repository);
  const logs: Array<Record<string, unknown>> = [];
  let requestOptions: { body?: string; headers?: Record<string, string> } | undefined;
  repository.findActiveByTenantId = async () => [webhook(1)];
  repository.findTerminalDelivery = async () => null;
  repository.nextAttemptNo = async () => 1;
  repository.createLog = async (data: Record<string, unknown>) => { logs.push(data); return data; };
  repository.recordSuccess = async () => undefined;
  repository.recordFailure = async () => undefined;
  const service = new WebhookService((async (_url: string | URL, options?: unknown) => {
    requestOptions = options as typeof requestOptions;
    return response(204) as never;
  }) as never, async (value) => ({ url: new URL(value), address: "93.184.216.34", family: 4 }));
  try {
    await service.emit(7, "sign.completed", { document_id: 9 }, { sourceEventId: "outbox-1", emittedAt: "2026-08-20T00:00:00.000Z" });
    assert.equal(logs.length, 1);
    assert.equal(logs[0].deliveryId, "outbox-1:1");
    for (const key of ["payload", "requestUrl", "response", "error"]) assert.equal(key in logs[0], false);
    assert.equal(logs[0].outcome, "SUCCEEDED");
    const body = requestOptions?.body || "";
    const timestamp = requestOptions?.headers?.["X-EOffice-Timestamp"] || "";
    const expected = crypto.createHmac("sha256", webhook(1).secret).update(`${timestamp}.${body}`).digest("hex");
    assert.equal(requestOptions?.headers?.["X-EOffice-Signature"], `v1=${expected}`);
    assert.equal(JSON.parse(body).id, "outbox-1:1");
  } finally {
    Object.assign(repository, originals);
  }
});

test("retry skips an endpoint that already succeeded and retries only the failed endpoint", async () => {
  const repository = webhooksRepository as unknown as Record<string, (...args: never[]) => Promise<unknown>>;
  const originals = snapshotRepository(repository);
  const calls = new Map<number, number>();
  const logs: Array<Record<string, unknown>> = [];
  let retryRound = false;
  repository.findActiveByTenantId = async () => [webhook(1), webhook(2)];
  repository.findTerminalDelivery = async (webhookId: number) => retryRound && webhookId === 1 ? { outcome: "SUCCEEDED" } : null;
  repository.nextAttemptNo = async (_webhookId: number) => retryRound ? 2 : 1;
  repository.createLog = async (data: Record<string, unknown>) => { logs.push(data); return data; };
  repository.recordSuccess = async () => undefined;
  repository.recordFailure = async () => undefined;
  const service = new WebhookService((async (url: string | URL) => {
    const id = Number(String(url).split("/").at(-1));
    calls.set(id, (calls.get(id) || 0) + 1);
    if (id === 2 && !retryRound) return response(503, "unavailable") as never;
    return response(200) as never;
  }) as never, async (value) => ({ url: new URL(value), address: "93.184.216.34", family: 4 }));
  try {
    await assert.rejects(
      service.emit(7, "sign.completed", {}, { sourceEventId: "outbox-2", emittedAt: new Date() }),
      (error: unknown) => error instanceof DeliveryError && error.retryable,
    );
    retryRound = true;
    await service.emit(7, "sign.completed", {}, { sourceEventId: "outbox-2", emittedAt: new Date() });
    assert.equal(calls.get(1), 1);
    assert.equal(calls.get(2), 2);
    assert.deepEqual(logs.map((log) => log.outcome), ["SUCCEEDED", "RETRYABLE_FAILURE", "SUCCEEDED"]);
  } finally {
    Object.assign(repository, originals);
  }
});

test("redirect and oversized responses are permanent failures", async () => {
  const repository = webhooksRepository as unknown as Record<string, (...args: never[]) => Promise<unknown>>;
  const originals = snapshotRepository(repository);
  const logs: Array<Record<string, unknown>> = [];
  repository.findActiveByTenantId = async () => [webhook(1)];
  repository.findTerminalDelivery = async () => null;
  repository.nextAttemptNo = async () => 1;
  repository.createLog = async (data: Record<string, unknown>) => { logs.push(data); return data; };
  repository.recordSuccess = async () => undefined;
  repository.recordFailure = async () => undefined;
  try {
    const resolve = async (value: string) => ({ url: new URL(value), address: "93.184.216.34", family: 4 as const });
    const redirect = new WebhookService((async () => response(302) as never) as never, resolve);
    await redirect.emit(7, "sign.completed", {}, { sourceEventId: "redirect", emittedAt: new Date() });
    const oversized = new WebhookService((async () => response(200, "x".repeat(65 * 1024)) as never) as never, resolve);
    await oversized.emit(7, "sign.completed", {}, { sourceEventId: "large", emittedAt: new Date() });
    assert.equal(logs[0].outcome, "PERMANENT_FAILURE");
    assert.equal(logs[0].errorCode, "HTTP_302");
    assert.equal(logs[1].outcome, "PERMANENT_FAILURE");
    assert.equal(logs[1].errorCode, "RESPONSE_TOO_LARGE");
  } finally {
    Object.assign(repository, originals);
  }
});

test("a destination that resolves into a blocked network fails permanently without HTTP", async () => {
  const repository = webhooksRepository as unknown as Record<string, (...args: never[]) => Promise<unknown>>;
  const originals = snapshotRepository(repository);
  const logs: Array<Record<string, unknown>> = [];
  let requests = 0;
  repository.findActiveByTenantId = async () => [webhook(1)];
  repository.findTerminalDelivery = async () => null;
  repository.nextAttemptNo = async () => 1;
  repository.createLog = async (data: Record<string, unknown>) => { logs.push(data); return data; };
  repository.recordSuccess = async () => undefined;
  repository.recordFailure = async () => undefined;
  const service = new WebhookService((async () => { requests += 1; return response(200) as never; }) as never, async () => {
    throw new WebhookUrlSafetyError("blocked", "WEBHOOK_URL_NETWORK_BLOCKED");
  });
  try {
    await service.emit(7, "sign.completed", {}, { sourceEventId: "blocked", emittedAt: new Date() });
    assert.equal(requests, 0);
    assert.equal(logs[0].outcome, "PERMANENT_FAILURE");
    assert.equal(logs[0].errorCode, "WEBHOOK_URL_NETWORK_BLOCKED");
  } finally {
    Object.assign(repository, originals);
  }
});
