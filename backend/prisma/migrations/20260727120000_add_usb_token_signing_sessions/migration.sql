ALTER TABLE "signers"
ADD COLUMN IF NOT EXISTS "signing_method" TEXT;

CREATE TABLE "usb_token_signing_sessions" (
  "id" TEXT NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "document_id" INTEGER NOT NULL,
  "sign_request_id" INTEGER NOT NULL,
  "signer_id" INTEGER NOT NULL,
  "field_id" INTEGER NOT NULL,
  "initiated_by" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'issued',
  "source_storage_key" TEXT NOT NULL,
  "source_sha256" TEXT NOT NULL,
  "source_size_bytes" INTEGER NOT NULL,
  "appearance_manifest" JSONB NOT NULL,
  "appearance_manifest_sha256" TEXT NOT NULL,
  "activation_token_hash" TEXT NOT NULL,
  "agent_token_hash" TEXT,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "result_storage_key" TEXT,
  "result_sha256" TEXT,
  "result_size_bytes" INTEGER,
  "certificate_subject" TEXT,
  "certificate_issuer" TEXT,
  "certificate_serial" TEXT,
  "certificate_fingerprint" TEXT,
  "signing_time" TIMESTAMP(3),
  "validation_status" TEXT,
  "validation_summary" TEXT,
  "attempt_count" INTEGER NOT NULL DEFAULT 0,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "activated_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "failed_at" TIMESTAMP(3),
  "cancelled_at" TIMESTAMP(3),
  "error_code" TEXT,
  "error_message" TEXT,
  CONSTRAINT "usb_token_signing_sessions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "usb_token_signing_sessions_tenant_id_sign_request_id_idx"
  ON "usb_token_signing_sessions"("tenant_id", "sign_request_id");
CREATE INDEX "usb_token_signing_sessions_tenant_id_signer_id_idx"
  ON "usb_token_signing_sessions"("tenant_id", "signer_id");
CREATE INDEX "usb_token_signing_sessions_expires_at_idx"
  ON "usb_token_signing_sessions"("expires_at");

CREATE UNIQUE INDEX "usb_token_signing_sessions_one_active_signer"
  ON "usb_token_signing_sessions"("signer_id")
  WHERE "status" IN ('issued', 'activated', 'uploading');

ALTER TABLE "usb_token_signing_sessions"
  ADD CONSTRAINT "usb_token_signing_sessions_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "usb_token_signing_sessions"
  ADD CONSTRAINT "usb_token_signing_sessions_document_id_fkey"
  FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "usb_token_signing_sessions"
  ADD CONSTRAINT "usb_token_signing_sessions_sign_request_id_fkey"
  FOREIGN KEY ("sign_request_id") REFERENCES "sign_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "usb_token_signing_sessions"
  ADD CONSTRAINT "usb_token_signing_sessions_signer_id_fkey"
  FOREIGN KEY ("signer_id") REFERENCES "signers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "usb_token_signing_sessions"
  ADD CONSTRAINT "usb_token_signing_sessions_field_id_fkey"
  FOREIGN KEY ("field_id") REFERENCES "sign_request_fields"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "usb_token_signing_sessions"
  ADD CONSTRAINT "usb_token_signing_sessions_initiated_by_fkey"
  FOREIGN KEY ("initiated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
