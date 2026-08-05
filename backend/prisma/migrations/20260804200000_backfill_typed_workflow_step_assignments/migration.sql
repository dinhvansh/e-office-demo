-- The previous backfill ran before 20260804190000 derived step_type.  Backfill
-- only deterministic legacy mappings now that every Runtime V2 step is typed.
-- Do not guess an administrator for an unmappable template: stop the upgrade
-- with a clear error instead of leaving an active but unusable workflow.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "workflow_steps" s
    JOIN "workflows" w ON w."id" = s."workflow_id"
    WHERE NOT EXISTS (
      SELECT 1 FROM "workflow_step_assignments" a
      WHERE a."workflow_step_id" = s."id" AND a."tenant_id" = w."tenant_id"
    )
    AND s."step_type" <> 'EXTERNAL_SIGN'::"WorkflowStepType"
    AND COALESCE(s."assignee_type", s."approver_type") NOT IN ('specific_user', 'user', 'department_manager', 'department', 'position_in_department', 'position', 'manager', 'direct_manager')
  ) THEN
    RAISE EXCEPTION 'Cannot backfill workflow_step_assignments: a typed legacy step has no deterministic assignment mapping';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "workflow_steps" s
    JOIN "workflows" w ON w."id" = s."workflow_id"
    WHERE NOT EXISTS (SELECT 1 FROM "workflow_step_assignments" a WHERE a."workflow_step_id" = s."id" AND a."tenant_id" = w."tenant_id")
      AND (
        (COALESCE(s."assignee_type", s."approver_type") IN ('specific_user', 'user') AND NOT EXISTS (
          SELECT 1 FROM "users" u WHERE u."id" = COALESCE(s."assignee_user_id", s."approver_id") AND u."tenant_id" = w."tenant_id"
        )) OR
        (COALESCE(s."assignee_type", s."approver_type") IN ('department_manager', 'department') AND NOT EXISTS (
          SELECT 1 FROM "departments" d WHERE d."id" = COALESCE(s."assignee_department_id", s."approver_id") AND d."tenant_id" = w."tenant_id"
        )) OR
        (COALESCE(s."assignee_type", s."approver_type") IN ('position_in_department', 'position') AND NOT EXISTS (
          SELECT 1 FROM "positions" p WHERE p."id" = COALESCE(s."assignee_position_id", s."approver_id") AND p."tenant_id" = w."tenant_id"
        ))
      )
  ) THEN
    RAISE EXCEPTION 'Cannot backfill workflow_step_assignments: legacy assignment reference is missing or belongs to another tenant';
  END IF;
END $$;

INSERT INTO "workflow_step_assignments" (
  "tenant_id", "workflow_step_id", "assignment_type", "user_id", "department_id", "position_id", "role_label", "quantity", "created_at", "updated_at"
)
SELECT
  w."tenant_id", s."id",
  CASE
    WHEN s."step_type" = 'EXTERNAL_SIGN' THEN 'EXTERNAL_PLACEHOLDER'::"WorkflowAssignmentType"
    WHEN COALESCE(s."assignee_type", s."approver_type") IN ('specific_user', 'user') THEN 'USER'::"WorkflowAssignmentType"
    WHEN COALESCE(s."assignee_type", s."approver_type") IN ('department_manager', 'department') THEN 'DEPARTMENT'::"WorkflowAssignmentType"
    WHEN COALESCE(s."assignee_type", s."approver_type") IN ('position_in_department', 'position') THEN 'POSITION'::"WorkflowAssignmentType"
    ELSE 'MANAGER'::"WorkflowAssignmentType"
  END,
  CASE WHEN COALESCE(s."assignee_type", s."approver_type") IN ('specific_user', 'user') THEN COALESCE(s."assignee_user_id", s."approver_id") END,
  CASE WHEN COALESCE(s."assignee_type", s."approver_type") IN ('department_manager', 'department') THEN COALESCE(s."assignee_department_id", s."approver_id") END,
  CASE WHEN COALESCE(s."assignee_type", s."approver_type") IN ('position_in_department', 'position') THEN COALESCE(s."assignee_position_id", s."approver_id") END,
  s."step_name", CASE WHEN s."step_type" = 'EXTERNAL_SIGN' THEN 1 END, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "workflow_steps" s
JOIN "workflows" w ON w."id" = s."workflow_id"
WHERE NOT EXISTS (
  SELECT 1 FROM "workflow_step_assignments" a
  WHERE a."workflow_step_id" = s."id" AND a."tenant_id" = w."tenant_id"
);
