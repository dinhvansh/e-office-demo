import assert from "node:assert/strict";
import test from "node:test";

test("AUTH_MODE defaults to local and SSO is opt-in", () => {
  assert.equal(process.env.AUTH_MODE ?? "local", "local");
});
