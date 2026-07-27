import assert from "node:assert/strict";
import test from "node:test";
import { toUsbTokenSessionDTO } from "../src/modules/signRequests/usbTokenSigningSession.service";

test("USB Token session status DTO never exposes storage keys or credential hashes", () => {
  const now = new Date("2026-07-27T10:00:00.000Z");
  const dto = toUsbTokenSessionDTO({
    id: "session-1",
    status: "issued",
    field_id: 9,
    signer_id: 8,
    appearance_manifest_sha256: "manifest-hash",
    expires_at: now,
    created_at: now,
    updated_at: now,
    activated_at: null,
    completed_at: null,
    failed_at: null,
    cancelled_at: null,
    error_code: null,
  });

  assert.deepEqual(Object.keys(dto).sort(), [
    "activated_at", "appearance_manifest_sha256", "cancelled_at", "completed_at",
    "created_at", "error_code", "expires_at", "failed_at", "field_id", "id",
    "signer_id", "status", "updated_at",
  ]);
  assert.equal("source_storage_key" in dto, false);
  assert.equal("activation_token_hash" in dto, false);
  assert.equal("agent_token_hash" in dto, false);
});
