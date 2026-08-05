import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/config/prisma";
import { approvalsService } from "../src/modules/approvals/approvals.service";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";

test("Workflow Runtime V2 approval PostgreSQL integration", { skip: !enabled }, async (suite) => {
  await prisma.$queryRaw`SELECT 1`;

  const prefix = `approval-v2-${process.pid}-${Date.now()}`;
  const tenant = await prisma.tenants.create({
    data: { name: prefix, domain: `${prefix}.test`, status: "active" },
  });
  const owner = await prisma.users.create({
    data: {
      tenant_id: tenant.id,
      email: `${prefix}-owner@example.test`,
      password_hash: "integration-test-only",
      full_name: "Runtime Owner",
      status: "active",
    },
  });
  const firstApprover = await prisma.users.create({
    data: {
      tenant_id: tenant.id,
      email: `${prefix}-first@example.test`,
      password_hash: "integration-test-only",
      full_name: "First Approver",
      status: "active",
    },
  });
  const secondApprover = await prisma.users.create({
    data: {
      tenant_id: tenant.id,
      email: `${prefix}-second@example.test`,
      password_hash: "integration-test-only",
      full_name: "Second Approver",
      status: "active",
    },
  });

  try {
    await suite.test("database rejects the removed parallel approval mode", async () => {
      await assert.rejects(
        () => prisma.workflows.create({
          data: {
            tenant_id: tenant.id,
            name: `${prefix}-parallel`,
            approval_mode: "parallel",
            is_active: true,
            created_by: owner.id,
          },
        }),
        (error: unknown) => String(error).includes("workflows_approval_mode_check"),
      );
    });

    await suite.test("database rejects removed non-ALL completion semantics", async () => {
      const workflow = await prisma.workflows.create({
        data: {
          tenant_id: tenant.id,
          name: `${prefix}-completion-mode`,
          approval_mode: "sequential",
          is_active: true,
          created_by: owner.id,
        },
      });
      try {
        await assert.rejects(
          () => prisma.workflow_steps.create({
            data: {
              workflow_id: workflow.id,
              step_order: 1,
              step_name: "Invalid completion",
              approver_type: "user",
              step_type: "APPROVAL",
              completion_mode: "any_one",
              due_in_days: 3,
            },
          }),
          (error: unknown) => String(error).includes("workflow_steps_completion_mode_check"),
        );
      } finally {
        await prisma.workflows.delete({ where: { id: workflow.id } });
      }
    });

    await suite.test("sequential approval tasks activate and complete in order", async () => {
      const workflow = await prisma.workflows.create({
        data: {
          tenant_id: tenant.id,
          name: `${prefix}-sequential`,
          approval_mode: "sequential",
          is_active: true,
          created_by: owner.id,
        },
      });
      const firstStep = await prisma.workflow_steps.create({
        data: {
          workflow_id: workflow.id,
          step_order: 1,
          step_name: "First approval",
          approver_type: "user",
          step_type: "APPROVAL",
          completion_mode: "all",
          due_in_days: 3,
        },
      });
      const secondStep = await prisma.workflow_steps.create({
        data: {
          workflow_id: workflow.id,
          step_order: 2,
          step_name: "Second approval",
          approver_type: "user",
          step_type: "APPROVAL",
          completion_mode: "all",
          due_in_days: 3,
        },
      });
      await prisma.workflow_step_assignments.createMany({
        data: [
          { tenant_id: tenant.id, workflow_step_id: firstStep.id, assignment_type: "USER", user_id: firstApprover.id },
          { tenant_id: tenant.id, workflow_step_id: secondStep.id, assignment_type: "USER", user_id: secondApprover.id },
        ],
      });
      const document = await prisma.documents.create({
        data: {
          tenant_id: tenant.id,
          owner_id: owner.id,
          file_path: `${prefix}.pdf`,
          original_file_name: `${prefix}.pdf`,
          title: prefix,
          status: "draft",
        },
      });

      const submitted = await approvalsService.submitForApproval(
        document.id,
        workflow.id,
        tenant.id,
        owner.id,
      );
      const instanceId = submitted.instance.id;
      const approvals = await prisma.document_approvals.findMany({
        where: { workflow_instance_id: instanceId },
        orderBy: { id: "asc" },
      });
      assert.equal(approvals.length, 2);
      assert.ok(approvals.every((approval) => approval.workflow_task_id != null));

      await assert.rejects(
        () => approvalsService.approve(approvals[1].id, secondApprover.id, tenant.id),
        (error: unknown) => (error as { code?: string }).code === "APPROVAL_ALREADY_ACTED",
      );
      await approvalsService.approve(approvals[0].id, firstApprover.id, tenant.id);
      const activeSecondTask = await prisma.workflow_tasks.findFirstOrThrow({
        where: {
          workflow_instance_id: instanceId,
          participant: { user_id: secondApprover.id },
        },
      });
      assert.equal(activeSecondTask.status, "ACTIVE");
      await approvalsService.approve(approvals[1].id, secondApprover.id, tenant.id);
      const completed = await prisma.workflow_instances.findUniqueOrThrow({ where: { id: instanceId } });
      assert.equal(completed.runtime_status, "COMPLETED");

      await prisma.outbox_events.deleteMany({ where: { tenant_id: tenant.id } });
      await prisma.notifications.deleteMany({ where: { tenant_id: tenant.id } });
      await prisma.document_approvals.deleteMany({ where: { document_id: document.id } });
      await prisma.workflow_tasks.deleteMany({ where: { workflow_instance_id: instanceId } });
      await prisma.workflow_instance_participants.deleteMany({ where: { workflow_instance_id: instanceId } });
      await prisma.workflow_instance_steps.deleteMany({ where: { workflow_instance_id: instanceId } });
      await prisma.workflow_instances.delete({ where: { id: instanceId } });
      await prisma.documents.delete({ where: { id: document.id } });
      await prisma.workflows.delete({ where: { id: workflow.id } });
    });
  } finally {
    await prisma.notifications.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.outbox_events.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_tasks.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_instance_participants.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_instance_steps.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_instances.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_step_assignments.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_steps.deleteMany({ where: { workflow: { tenant_id: tenant.id } } });
    await prisma.workflows.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.documents.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.users.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.tenants.delete({ where: { id: tenant.id } });
  }
});
