BEGIN;

CREATE TYPE "DocumentGenerationPurpose" AS ENUM ('PREVIEW', 'OFFICIAL');
CREATE TYPE "DocumentGenerationStatus" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'RETRYABLE_FAILED', 'PERMANENT_FAILED', 'SUPERSEDED', 'CANCELLED');
CREATE TYPE "FormAttachmentScanStatus" AS ENUM ('PENDING', 'CLEAN', 'REJECTED', 'ERROR');
CREATE TYPE "FormAttachmentCopyPolicy" AS ENUM ('COPY', 'REFERENCE_IMMUTABLE', 'REQUIRE_REUPLOAD');

CREATE TABLE "document_generation_runs" (
  "id" SERIAL NOT NULL, "tenant_id" INTEGER NOT NULL, "form_instance_id" INTEGER NOT NULL, "template_version_id" INTEGER NOT NULL,
  "purpose" "DocumentGenerationPurpose" NOT NULL, "input_canonical_hash" TEXT NOT NULL, "template_hash" TEXT NOT NULL,
  "converter_profile_hash" TEXT NOT NULL, "generation_key" TEXT NOT NULL, "status" "DocumentGenerationStatus" NOT NULL DEFAULT 'PENDING',
  "attempt_count" INTEGER NOT NULL DEFAULT 0, "lease_owner" TEXT, "lease_expires_at" TIMESTAMP(3), "source_docx_key" TEXT,
  "output_pdf_key" TEXT, "output_pdf_sha256" TEXT, "output_size" INTEGER, "output_mime_type" TEXT, "output_page_count" INTEGER,
  "watermark_applied" BOOLEAN NOT NULL DEFAULT false, "expires_at" TIMESTAMP(3), "last_error_code" TEXT,
  "last_error_message_sanitized" TEXT, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "started_at" TIMESTAMP(3), "completed_at" TIMESTAMP(3),
  CONSTRAINT "document_generation_runs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "document_generation_runs_attempt_count_check" CHECK ("attempt_count" >= 0),
  CONSTRAINT "document_generation_runs_ready_shape_check" CHECK ("status" <> 'READY' OR ("source_docx_key" IS NOT NULL AND "output_pdf_key" IS NOT NULL AND "output_pdf_sha256" IS NOT NULL AND "output_size" > 0 AND "output_mime_type" = 'application/pdf' AND "output_page_count" > 0 AND "completed_at" IS NOT NULL)),
  CONSTRAINT "document_generation_runs_preview_expiry_check" CHECK ("purpose" <> 'PREVIEW' OR "expires_at" IS NOT NULL)
);

CREATE TABLE "form_instance_attachments" (
  "id" SERIAL NOT NULL, "tenant_id" INTEGER NOT NULL, "form_instance_id" INTEGER NOT NULL, "field_key" TEXT, "storage_key" TEXT NOT NULL,
  "file_name" TEXT NOT NULL, "mime_type" TEXT NOT NULL, "size_bytes" INTEGER NOT NULL, "sha256" TEXT NOT NULL,
  "scan_status" "FormAttachmentScanStatus" NOT NULL DEFAULT 'PENDING', "copy_policy" "FormAttachmentCopyPolicy" NOT NULL DEFAULT 'COPY',
  "copied_to_document_attachment_id" INTEGER, "created_by" INTEGER NOT NULL, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "withdrawn_at" TIMESTAMP(3),
  CONSTRAINT "form_instance_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "form_instance_attachments_size_check" CHECK ("size_bytes" > 0),
  CONSTRAINT "form_instance_attachments_sha256_check" CHECK ("sha256" ~ '^[a-f0-9]{64}$')
);

CREATE UNIQUE INDEX "document_generation_runs_tenant_id_generation_key_key" ON "document_generation_runs"("tenant_id", "generation_key");
CREATE UNIQUE INDEX "document_generation_runs_id_tenant_key" ON "document_generation_runs"("id", "tenant_id");
CREATE INDEX "document_generation_runs_tenant_status_lease_idx" ON "document_generation_runs"("tenant_id", "status", "lease_expires_at");
CREATE INDEX "document_generation_runs_tenant_instance_purpose_idx" ON "document_generation_runs"("tenant_id", "form_instance_id", "purpose", "created_at");
CREATE UNIQUE INDEX "form_instance_attachments_id_tenant_key" ON "form_instance_attachments"("id", "tenant_id");
CREATE INDEX "form_instance_attachments_tenant_instance_scan_idx" ON "form_instance_attachments"("tenant_id", "form_instance_id", "scan_status");
CREATE INDEX "form_instance_attachments_tenant_sha256_idx" ON "form_instance_attachments"("tenant_id", "sha256");

ALTER TABLE "document_generation_runs" ADD CONSTRAINT "document_generation_runs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_generation_runs" ADD CONSTRAINT "document_generation_runs_form_instance_id_tenant_id_fkey" FOREIGN KEY ("form_instance_id", "tenant_id") REFERENCES "form_instances"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_generation_runs" ADD CONSTRAINT "document_generation_runs_template_version_id_tenant_id_fkey" FOREIGN KEY ("template_version_id", "tenant_id") REFERENCES "document_template_versions"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_instance_attachments" ADD CONSTRAINT "form_instance_attachments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_instance_attachments" ADD CONSTRAINT "form_instance_attachments_form_instance_id_tenant_id_fkey" FOREIGN KEY ("form_instance_id", "tenant_id") REFERENCES "form_instances"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "form_instance_attachments" ADD CONSTRAINT "form_instance_attachments_created_by_tenant_id_fkey" FOREIGN KEY ("created_by", "tenant_id") REFERENCES "users"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "form_instance_attachments" ADD CONSTRAINT "form_instance_attachments_copied_to_document_attachment_id_fkey" FOREIGN KEY ("copied_to_document_attachment_id") REFERENCES "document_attachments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
