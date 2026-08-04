import { WorkflowInstanceStepStatus, WorkflowInstanceStatus, WorkflowParticipantType, WorkflowStepType, WorkflowTaskStatus } from "@prisma/client";
import { prisma, type DbClient } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { requireWorkflowStepType } from "./workflowStepType";

type ExternalParticipantInput = {
  name: string;
  email: string;
  organization?: string;
};

type SubmitInput = {
  tenantId: number;
  documentId: number;
  workflowId: number;
  userId: number;
  externalParticipants?: Record<number, ExternalParticipantInput>;
};

type RuntimeDb = DbClient;

/**
 * V2 runtime authority. It deliberately supports only sequential, ALL steps
 * during the cutover; specialist signing handlers report completion here.
 */
class WorkflowRuntimeService {
  async submit(input: SubmitInput) {
    return prisma.$transaction((tx) => this.submitInTransaction(tx, input));
  }

  private async submitInTransaction(tx: RuntimeDb, input: SubmitInput) {
    const document = await tx.documents.findFirst({
      where: { id: input.documentId, tenant_id: input.tenantId },
      select: { id: true, status: true, sign_request_id: true },
    });
    if (!document) throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");

    const workflow = await tx.workflows.findFirst({
      where: { id: input.workflowId, tenant_id: input.tenantId, is_active: true },
      include: { steps: { orderBy: { step_order: "asc" } } },
    });
    if (!workflow) throw ApiError.notFound("Workflow not found", "WORKFLOW_NOT_FOUND");
    if (workflow.approval_mode !== "sequential") {
      throw ApiError.badRequest("V2 runtime currently supports sequential workflows only", "WORKFLOW_MODE_UNSUPPORTED");
    }
    if (workflow.steps.length === 0) throw ApiError.badRequest("Workflow has no steps", "WORKFLOW_NO_STEPS");

    const active = await tx.workflow_instances.findFirst({
      where: { tenant_id: input.tenantId, document_id: input.documentId, runtime_status: WorkflowInstanceStatus.ACTIVE },
      select: { id: true },
    });
    if (active) throw ApiError.conflict("Document already has an active workflow", "WORKFLOW_ALREADY_EXISTS");

    const stepPlans = workflow.steps.map((step) => {
      const type = requireWorkflowStepType(step);
      const userId = step.assignee_user_id ?? (step.approver_type === "user" ? step.approver_id : null);
      return { step, type, userId };
    });
    const userIds = [...new Set(stepPlans.flatMap((plan) => plan.userId ? [plan.userId] : []))];
    const users = userIds.length ? await tx.users.findMany({ where: { tenant_id: input.tenantId, id: { in: userIds }, status: "active" }, select: { id: true } }) : [];
    if (users.length !== userIds.length) throw ApiError.badRequest("Workflow participant is missing or inactive", "WORKFLOW_PARTICIPANT_INVALID");
    for (const plan of stepPlans) {
      if (plan.type !== WorkflowStepType.EXTERNAL_SIGN && !plan.userId) {
        throw ApiError.badRequest("Workflow step has no internal participant", "WORKFLOW_PARTICIPANT_INVALID");
      }
      if (plan.type === WorkflowStepType.EXTERNAL_SIGN && !input.externalParticipants?.[plan.step.id]) {
        throw ApiError.badRequest("External workflow participant is required", "EXTERNAL_PARTICIPANT_REQUIRED");
      }
      if (plan.type !== WorkflowStepType.APPROVAL && !document.sign_request_id) {
        throw ApiError.badRequest("Signing workflow requires a sign request", "SIGN_REQUEST_REQUIRED");
      }
    }

    const previous = await tx.workflow_instances.findFirst({ where: { document_id: input.documentId }, orderBy: { run_number: "desc" }, select: { run_number: true } });
    const runNumber = (previous?.run_number ?? 0) + 1;
    const instance = await tx.workflow_instances.create({
      data: {
        tenant_id: input.tenantId,
        document_id: input.documentId,
        workflow_id: input.workflowId,
        workflow_template_id: workflow.is_template ? workflow.id : workflow.based_on_template,
        template_version: 1,
        created_by: input.userId,
        run_number: runNumber,
        status: "in_progress",
        runtime_status: WorkflowInstanceStatus.ACTIVE,
      },
    });

    for (let index = 0; index < stepPlans.length; index += 1) {
      const plan = stepPlans[index];
      const activeStep = index === 0;
      const instanceStep = await tx.workflow_instance_steps.create({
        data: {
          tenant_id: input.tenantId,
          workflow_instance_id: instance.id,
          source_workflow_step_id: plan.step.id,
          step_type: plan.type,
          step_order: plan.step.step_order,
          name: plan.step.step_name,
          description: plan.step.description,
          status: activeStep ? WorkflowInstanceStepStatus.ACTIVE : WorkflowInstanceStepStatus.PENDING,
          is_required: plan.step.is_required,
          due_in_days: plan.step.due_in_days,
          activated_at: activeStep ? new Date() : null,
        },
      });
      const external = input.externalParticipants?.[plan.step.id];
      const participant = await tx.workflow_instance_participants.create({
        data: {
          tenant_id: input.tenantId,
          workflow_instance_id: instance.id,
          workflow_instance_step_id: instanceStep.id,
          participant_type: plan.type === WorkflowStepType.EXTERNAL_SIGN ? WorkflowParticipantType.EXTERNAL_SIGNER : WorkflowParticipantType.INTERNAL_USER,
          user_id: plan.userId,
          external_name: external?.name,
          external_email: external?.email,
          external_organization: external?.organization,
          role_label: plan.step.step_name,
        },
      });
      const task = await tx.workflow_tasks.create({
        data: {
          tenant_id: input.tenantId,
          workflow_instance_id: instance.id,
          workflow_instance_step_id: instanceStep.id,
          workflow_instance_participant_id: participant.id,
          status: activeStep ? WorkflowTaskStatus.ACTIVE : WorkflowTaskStatus.PENDING,
          activated_at: activeStep ? new Date() : null,
          due_at: plan.step.due_in_days ? new Date(Date.now() + plan.step.due_in_days * 86400000) : null,
          sign_request_id: plan.type === WorkflowStepType.APPROVAL ? null : document.sign_request_id,
        },
      });
      if (plan.type === WorkflowStepType.APPROVAL && plan.userId) {
        await tx.document_approvals.create({
          data: {
            document_id: input.documentId,
            workflow_id: workflow.id,
            workflow_step_id: plan.step.id,
            workflow_instance_id: instance.id,
            workflow_task_id: task.id,
            approver_user_id: plan.userId,
            action: activeStep ? "pending" : "waiting",
            due_date: task.due_at,
          },
        });
      }
    }
    await tx.documents.update({ where: { id: input.documentId }, data: { status: stepPlans[0].type === WorkflowStepType.APPROVAL ? "pending_approval" : "in_progress" } });
    await tx.outbox_events.create({
      data: {
        tenant_id: input.tenantId,
        aggregate_type: "workflow_instance",
        aggregate_id: String(instance.id),
        event_type: "workflow.started",
        payload: { workflowInstanceId: instance.id, documentId: input.documentId },
        deduplication_key: `workflow-started:${instance.id}`,
      },
    });
    return instance;
  }

  async completeTask(taskId: number, tenantId: number, completionKey: string) {
    return prisma.$transaction((tx) => this.completeTaskInTransaction(tx, taskId, tenantId, completionKey));
  }

  async completeApproval(input: { approvalId: number; tenantId: number; userId: number; comment?: string; signatureData?: string; signatureType?: string }) {
    return prisma.$transaction(async (tx) => {
      const approval = await tx.document_approvals.findFirst({ where: { id: input.approvalId, approver_user_id: input.userId, document: { tenant_id: input.tenantId } } });
      if (!approval) throw ApiError.notFound("Approval not found", "APPROVAL_NOT_FOUND");
      if (!approval.workflow_task_id) throw ApiError.conflict("Approval is not bound to a V2 workflow task", "APPROVAL_TASK_NOT_BOUND");
      const changed = await tx.document_approvals.updateMany({ where: { id: input.approvalId, action: "pending" }, data: { action: "approved", comment: input.comment, signature_data: input.signatureData, signature_type: input.signatureType, acted_at: new Date() } });
      if (changed.count !== 1) throw ApiError.conflict("Approval was already processed", "CONCURRENT_MODIFICATION");
      return this.completeTaskInTransaction(tx, approval.workflow_task_id, input.tenantId, `approval:${approval.id}`);
    });
  }

  async completeTaskInTransaction(tx: RuntimeDb, taskId: number, tenantId: number, completionKey: string) {
      const task = await tx.workflow_tasks.findFirst({ where: { id: taskId, tenant_id: tenantId }, include: { workflow_instance_step: true, workflow_instance: true } });
      if (!task) throw ApiError.notFound("Workflow task not found", "WORKFLOW_TASK_NOT_FOUND");
      if (task.status === WorkflowTaskStatus.COMPLETED) return task;
      if (task.status !== WorkflowTaskStatus.ACTIVE) throw ApiError.conflict("Workflow task is not active", "WORKFLOW_TASK_NOT_ACTIVE");
      const updated = await tx.workflow_tasks.updateMany({ where: { id: taskId, tenant_id: tenantId, status: WorkflowTaskStatus.ACTIVE }, data: { status: WorkflowTaskStatus.COMPLETED, completed_at: new Date(), completion_key: completionKey } });
      if (updated.count !== 1) return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
      await tx.workflow_instance_steps.update({ where: { id: task.workflow_instance_step_id }, data: { status: WorkflowInstanceStepStatus.COMPLETED, completed_at: new Date() } });
      const next = await tx.workflow_instance_steps.findFirst({ where: { workflow_instance_id: task.workflow_instance_id, status: WorkflowInstanceStepStatus.PENDING }, orderBy: { step_order: "asc" }, include: { participants: true } });
      if (next) {
        await tx.workflow_instance_steps.update({ where: { id: next.id }, data: { status: WorkflowInstanceStepStatus.ACTIVE, activated_at: new Date() } });
        for (const participant of next.participants) await tx.workflow_tasks.updateMany({ where: { workflow_instance_step_id: next.id, workflow_instance_participant_id: participant.id, status: WorkflowTaskStatus.PENDING }, data: { status: WorkflowTaskStatus.ACTIVE, activated_at: new Date() } });
        await tx.document_approvals.updateMany({ where: { workflow_instance_id: task.workflow_instance_id, workflow_task: { workflow_instance_step_id: next.id }, action: "waiting" }, data: { action: "pending" } });
        await tx.documents.update({ where: { id: task.workflow_instance.document_id }, data: { status: next.step_type === WorkflowStepType.APPROVAL ? "pending_approval" : "in_progress" } });
      } else {
        await tx.workflow_instances.update({ where: { id: task.workflow_instance_id }, data: { runtime_status: WorkflowInstanceStatus.COMPLETED, status: "completed", completed_at: new Date() } });
      }
      await tx.outbox_events.create({ data: { tenant_id: tenantId, aggregate_type: "workflow_instance", aggregate_id: String(task.workflow_instance_id), event_type: "workflow.task.completed", payload: { taskId }, deduplication_key: `workflow-task-completed:${taskId}:${completionKey}` } });
      return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
  }

  async rejectTask(taskId: number, tenantId: number, reason: string) {
    return prisma.$transaction(async (tx) => {
      const task = await tx.workflow_tasks.findFirst({ where: { id: taskId, tenant_id: tenantId } });
      if (!task) throw ApiError.notFound("Workflow task not found", "WORKFLOW_TASK_NOT_FOUND");
      if (task.status === WorkflowTaskStatus.REJECTED) return task;
      if (task.status !== WorkflowTaskStatus.ACTIVE) throw ApiError.conflict("Workflow task is not active", "WORKFLOW_TASK_NOT_ACTIVE");
      const changed = await tx.workflow_tasks.updateMany({ where: { id: taskId, tenant_id: tenantId, status: WorkflowTaskStatus.ACTIVE }, data: { status: WorkflowTaskStatus.REJECTED, rejected_at: new Date(), completion_key: reason } });
      if (changed.count !== 1) return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
      await tx.workflow_instance_steps.update({ where: { id: task.workflow_instance_step_id }, data: { status: WorkflowInstanceStepStatus.REJECTED } });
      await tx.workflow_instances.update({ where: { id: task.workflow_instance_id }, data: { runtime_status: WorkflowInstanceStatus.REJECTED, status: "rejected", completed_at: new Date() } });
      await tx.workflow_tasks.updateMany({ where: { workflow_instance_id: task.workflow_instance_id, tenant_id: tenantId, status: { in: [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.ACTIVE] } }, data: { status: WorkflowTaskStatus.CANCELLED, cancelled_at: new Date() } });
      await tx.workflow_instance_steps.updateMany({ where: { workflow_instance_id: task.workflow_instance_id, tenant_id: tenantId, status: { in: [WorkflowInstanceStepStatus.PENDING, WorkflowInstanceStepStatus.ACTIVE] } }, data: { status: WorkflowInstanceStepStatus.CANCELLED } });
      await tx.outbox_events.create({ data: { tenant_id: tenantId, aggregate_type: "workflow_instance", aggregate_id: String(task.workflow_instance_id), event_type: "workflow.task.rejected", payload: { taskId, reason }, deduplication_key: `workflow-task-rejected:${taskId}:${reason}` } });
      return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
    });
  }

  async cancel(instanceId: number, tenantId: number) {
    return prisma.$transaction(async (tx) => {
      const result = await tx.workflow_instances.updateMany({ where: { id: instanceId, tenant_id: tenantId, runtime_status: WorkflowInstanceStatus.ACTIVE }, data: { runtime_status: WorkflowInstanceStatus.CANCELLED, status: "cancelled", cancelled_at: new Date() } });
      if (result.count === 0) return tx.workflow_instances.findFirst({ where: { id: instanceId, tenant_id: tenantId } });
      await tx.workflow_tasks.updateMany({ where: { workflow_instance_id: instanceId, tenant_id: tenantId, status: { in: [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.ACTIVE] } }, data: { status: WorkflowTaskStatus.CANCELLED, cancelled_at: new Date() } });
      await tx.workflow_instance_steps.updateMany({ where: { workflow_instance_id: instanceId, tenant_id: tenantId, status: { in: [WorkflowInstanceStepStatus.PENDING, WorkflowInstanceStepStatus.ACTIVE] } }, data: { status: WorkflowInstanceStepStatus.CANCELLED } });
      return tx.workflow_instances.findUnique({ where: { id: instanceId } });
    });
  }
}

export const workflowRuntimeService = new WorkflowRuntimeService();
