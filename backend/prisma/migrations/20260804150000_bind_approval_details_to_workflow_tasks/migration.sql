ALTER TABLE "document_approvals"
  ADD COLUMN IF NOT EXISTS "workflow_task_id" INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS "document_approvals_workflow_task_id_key"
  ON "document_approvals" ("workflow_task_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'document_approvals_workflow_task_id_fkey'
  ) THEN
    ALTER TABLE "document_approvals"
      ADD CONSTRAINT "document_approvals_workflow_task_id_fkey"
      FOREIGN KEY ("workflow_task_id") REFERENCES "workflow_tasks"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
