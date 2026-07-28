import assert from "node:assert/strict";
import test from "node:test";
import {
  canUseElectronicSigningForRequest,
  canUseUsbTokenForRequest,
  requestSigningMethod,
  signerSigningMethod,
} from "../src/modules/signRequests/signingMethod.policy";

const internal = (order: number, method: string | null = null) => ({
  is_internal: true,
  signing_order: order,
  signing_method: method,
});

test("USB Token workflow steps require sequential signing but can coexist with electronic steps", () => {
  assert.deepEqual(canUseUsbTokenForRequest("sequential", [internal(1), internal(2), internal(3)]), { allowed: true });
  assert.equal(canUseUsbTokenForRequest("parallel", [internal(1)]).allowed, false);
  assert.equal(canUseUsbTokenForRequest("sequential", [internal(1, "usb_token"), { ...internal(2, "electronic"), is_internal: false }]).allowed, true);
});

test("the workflow signer snapshot decides the method; legacy null is electronic", () => {
  assert.equal(requestSigningMethod([internal(1, "usb_token"), internal(2)]), "usb_token");
  assert.equal(canUseElectronicSigningForRequest([internal(1, "usb_token"), internal(2)]).allowed, true);
  assert.equal(canUseUsbTokenForRequest("sequential", [internal(1, "electronic"), internal(2)]).allowed, true);
  assert.equal(requestSigningMethod([internal(1, "usb_token"), internal(2, "electronic")]), "mixed");
  assert.equal(signerSigningMethod(null), "electronic");
  assert.equal(signerSigningMethod("usb_token"), "usb_token");
});
