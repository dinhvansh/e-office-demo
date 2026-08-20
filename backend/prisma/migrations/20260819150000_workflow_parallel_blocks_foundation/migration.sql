-- Workflow Runtime V2 parallel-block foundation.
-- This migration is intentionally behavior-preserving: every existing step is
-- backfilled into its own ALL block, so existing runtimes remain sequential.

-- Preflight: never infer or repair an ambiguous active Runtime V2 snapshot.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "workflow_instance_steps" s
    JOIN "workflow_instances" i ON i."id" = s."workflow_instance_id"
    WHERE i."tenant_id" IS NULL OR i."tenant_id" <> s."tenant_id"
  ) THEN
    RAISE EXCEPTION 'Parallel-block preflight failed: runtime tenant mismatch';
  END IF;

  IF EXISTS (
    SELECT i."id"
    FROM "workflow_instances" i
    LEFT JOIN "workflow_instance_steps" s ON s."workflow_instance_id" = i."id"
    WHERE i."runtime_status" = 'ACTIVE'
    GROUP BY i."id"
    HAVING COUNT(*) FILTER (WHERE s."status" = 'ACTIVE') <> 1
  ) THEN
    RAISE EXCEPTION 'Parallel-block preflight failed: active sequential runtime must have exactly one active step';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "workflow_instances" i
    JOIN "workflow_tasks" t ON t."workflow_instance_id" = i."id" AND t."tenant_id" = i."tenant_id"
    WHERE i."runtime_status" IN ('COMPLETED', 'REJECTED', 'CANCELLED', 'FAILED')
      AND t."status" = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'Parallel-block preflight failed: terminal runtime contains active task';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "workflow_instance_steps" s
    WHERE NOT EXISTS (
      SELECT 1 FROM "workflow_tasks" t
      WHERE t."workflow_instance_step_id" = s."id" AND t."tenant_id" = s."tenant_id"
    )
  ) THEN
    RAISE EXCEPTION 'Parallel-block preflight failed: runtime step has no snapshotted task';
  END IF;

  IF EXISTS (
    SELECT "sign_request_id"
    FROM "usb_token_signing_sessions"
    WHERE "status" IN ('issued', 'activated', 'uploading', 'received', 'validating')
    GROUP BY "sign_request_id"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Parallel-block preflight failed: sign request has multiple active USB artifact sessions';
  END IF;
END $$;

-- One PDF can contain many USB signatures, but only one session may append to
-- the current artifact revision at a time.
DROP INDEX "usb_token_signing_sessions_one_active_signer";
CREATE UNIQUE INDEX "usb_token_signing_sessions_one_active_request"
  ON "usb_token_signing_sessions"("sign_request_id")
  WHERE "status" IN ('issued', 'activated', 'uploading', 'received', 'validating');

CREATE UNIQUE INDEX "workflows_id_tenant_key" ON "workflows"("id", "tenant_id");

CREATE TABLE "workflow_blocks" (
  "id" SERIAL NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "workflow_id" INTEGER NOT NULL,
  "block_order" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "completion_mode" "WorkflowCompletionMode" NOT NULL DEFAULT 'ALL',
  "minimum_required" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "workflow_blocks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workflow_blocks_policy_check" CHECK (
    ("completion_mode" IN ('ALL', 'ANY') AND "minimum_required" IS NULL) OR
    ("completion_mode" = 'MINIMUM_N' AND "minimum_required" >= 1)
  )
);

CREATE UNIQUE INDEX "workflow_blocks_workflow_id_block_order_key" ON "workflow_blocks"("workflow_id", "block_order");
CREATE UNIQUE INDEX "workflow_blocks_id_tenant_key" ON "workflow_blocks"("id", "tenant_id");
CREATE INDEX "workflow_blocks_tenant_id_workflow_id_block_order_idx" ON "workflow_blocks"("tenant_id", "workflow_id", "block_order");

ALTER TABLE "workflow_blocks" ADD CONSTRAINT "workflow_blocks_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workflow_blocks" ADD CONSTRAINT "workflow_blocks_workflow_id_tenant_id_fkey"
  FOREIGN KEY ("workflow_id", "tenant_id") REFERENCES "workflows"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "workflow_steps"
  ADD COLUMN "tenant_id" INTEGER,
  ADD COLUMN "workflow_block_id" INTEGER,
  ADD COLUMN "order_in_block" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "completion_mode" "WorkflowCompletionMode" NOT NULL DEFAULT 'ALL',
  ADD COLUMN "minimum_required" INTEGER;

UPDATE "workflow_steps" s
SET "tenant_id" = w."tenant_id"
FROM "workflows" w
WHERE w."id" = s."workflow_id";

INSERT INTO "workflow_blocks" (
  "tenant_id", "workflow_id", "block_order", "name", "completion_mode", "minimum_required", "created_at", "updated_at"
)
SELECT w."tenant_id", s."workflow_id", s."step_order", s."step_name", 'ALL', NULL, s."created_at", CURRENT_TIMESTAMP
FROM "workflow_steps" s
JOIN "workflows" w ON w."id" = s."workflow_id"
ORDER BY s."workflow_id", s."step_order";

UPDATE "workflow_steps" s
SET "workflow_block_id" = b."id"
FROM "workflow_blocks" b
WHERE b."workflow_id" = s."workflow_id" AND b."block_order" = s."step_order";

ALTER TABLE "workflow_steps" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "workflow_steps" ALTER COLUMN "workflow_block_id" SET NOT NULL;
ALTER TABLE "workflow_steps" ADD CONSTRAINT "workflow_steps_policy_check" CHECK (
  ("completion_mode" IN ('ALL', 'ANY') AND "minimum_required" IS NULL) OR
  ("completion_mode" = 'MINIMUM_N' AND "minimum_required" >= 1)
);

CREATE UNIQUE INDEX "workflow_steps_workflow_block_id_order_in_block_key" ON "workflow_steps"("workflow_block_id", "order_in_block");
CREATE UNIQUE INDEX "workflow_steps_id_tenant_key" ON "workflow_steps"("id", "tenant_id");
CREATE INDEX "workflow_steps_tenant_id_workflow_id_idx" ON "workflow_steps"("tenant_id", "workflow_id");

ALTER TABLE "workflow_step_assignments" DROP CONSTRAINT "workflow_step_assignments_workflow_step_id_fkey";
ALTER TABLE "workflow_steps" DROP CONSTRAINT "workflow_steps_workflow_id_fkey";
ALTER TABLE "workflow_steps" ADD CONSTRAINT "workflow_steps_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workflow_steps" ADD CONSTRAINT "workflow_steps_workflow_id_tenant_id_fkey"
  FOREIGN KEY ("workflow_id", "tenant_id") REFERENCES "workflows"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workflow_steps" ADD CONSTRAINT "workflow_steps_workflow_block_id_tenant_id_fkey"
  FOREIGN KEY ("workflow_block_id", "tenant_id") REFERENCES "workflow_blocks"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workflow_step_assignments" ADD CONSTRAINT "workflow_step_assignments_workflow_step_id_tenant_id_fkey"
  FOREIGN KEY ("workflow_step_id", "tenant_id") REFERENCES "workflow_steps"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "workflow_instance_blocks" (
  "id" SERIAL NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "workflow_instance_id" INTEGER NOT NULL,
  "source_workflow_block_id" INTEGER,
  "block_order" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "completion_mode" "WorkflowCompletionMode" NOT NULL,
  "minimum_required" INTEGER,
  "eligible_count" INTEGER NOT NULL,
  "status" "WorkflowBlockStatus" NOT NULL DEFAULT 'PENDING',
  "activated_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "workflow_instance_blocks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workflow_instance_blocks_policy_check" CHECK (
    "eligible_count" >= 1 AND (
      ("completion_mode" IN ('ALL', 'ANY') AND "minimum_required" IS NULL) OR
      ("completion_mode" = 'MINIMUM_N' AND "minimum_required" BETWEEN 1 AND "eligible_count")
    )
  )
);

CREATE UNIQUE INDEX "workflow_instance_blocks_workflow_instance_id_block_order_key" ON "workflow_instance_blocks"("workflow_instance_id", "block_order");
CREATE UNIQUE INDEX "workflow_instance_blocks_id_tenant_key" ON "workflow_instance_blocks"("id", "tenant_id");
CREATE INDEX "workflow_instance_blocks_tenant_id_workflow_instance_id_blo_idx" ON "workflow_instance_blocks"("tenant_id", "workflow_instance_id", "block_order");
CREATE INDEX "workflow_instance_blocks_tenant_id_status_idx" ON "workflow_instance_blocks"("tenant_id", "status");

ALTER TABLE "workflow_instance_blocks" ADD CONSTRAINT "workflow_instance_blocks_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workflow_instance_blocks" ADD CONSTRAINT "workflow_instance_blocks_workflow_instance_id_tenant_id_fkey"
  FOREIGN KEY ("workflow_instance_id", "tenant_id") REFERENCES "workflow_instances"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workflow_instance_blocks" ADD CONSTRAINT "workflow_instance_blocks_source_workflow_block_id_fkey"
  FOREIGN KEY ("source_workflow_block_id") REFERENCES "workflow_blocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "workflow_instance_steps"
  ADD COLUMN "workflow_instance_block_id" INTEGER,
  ADD COLUMN "order_in_block" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "completion_mode" "WorkflowCompletionMode" NOT NULL DEFAULT 'ALL',
  ADD COLUMN "minimum_required" INTEGER,
  ADD COLUMN "eligible_count" INTEGER,
  ADD COLUMN "counts_toward_policy" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "skipped_at" TIMESTAMP(3),
  ADD COLUMN "skip_reason" TEXT;

ALTER TABLE "workflow_tasks"
  ADD COLUMN "counts_toward_policy" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "skipped_at" TIMESTAMP(3),
  ADD COLUMN "skip_reason" TEXT;

INSERT INTO "workflow_instance_blocks" (
  "tenant_id", "workflow_instance_id", "source_workflow_block_id", "block_order", "name",
  "completion_mode", "minimum_required", "eligible_count", "status", "activated_at", "completed_at", "created_at", "updated_at"
)
SELECT
  s."tenant_id",
  s."workflow_instance_id",
  ws."workflow_block_id",
  s."step_order",
  s."name",
  'ALL',
  NULL,
  1,
  s."status"::text::"WorkflowBlockStatus",
  s."activated_at",
  s."completed_at",
  s."created_at",
  s."updated_at"
FROM "workflow_instance_steps" s
LEFT JOIN "workflow_steps" ws ON ws."id" = s."source_workflow_step_id"
ORDER BY s."workflow_instance_id", s."step_order";

UPDATE "workflow_instance_steps" s
SET
  "workflow_instance_block_id" = b."id",
  "eligible_count" = (
    SELECT COUNT(*)::integer
    FROM "workflow_tasks" t
    WHERE t."workflow_instance_step_id" = s."id" AND t."tenant_id" = s."tenant_id"
  )
FROM "workflow_instance_blocks" b
WHERE b."workflow_instance_id" = s."workflow_instance_id"
  AND b."block_order" = s."step_order";

ALTER TABLE "workflow_instance_steps" ALTER COLUMN "workflow_instance_block_id" SET NOT NULL;
ALTER TABLE "workflow_instance_steps" ALTER COLUMN "eligible_count" SET NOT NULL;
ALTER TABLE "workflow_instance_steps" ADD CONSTRAINT "workflow_instance_steps_policy_check" CHECK (
  "eligible_count" >= 1 AND (
    ("completion_mode" IN ('ALL', 'ANY') AND "minimum_required" IS NULL) OR
    ("completion_mode" = 'MINIMUM_N' AND "minimum_required" BETWEEN 1 AND "eligible_count")
  )
);
ALTER TABLE "workflow_instance_steps" ADD CONSTRAINT "workflow_instance_steps_skip_metadata_check" CHECK (
  ("status" = 'SKIPPED' AND "skipped_at" IS NOT NULL AND "skip_reason" IS NOT NULL) OR
  ("status" <> 'SKIPPED' AND "skipped_at" IS NULL AND "skip_reason" IS NULL)
);
ALTER TABLE "workflow_tasks" ADD CONSTRAINT "workflow_tasks_skip_metadata_check" CHECK (
  ("status" = 'SKIPPED' AND "skipped_at" IS NOT NULL AND "skip_reason" IS NOT NULL) OR
  ("status" <> 'SKIPPED' AND "skipped_at" IS NULL AND "skip_reason" IS NULL)
);

CREATE UNIQUE INDEX "workflow_instance_steps_workflow_instance_block_id_order_in_key" ON "workflow_instance_steps"("workflow_instance_block_id", "order_in_block");
ALTER TABLE "workflow_instance_steps" ADD CONSTRAINT "workflow_instance_steps_workflow_instance_block_id_tenant__fkey"
  FOREIGN KEY ("workflow_instance_block_id", "tenant_id") REFERENCES "workflow_instance_blocks"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Postflight: every old step must have exactly one behavior-preserving block.
DO $$
BEGIN
  IF (SELECT COUNT(*) FROM "workflow_steps") <> (SELECT COUNT(*) FROM "workflow_blocks") THEN
    RAISE EXCEPTION 'Parallel-block postflight failed: template block count mismatch';
  END IF;
  IF (SELECT COUNT(*) FROM "workflow_instance_steps") <> (SELECT COUNT(*) FROM "workflow_instance_blocks") THEN
    RAISE EXCEPTION 'Parallel-block postflight failed: runtime block count mismatch';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "workflow_steps"
    WHERE "tenant_id" IS NULL OR "workflow_block_id" IS NULL OR "completion_mode" <> 'ALL'
  ) OR EXISTS (
    SELECT 1 FROM "workflow_instance_steps"
    WHERE "workflow_instance_block_id" IS NULL OR "completion_mode" <> 'ALL' OR "eligible_count" < 1
  ) THEN
    RAISE EXCEPTION 'Parallel-block postflight failed: incomplete ALL-policy backfill';
  END IF;
END $$;
