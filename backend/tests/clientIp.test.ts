import assert from "node:assert/strict";
import test from "node:test";
import type { Request } from "express";
import { getClientIp, normalizeClientIp } from "../src/core/http/clientIp";

test("normalizes IPv4-mapped addresses recorded by Node and trusted proxies", () => {
  assert.equal(normalizeClientIp("::ffff:203.0.113.25"), "203.0.113.25");
  assert.equal(normalizeClientIp("not-an-ip"), undefined);
});

test("uses Express req.ip so configured trust proxy can expose the public client address", () => {
  const req = { ip: "203.0.113.25", socket: { remoteAddress: "172.19.0.1" } } as Request;
  assert.equal(getClientIp(req), "203.0.113.25");
});
