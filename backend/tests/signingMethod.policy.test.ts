import assert from "node:assert/strict";
import test from "node:test";
import {
  canUseElectronicSigningForRequest,
  canUseUsbTokenForRequest,
  requestSigningMethod,
} from "../src/modules/signRequests/signingMethod.policy";

const internal = (order: number, method: string | null = null) => ({
  is_internal: true,
  signing_order: order,
  signing_method: method,
});

test("USB Token accepts only internal signers with unique sequential orders", () => {
  assert.deepEqual(canUseUsbTokenForRequest("sequential", [internal(1), internal(2), internal(3)]), { allowed: true });
  assert.equal(canUseUsbTokenForRequest("parallel", [internal(1)]).allowed, false);
  assert.equal(canUseUsbTokenForRequest("sequential", [internal(1), { ...internal(2), is_internal: false }]).allowed, false);
  assert.equal(canUseUsbTokenForRequest("sequential", [internal(1), internal(1)]).allowed, false);
});

test("the first selected signing method locks the whole request", () => {
  assert.equal(requestSigningMethod([internal(1, "usb_token"), internal(2)]), "usb_token");
  assert.equal(canUseElectronicSigningForRequest([internal(1, "usb_token"), internal(2)]).allowed, false);
  assert.equal(canUseUsbTokenForRequest("sequential", [internal(1, "electronic"), internal(2)]).allowed, false);
  assert.equal(requestSigningMethod([internal(1, "usb_token"), internal(2, "electronic")]), "mixed");
  assert.equal(canUseElectronicSigningForRequest([internal(1, "usb_token"), internal(2, "electronic")]).allowed, false);
  assert.equal(canUseUsbTokenForRequest("sequential", [internal(1, "usb_token"), internal(2, "electronic")]).allowed, false);
});
