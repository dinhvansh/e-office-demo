import assert from "node:assert/strict";
import test from "node:test";
import { isExplicitAgentRetryCode } from "../src/modules/signRequests/usbTokenAgent.controller";

test("user-correctable Agent failures require an explicit retry without a new signing operation", () => {
  for (const code of ["PIN_CANCELLED", "PIN_INVALID", "TOKEN_NOT_FOUND", "CERTIFICATE_NOT_FOUND", "PRIVATE_KEY_UNAVAILABLE", "MIDDLEWARE_NOT_FOUND"]) {
    assert.equal(isExplicitAgentRetryCode(code), true);
  }
});

test("cryptographic and locked-token failures are not blindly retried", () => {
  for (const code of ["TOKEN_LOCKED", "SIGNING_FAILED", "LOCAL_VALIDATION_FAILED", "SIGNATURE_INVALID", "SESSION_EXPIRED"]) {
    assert.equal(isExplicitAgentRetryCode(code), false);
  }
});
