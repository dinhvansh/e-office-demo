ALTER TABLE "workflow_tasks"
  ADD COLUMN IF NOT EXISTS "sign_request_id" INTEGER;

UPDATE "workflow_tasks" AS task
SET "sign_request_id" = request."id"
FROM "sign_requests" AS request
WHERE request."workflow_task_id" = task."id"
  AND task."sign_request_id" IS NULL;

ALTER TABLE "sign_requests"
  DROP CONSTRAINT IF EXISTS "sign_requests_workflow_task_id_fkey";

DROP INDEX IF EXISTS "sign_requests_workflow_task_id_key";

ALTER TABLE "sign_requests"
  DROP COLUMN IF EXISTS "workflow_task_id";

CREATE INDEX IF NOT EXISTS "workflow_tasks_tenant_id_sign_request_id_idx"
  ON "workflow_tasks" ("tenant_id", "sign_request_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'workflow_tasks_sign_request_id_fkey'
  ) THEN
    ALTER TABLE "workflow_tasks"
      ADD CONSTRAINT "workflow_tasks_sign_request_id_fkey"
      FOREIGN KEY ("sign_request_id") REFERENCES "sign_requests"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
