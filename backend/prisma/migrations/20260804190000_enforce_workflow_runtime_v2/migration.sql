-- Runtime V2 supports one deterministic release policy: sequential steps and
-- ALL participants in each step. Data was backfilled by the preceding phases.
UPDATE "workflows" SET "approval_mode" = 'sequential'
WHERE "approval_mode" IS DISTINCT FROM 'sequential';

ALTER TABLE "workflows" DROP CONSTRAINT IF EXISTS "workflows_approval_mode_check";
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_approval_mode_check"
  CHECK ("approval_mode" = 'sequential');

UPDATE "workflow_steps"
SET "completion_mode" = 'all', "min_required" = NULL, "is_parallel" = FALSE
WHERE "completion_mode" IS DISTINCT FROM 'all'
   OR "min_required" IS NOT NULL
   OR "is_parallel" IS TRUE;

ALTER TABLE "workflow_steps" DROP CONSTRAINT IF EXISTS "workflow_steps_completion_mode_check";
ALTER TABLE "workflow_steps" ADD CONSTRAINT "workflow_steps_completion_mode_check"
  CHECK ("completion_mode" = 'all');

-- Backfill templates created before step_type became the workflow authority.
-- Unknown legacy combinations intentionally remain NULL so the NOT NULL change
-- fails loudly instead of guessing a signing method.
UPDATE "workflow_steps"
SET "step_type" = CASE
  WHEN "participant_role" IS NULL OR LOWER(TRIM("participant_role")) = 'approver'
    THEN 'APPROVAL'::"WorkflowStepType"
  WHEN LOWER(TRIM("participant_role")) = 'signer'
    AND LOWER(TRIM("signature_method")) = 'electronic'
    THEN 'INTERNAL_ELECTRONIC_SIGN'::"WorkflowStepType"
  WHEN LOWER(TRIM("participant_role")) = 'signer'
    AND LOWER(TRIM("signature_method")) = 'usb_token'
    THEN 'USB_TOKEN_SIGN'::"WorkflowStepType"
  WHEN LOWER(TRIM("participant_role")) IN ('external', 'external_signer', 'external_placeholder')
    THEN 'EXTERNAL_SIGN'::"WorkflowStepType"
  ELSE NULL
END
WHERE "step_type" IS NULL;

ALTER TABLE "workflow_steps" ALTER COLUMN "step_type" SET NOT NULL;
