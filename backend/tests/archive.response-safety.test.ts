import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeArchiveDocument } from "../src/modules/archive/archive.service";

test("archive responses omit storage and signer secrets", () => {
  const safe = sanitizeArchiveDocument({
    id: 7, tenant_id: 2, file_path: "tenant/2/private.pdf", signed_file_path: "tenant/2/signed.pdf",
    hash: "secret-hash", artifact_metadata: { storageKey: "private" },
    sign_request: { id: 9, signers: [{ id: 11, email: "x@example.test", signing_token: "secret", otp_code: "123456" }] },
    title: "Archived document",
  });
  assert.equal("file_path" in safe, false);
  assert.equal("signed_file_path" in safe, false);
  assert.equal("hash" in safe, false);
  assert.equal("artifact_metadata" in safe, false);
  assert.deepEqual(safe.sign_request.signers[0], { id: 11, email: "x@example.test" });
});
