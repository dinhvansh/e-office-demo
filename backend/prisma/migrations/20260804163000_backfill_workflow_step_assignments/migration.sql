-- Materialize template assignment rules so Runtime V2 no longer depends on
-- workflow_steps' compatibility columns. External signer identity is supplied
-- only when a document is submitted; templates contain a placeholder.
INSERT INTO "workflow_step_assignments" (
  "tenant_id", "workflow_step_id", "assignment_type", "user_id",
  "department_id", "position_id", "role_label", "quantity", "created_at", "updated_at"
)
SELECT
  w."tenant_id",
  s."id",
  CASE
    WHEN s."step_type" = 'EXTERNAL_SIGN' THEN 'EXTERNAL_PLACEHOLDER'::"WorkflowAssignmentType"
    WHEN COALESCE(s."assignee_type", s."approver_type") IN ('specific_user', 'user') THEN 'USER'::"WorkflowAssignmentType"
    WHEN COALESCE(s."assignee_type", s."approver_type") IN ('department_manager', 'department') THEN 'DEPARTMENT'::"WorkflowAssignmentType"
    WHEN COALESCE(s."assignee_type", s."approver_type") IN ('position_in_department', 'position') THEN 'POSITION'::"WorkflowAssignmentType"
    ELSE 'MANAGER'::"WorkflowAssignmentType"
  END,
  CASE WHEN COALESCE(s."assignee_type", s."approver_type") IN ('specific_user', 'user')
    THEN COALESCE(s."assignee_user_id", s."approver_id") ELSE NULL END,
  CASE WHEN COALESCE(s."assignee_type", s."approver_type") IN ('department_manager', 'department')
    THEN COALESCE(s."assignee_department_id", s."approver_id") ELSE NULL END,
  CASE WHEN COALESCE(s."assignee_type", s."approver_type") IN ('position_in_department', 'position')
    THEN COALESCE(s."assignee_position_id", s."approver_id") ELSE NULL END,
  s."step_name",
  CASE WHEN s."step_type" = 'EXTERNAL_SIGN' THEN 1 ELSE NULL END,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "workflow_steps" s
JOIN "workflows" w ON w."id" = s."workflow_id"
WHERE s."step_type" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "workflow_step_assignments" a
    WHERE a."workflow_step_id" = s."id" AND a."tenant_id" = w."tenant_id"
  );

-- V2 release semantics are sequential + ALL only.
UPDATE "workflows" SET "approval_mode" = 'sequential' WHERE "approval_mode" IS DISTINCT FROM 'sequential';
UPDATE "workflow_steps" SET "completion_mode" = 'all', "min_required" = NULL, "is_parallel" = false
WHERE "completion_mode" IS DISTINCT FROM 'all' OR "min_required" IS NOT NULL OR "is_parallel" = true;
