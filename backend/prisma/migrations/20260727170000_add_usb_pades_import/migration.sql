ALTER TABLE "audit_logs" ADD COLUMN "metadata" JSONB;

ALTER TABLE "document_versions"
  ADD COLUMN "sha256" TEXT,
  ADD COLUMN "signing_method" TEXT,
  ADD COLUMN "signer_id" INTEGER,
  ADD COLUMN "sign_request_id" INTEGER,
  ADD COLUMN "usb_token_session_id" TEXT,
  ADD COLUMN "certificate_fingerprint" TEXT,
  ADD COLUMN "signing_time" TIMESTAMP(3),
  ADD COLUMN "validation_status" TEXT,
  ADD COLUMN "validation_summary" JSONB;

CREATE UNIQUE INDEX "document_versions_usb_token_session_id_key"
  ON "document_versions"("usb_token_session_id");

ALTER TABLE "usb_token_signing_sessions"
  ADD COLUMN "validation_started_at" TIMESTAMP(3),
  ADD COLUMN "imported_at" TIMESTAMP(3),
  ADD COLUMN "result_version_id" INTEGER;

CREATE UNIQUE INDEX "usb_token_signing_sessions_result_version_id_key"
  ON "usb_token_signing_sessions"("result_version_id");
CREATE INDEX "usb_token_signing_sessions_result_sha256_idx"
  ON "usb_token_signing_sessions"("result_sha256");

ALTER TABLE "usb_token_signing_sessions"
  ADD CONSTRAINT "usb_token_signing_sessions_result_version_id_fkey"
  FOREIGN KEY ("result_version_id") REFERENCES "document_versions"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
