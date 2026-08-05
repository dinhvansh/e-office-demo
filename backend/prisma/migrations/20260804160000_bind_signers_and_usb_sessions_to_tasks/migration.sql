ALTER TABLE "signers"
  ADD COLUMN "workflow_task_id" INTEGER;

ALTER TABLE "usb_token_signing_sessions"
  ADD COLUMN "workflow_task_id" INTEGER;

CREATE UNIQUE INDEX "signers_workflow_task_id_key"
  ON "signers"("workflow_task_id");

CREATE INDEX "usb_token_signing_sessions_tenant_id_workflow_task_id_idx"
  ON "usb_token_signing_sessions"("tenant_id", "workflow_task_id");

ALTER TABLE "signers"
  ADD CONSTRAINT "signers_workflow_task_id_fkey"
  FOREIGN KEY ("workflow_task_id") REFERENCES "workflow_tasks"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "usb_token_signing_sessions"
  ADD CONSTRAINT "usb_token_signing_sessions_workflow_task_id_fkey"
  FOREIGN KEY ("workflow_task_id") REFERENCES "workflow_tasks"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
