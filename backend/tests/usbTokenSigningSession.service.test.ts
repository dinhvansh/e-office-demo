import assert from "node:assert/strict";
import test from "node:test";
import { buildUsbSignatureMetadata, toUsbTokenSessionDTO } from "../src/modules/signRequests/usbTokenSigningSession.service";

test("USB Token manifest uses the bounded E-Office business signing reason", () => {
  const metadata = buildUsbSignatureMetadata();
  assert.deepEqual(metadata, { reason: "Ký xác nhận tài liệu trên E-Office" });
  assert.ok(metadata.reason.length <= 200);
});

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
    validation_status: null,
    signing_time: null,
    result_version_id: null,
    certificate_subject: null,
    certificate_issuer: null,
    certificate_fingerprint: null,
  });

  assert.deepEqual(Object.keys(dto).sort(), [
    "activated_at", "appearance_manifest_sha256", "cancelled_at", "certificate_fingerprint",
    "certificate_issuer", "certificate_subject", "completed_at", "created_at",
    "error_code", "expires_at", "failed_at", "field_id", "id", "result_version_id",
    "signer_id", "signing_method", "signing_time", "status", "updated_at", "validation_status",
  ]);
  assert.equal("source_storage_key" in dto, false);
  assert.equal("activation_token_hash" in dto, false);
  assert.equal("agent_token_hash" in dto, false);
});

test("USB Token imported DTO exposes only a shortened certificate fingerprint", () => {
  const now = new Date("2026-07-27T10:00:00.000Z");
  const dto = toUsbTokenSessionDTO({
    id: "session-1", status: "imported", field_id: 9, signer_id: 8,
    appearance_manifest_sha256: "manifest-hash", expires_at: now, created_at: now,
    updated_at: now, activated_at: now, completed_at: now, failed_at: null,
    cancelled_at: null, error_code: null, validation_status: "cryptographically_valid",
    signing_time: now, result_version_id: 12, certificate_subject: "CN=Signer",
    certificate_issuer: "CN=Issuer", certificate_fingerprint: "1234567890ABCDEF1234567890ABCDEF12345678",
  });
  assert.equal(dto.certificate_fingerprint, "1234567890AB…");
  assert.equal(dto.result_version_id, 12);
  assert.equal("result_storage_key" in dto, false);
});
