import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { isExplicitAgentRetryCode } from "../src/modules/signRequests/usbTokenAgent.controller";

test("user-correctable Agent failures require an explicit retry without a new signing operation", () => {
  for (const code of ["PIN_CANCELLED", "PIN_INVALID", "TOKEN_NOT_FOUND", "TOKEN_REMOVED", "CERTIFICATE_NOT_FOUND", "PRIVATE_KEY_NOT_FOUND", "PRIVATE_KEY_UNAVAILABLE", "MIDDLEWARE_NOT_FOUND", "MIDDLEWARE_TIMEOUT", "PROVIDER_UNAVAILABLE"]) {
    assert.equal(isExplicitAgentRetryCode(code), true);
  }
});

test("cryptographic and locked-token failures are not blindly retried", () => {
  for (const code of ["TOKEN_LOCKED", "SIGNING_FAILED", "PRIVATE_KEY_OPERATION_FAILED", "LOCAL_VALIDATION_FAILED", "SIGNATURE_INVALID", "SESSION_EXPIRED"]) {
    assert.equal(isExplicitAgentRetryCode(code), false);
  }
});

test("retryable failure invalidates the already-used activation secret", () => {
  const source = fs.readFileSync(path.join(process.cwd(), "src/modules/signRequests/usbTokenAgent.controller.ts"), "utf8");
  const retryBranch = source.slice(source.indexOf("data: retryable"), source.indexOf(": { status: \"failed\""));
  assert.match(retryBranch, /activation_token_hash: sha256\(crypto\.randomBytes\(32\)\)/);
});
