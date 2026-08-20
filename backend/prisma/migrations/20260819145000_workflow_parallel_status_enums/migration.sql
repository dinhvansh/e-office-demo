-- Enum changes must commit before later migrations use the new values in
-- constraints or data statements on PostgreSQL.
CREATE TYPE "WorkflowCompletionMode" AS ENUM ('ALL', 'ANY', 'MINIMUM_N');
CREATE TYPE "WorkflowBlockStatus" AS ENUM ('PENDING', 'ACTIVE', 'COMPLETED', 'REJECTED', 'CANCELLED', 'FAILED');

ALTER TYPE "WorkflowInstanceStepStatus" ADD VALUE IF NOT EXISTS 'SKIPPED';
ALTER TYPE "WorkflowTaskStatus" ADD VALUE IF NOT EXISTS 'SKIPPED';
