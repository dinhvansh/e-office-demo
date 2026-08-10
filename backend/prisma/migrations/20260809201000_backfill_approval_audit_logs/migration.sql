INSERT INTO "audit_logs" (
  "document_id", "event", "user_id", "metadata", "created_at"
)
SELECT
  approval."document_id",
  CASE
    WHEN approval."action" = 'approved' THEN 'workflow.approval.approved'
    ELSE 'workflow.approval.rejected'
  END,
  approval."approver_user_id",
  jsonb_build_object(
    'approval_id', approval."id",
    'comment', approval."comment",
    'backfilled', true
  ),
  approval."acted_at"
FROM "document_approvals" approval
WHERE approval."action" IN ('approved', 'rejected')
  AND approval."acted_at" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "audit_logs" audit
    WHERE audit."document_id" = approval."document_id"
      AND audit."event" = CASE
        WHEN approval."action" = 'approved' THEN 'workflow.approval.approved'
        ELSE 'workflow.approval.rejected'
      END
      AND audit."metadata" ->> 'approval_id' = approval."id"::text
  );
