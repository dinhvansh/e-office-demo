-- Demo-only Runtime V1 retirement. Runtime V2 step_type and typed
-- workflow_step_assignments are the sole template orchestration contract.
ALTER TABLE "workflow_steps"
  DROP COLUMN "approver_type",
  DROP COLUMN "approver_id",
  DROP COLUMN "assignee_type",
  DROP COLUMN "assignee_user_id",
  DROP COLUMN "assignee_department_id",
  DROP COLUMN "assignee_position_id",
  DROP COLUMN "completion_mode",
  DROP COLUMN "min_required",
  DROP COLUMN "signature_method",
  DROP COLUMN "participant_role",
  DROP COLUMN "is_parallel";
