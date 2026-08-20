-- Snapshot the immutable PDF revision consumed by each USB Token operation.
-- Revision 0 means the document source before the first persisted
-- document_versions row. Later sessions point to the exact prior version.
ALTER TABLE "usb_token_signing_sessions"
  ADD COLUMN "source_version_no" INTEGER NOT NULL DEFAULT 0;

UPDATE "usb_token_signing_sessions" AS session
SET "source_version_no" = COALESCE((
  SELECT MAX(version."version_no")
  FROM "document_versions" AS version
  WHERE version."document_id" = session."document_id"
    AND version."sha256" = session."source_sha256"
), 0);

ALTER TABLE "usb_token_signing_sessions"
  ADD CONSTRAINT "usb_token_signing_sessions_source_version_nonnegative"
  CHECK ("source_version_no" >= 0);

CREATE INDEX "usb_token_signing_sessions_document_id_source_version_no_idx"
  ON "usb_token_signing_sessions"("document_id", "source_version_no");
