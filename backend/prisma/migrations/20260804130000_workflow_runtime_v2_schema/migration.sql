-- CreateEnum
CREATE TYPE "WorkflowStepType" AS ENUM ('APPROVAL', 'INTERNAL_ELECTRONIC_SIGN', 'USB_TOKEN_SIGN', 'EXTERNAL_SIGN');

-- CreateEnum
CREATE TYPE "WorkflowAssignmentType" AS ENUM ('USER', 'MANAGER', 'DEPARTMENT', 'POSITION', 'EXTERNAL_PLACEHOLDER');

-- CreateEnum
CREATE TYPE "WorkflowParticipantType" AS ENUM ('INTERNAL_USER', 'EXTERNAL_SIGNER');

-- CreateEnum
CREATE TYPE "WorkflowInstanceStatus" AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'REJECTED', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "WorkflowInstanceStepStatus" AS ENUM ('PENDING', 'ACTIVE', 'COMPLETED', 'REJECTED', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "WorkflowTaskStatus" AS ENUM ('PENDING', 'ACTIVE', 'COMPLETED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'FAILED');

-- AlterTable
ALTER TABLE "workflow_instances" ADD COLUMN     "cancelled_at" TIMESTAMP(3),
ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "created_by" INTEGER,
ADD COLUMN     "runtime_status" "WorkflowInstanceStatus",
ADD COLUMN     "template_version" INTEGER,
ADD COLUMN     "tenant_id" INTEGER,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "workflow_template_id" INTEGER;

-- AlterTable
ALTER TABLE "workflow_steps" ADD COLUMN     "description" TEXT,
ADD COLUMN     "step_type" "WorkflowStepType";

-- CreateTable
CREATE TABLE "workflow_step_assignments" (
    "id" SERIAL NOT NULL,
    "tenant_id" INTEGER NOT NULL,
    "workflow_step_id" INTEGER NOT NULL,
    "assignment_type" "WorkflowAssignmentType" NOT NULL,
    "user_id" INTEGER,
    "department_id" INTEGER,
    "position_id" INTEGER,
    "role_label" TEXT,
    "quantity" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workflow_step_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_instance_steps" (
    "id" SERIAL NOT NULL,
    "tenant_id" INTEGER NOT NULL,
    "workflow_instance_id" INTEGER NOT NULL,
    "source_workflow_step_id" INTEGER,
    "step_type" "WorkflowStepType" NOT NULL,
    "step_order" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "WorkflowInstanceStepStatus" NOT NULL DEFAULT 'PENDING',
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "due_in_days" INTEGER,
    "activated_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workflow_instance_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_instance_participants" (
    "id" SERIAL NOT NULL,
    "tenant_id" INTEGER NOT NULL,
    "workflow_instance_id" INTEGER NOT NULL,
    "workflow_instance_step_id" INTEGER NOT NULL,
    "participant_type" "WorkflowParticipantType" NOT NULL,
    "user_id" INTEGER,
    "external_name" TEXT,
    "external_email" TEXT,
    "external_organization" TEXT,
    "role_label" TEXT,
    "source_assignment_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_instance_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_tasks" (
    "id" SERIAL NOT NULL,
    "tenant_id" INTEGER NOT NULL,
    "workflow_instance_id" INTEGER NOT NULL,
    "workflow_instance_step_id" INTEGER NOT NULL,
    "workflow_instance_participant_id" INTEGER NOT NULL,
    "status" "WorkflowTaskStatus" NOT NULL DEFAULT 'PENDING',
    "activated_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "rejected_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "due_at" TIMESTAMP(3),
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "completion_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workflow_tasks_pkey" PRIMARY KEY ("id")
);

-- Assignment shape is enforced at the database boundary. Template assignments
-- never contain an external signer's identity; that data belongs to snapshots.
ALTER TABLE "workflow_step_assignments" ADD CONSTRAINT "workflow_step_assignments_shape_check" CHECK (
  ("assignment_type" = 'USER' AND "user_id" IS NOT NULL AND "department_id" IS NULL AND "position_id" IS NULL) OR
  ("assignment_type" = 'MANAGER' AND "user_id" IS NULL AND "department_id" IS NULL AND "position_id" IS NULL) OR
  ("assignment_type" = 'DEPARTMENT' AND "user_id" IS NULL AND "department_id" IS NOT NULL AND "position_id" IS NULL) OR
  ("assignment_type" = 'POSITION' AND "user_id" IS NULL AND "department_id" IS NULL AND "position_id" IS NOT NULL) OR
  ("assignment_type" = 'EXTERNAL_PLACEHOLDER' AND "user_id" IS NULL AND "department_id" IS NULL AND "position_id" IS NULL)
);

-- Runtime participant identity is exactly one of an internal user or an
-- immutable external identity snapshot.
ALTER TABLE "workflow_instance_participants" ADD CONSTRAINT "workflow_instance_participants_identity_check" CHECK (
  ("participant_type" = 'INTERNAL_USER' AND "user_id" IS NOT NULL AND "external_name" IS NULL AND "external_email" IS NULL AND "external_organization" IS NULL) OR
  ("participant_type" = 'EXTERNAL_SIGNER' AND "user_id" IS NULL AND "external_name" IS NOT NULL AND "external_email" IS NOT NULL)
);

-- CreateIndex
CREATE INDEX "workflow_step_assignments_tenant_id_workflow_step_id_idx" ON "workflow_step_assignments"("tenant_id", "workflow_step_id");

-- CreateIndex
CREATE INDEX "workflow_step_assignments_tenant_id_assignment_type_idx" ON "workflow_step_assignments"("tenant_id", "assignment_type");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_step_assignments_id_tenant_key" ON "workflow_step_assignments"("id", "tenant_id");

-- CreateIndex
CREATE INDEX "workflow_instance_steps_tenant_id_workflow_instance_id_step_idx" ON "workflow_instance_steps"("tenant_id", "workflow_instance_id", "step_order");

-- CreateIndex
CREATE INDEX "workflow_instance_steps_tenant_id_status_idx" ON "workflow_instance_steps"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_instance_steps_workflow_instance_id_step_order_key" ON "workflow_instance_steps"("workflow_instance_id", "step_order");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_instance_steps_id_tenant_key" ON "workflow_instance_steps"("id", "tenant_id");

-- CreateIndex
CREATE INDEX "workflow_instance_participants_tenant_instance_idx" ON "workflow_instance_participants"("tenant_id", "workflow_instance_id");

-- CreateIndex
CREATE INDEX "workflow_instance_participants_tenant_step_idx" ON "workflow_instance_participants"("tenant_id", "workflow_instance_step_id");

-- CreateIndex
CREATE INDEX "workflow_instance_participants_tenant_user_idx" ON "workflow_instance_participants"("tenant_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_instance_participants_workflow_instance_step_id_us_key" ON "workflow_instance_participants"("workflow_instance_step_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_instance_participants_id_tenant_key" ON "workflow_instance_participants"("id", "tenant_id");

-- CreateIndex
CREATE INDEX "workflow_tasks_tenant_id_workflow_instance_id_status_idx" ON "workflow_tasks"("tenant_id", "workflow_instance_id", "status");

-- CreateIndex
CREATE INDEX "workflow_tasks_tenant_id_workflow_instance_participant_id_s_idx" ON "workflow_tasks"("tenant_id", "workflow_instance_participant_id", "status");

-- CreateIndex
CREATE INDEX "workflow_tasks_tenant_id_status_due_at_idx" ON "workflow_tasks"("tenant_id", "status", "due_at");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_tasks_workflow_instance_step_id_workflow_instance__key" ON "workflow_tasks"("workflow_instance_step_id", "workflow_instance_participant_id");

-- CreateIndex
CREATE UNIQUE INDEX "departments_id_tenant_key" ON "departments"("id", "tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "documents_id_tenant_key" ON "documents"("id", "tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "positions_id_tenant_key" ON "positions"("id", "tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_id_tenant_key" ON "users"("id", "tenant_id");

-- CreateIndex
CREATE INDEX "workflow_instances_tenant_id_document_id_idx" ON "workflow_instances"("tenant_id", "document_id");

-- CreateIndex
CREATE INDEX "workflow_instances_tenant_id_runtime_status_idx" ON "workflow_instances"("tenant_id", "runtime_status");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_instances_id_tenant_key" ON "workflow_instances"("id", "tenant_id");

-- AddForeignKey
ALTER TABLE "workflow_instances" ADD CONSTRAINT "workflow_instances_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_instances" ADD CONSTRAINT "workflow_instances_workflow_template_id_fkey" FOREIGN KEY ("workflow_template_id") REFERENCES "workflows"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_instances" ADD CONSTRAINT "workflow_instances_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_step_assignments" ADD CONSTRAINT "workflow_step_assignments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_step_assignments" ADD CONSTRAINT "workflow_step_assignments_workflow_step_id_fkey" FOREIGN KEY ("workflow_step_id") REFERENCES "workflow_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_step_assignments" ADD CONSTRAINT "workflow_step_assignments_user_id_tenant_id_fkey" FOREIGN KEY ("user_id", "tenant_id") REFERENCES "users"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_step_assignments" ADD CONSTRAINT "workflow_step_assignments_department_id_tenant_id_fkey" FOREIGN KEY ("department_id", "tenant_id") REFERENCES "departments"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_step_assignments" ADD CONSTRAINT "workflow_step_assignments_position_id_tenant_id_fkey" FOREIGN KEY ("position_id", "tenant_id") REFERENCES "positions"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_instance_steps" ADD CONSTRAINT "workflow_instance_steps_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_instance_steps" ADD CONSTRAINT "workflow_instance_steps_workflow_instance_id_tenant_id_fkey" FOREIGN KEY ("workflow_instance_id", "tenant_id") REFERENCES "workflow_instances"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_instance_steps" ADD CONSTRAINT "workflow_instance_steps_source_workflow_step_id_fkey" FOREIGN KEY ("source_workflow_step_id") REFERENCES "workflow_steps"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_instance_participants" ADD CONSTRAINT "workflow_instance_participants_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_instance_participants" ADD CONSTRAINT "workflow_instance_participants_workflow_instance_id_tenant_fkey" FOREIGN KEY ("workflow_instance_id", "tenant_id") REFERENCES "workflow_instances"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_instance_participants" ADD CONSTRAINT "workflow_instance_participants_workflow_instance_step_id_t_fkey" FOREIGN KEY ("workflow_instance_step_id", "tenant_id") REFERENCES "workflow_instance_steps"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_instance_participants" ADD CONSTRAINT "workflow_instance_participants_user_id_tenant_id_fkey" FOREIGN KEY ("user_id", "tenant_id") REFERENCES "users"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_instance_participants" ADD CONSTRAINT "workflow_instance_participants_source_assignment_id_tenant_fkey" FOREIGN KEY ("source_assignment_id", "tenant_id") REFERENCES "workflow_step_assignments"("id", "tenant_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_tasks" ADD CONSTRAINT "workflow_tasks_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_tasks" ADD CONSTRAINT "workflow_tasks_workflow_instance_id_tenant_id_fkey" FOREIGN KEY ("workflow_instance_id", "tenant_id") REFERENCES "workflow_instances"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_tasks" ADD CONSTRAINT "workflow_tasks_workflow_instance_step_id_tenant_id_fkey" FOREIGN KEY ("workflow_instance_step_id", "tenant_id") REFERENCES "workflow_instance_steps"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_tasks" ADD CONSTRAINT "workflow_tasks_workflow_instance_participant_id_tenant_id_fkey" FOREIGN KEY ("workflow_instance_participant_id", "tenant_id") REFERENCES "workflow_instance_participants"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;
