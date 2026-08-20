-- Durable webhook delivery metadata, health projection and soft deletion.
ALTER TABLE "webhooks"
  ADD COLUMN "consecutive_failures" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "last_success_at" TIMESTAMP(3),
  ADD COLUMN "last_failure_at" TIMESTAMP(3),
  ADD COLUMN "last_error" TEXT,
  ADD COLUMN "deleted_at" TIMESTAMP(3);

ALTER TABLE "webhook_logs"
  ADD COLUMN "tenant_id" INTEGER,
  ADD COLUMN "delivery_id" TEXT,
  ADD COLUMN "attempt_no" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "request_url" TEXT,
  ADD COLUMN "outcome" TEXT,
  ADD COLUMN "duration_ms" INTEGER,
  ADD COLUMN "error_code" TEXT;

UPDATE "webhook_logs" AS log
SET
  "tenant_id" = webhook."tenant_id",
  "delivery_id" = 'legacy:' || log."id"::text,
  "request_url" = webhook."url",
  "outcome" = CASE
    WHEN log."status_code" BETWEEN 200 AND 299 AND log."error" IS NULL THEN 'SUCCEEDED'
    WHEN log."status_code" BETWEEN 400 AND 499 THEN 'PERMANENT_FAILURE'
    ELSE 'RETRYABLE_FAILURE'
  END
FROM "webhooks" AS webhook
WHERE webhook."id" = log."webhook_id";

ALTER TABLE "webhook_logs"
  ALTER COLUMN "tenant_id" SET NOT NULL,
  ALTER COLUMN "delivery_id" SET NOT NULL,
  ALTER COLUMN "request_url" SET NOT NULL,
  ALTER COLUMN "outcome" SET NOT NULL;

ALTER TABLE "webhook_logs"
  ADD CONSTRAINT "webhook_logs_attempt_positive" CHECK ("attempt_no" >= 1),
  ADD CONSTRAINT "webhook_logs_duration_nonnegative" CHECK ("duration_ms" IS NULL OR "duration_ms" >= 0),
  ADD CONSTRAINT "webhook_logs_outcome_check" CHECK ("outcome" IN ('SUCCEEDED', 'PERMANENT_FAILURE', 'RETRYABLE_FAILURE', 'SKIPPED')),
  ADD CONSTRAINT "webhook_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

DROP INDEX "webhooks_tenant_id_idx";
CREATE INDEX "webhooks_tenant_id_deleted_at_idx" ON "webhooks"("tenant_id", "deleted_at");
CREATE INDEX "webhooks_tenant_id_active_idx" ON "webhooks"("tenant_id", "active");
CREATE UNIQUE INDEX "webhook_logs_webhook_id_delivery_id_attempt_no_key" ON "webhook_logs"("webhook_id", "delivery_id", "attempt_no");
CREATE INDEX "webhook_logs_tenant_id_sent_at_idx" ON "webhook_logs"("tenant_id", "sent_at");
CREATE INDEX "webhook_logs_webhook_id_sent_at_idx" ON "webhook_logs"("webhook_id", "sent_at");
CREATE INDEX "webhook_logs_delivery_id_idx" ON "webhook_logs"("delivery_id");
DROP INDEX "webhook_logs_webhook_id_idx";
DROP INDEX "webhook_logs_sent_at_idx";
