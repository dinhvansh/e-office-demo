import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

function check(app: string, cors: string, secure: string, sameSite = "lax") {
  const result = spawnSync(process.execPath, ["-e", "require('./.test-dist/src/config/env.js')"], {
    env: { ...process.env, NODE_ENV: "production", APP_BASE_URL: app, CORS_ORIGIN: cors,
      AUTH_COOKIE_SECURE: secure, AUTH_COOKIE_SAME_SITE: sameSite, RATE_LIMIT_BYPASS_EMAILS: "" },
    encoding: "utf8",
  });
  assert.ifError(result.error);
  return result.status;
}

test("production URL and cookie configuration preserves local demo and enforces HTTPS elsewhere", () => {
  const origin = "https://office.example.test";
  assert.equal(check(origin, origin + ", https://portal.example.test", "true"), 0);
  assert.equal(check("http://localhost:3000", "http://127.0.0.1:3000", "false"), 0);
  assert.equal(check("http://[::1]:3000", "http://[::1]:3000", "false"), 0);
  assert.equal(check("http://localhost", "http://localhost", "false", "none"), 1);
  assert.equal(check(origin, origin, "false"), 1);
  assert.equal(check(origin, origin, "yes"), 1);
  for (const invalid of ["http://office.example.test", "http://localhost.example.test", "ftp://office.example.test",
    "https://a:b@office.example.test", "https://*.example.test"]) {
    assert.equal(check(invalid, invalid, "true"), 1);
  }
  for (const invalid of ["*", "http://localhost:3000", origin + "/path", origin + ",http://portal.example.test"]) {
    assert.equal(check(origin, invalid, "true"), 1);
  }
});
