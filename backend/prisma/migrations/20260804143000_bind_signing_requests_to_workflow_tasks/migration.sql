ALTER TABLE "sign_requests"
  ADD COLUMN IF NOT EXISTS "workflow_task_id" INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS "sign_requests_workflow_task_id_key"
  ON "sign_requests" ("workflow_task_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sign_requests_workflow_task_id_fkey'
  ) THEN
    ALTER TABLE "sign_requests"
      ADD CONSTRAINT "sign_requests_workflow_task_id_fkey"
      FOREIGN KEY ("workflow_task_id") REFERENCES "workflow_tasks"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
