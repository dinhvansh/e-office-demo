import { Prisma, WorkflowAssignmentType, WorkflowBlockStatus, WorkflowInstanceStepStatus, WorkflowInstanceStatus, WorkflowParticipantType, WorkflowStepType, WorkflowTaskStatus } from "@prisma/client";
import { prisma, type DbClient } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { requireWorkflowStepType } from "./workflowStepType";
import { workflowStateService } from "./workflowState.service";
import { outboxDeliveryService } from "../outbox/outboxDelivery.service";
import { NotificationType } from "../notifications/notifications.types";
import { evaluateCompletionPolicy, validateCompletionPolicy } from "./workflowCompletionPolicy";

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
 * V2 runtime authority for ordered blocks with parallel steps and completion policies.
 * during the cutover; specialist signing handlers report completion here.
 */
class WorkflowRuntimeService {
  private async lockInstance(tx: RuntimeDb, instanceId: number, tenantId: number) {
    const rows = await tx.$queryRaw<Array<{ id: number }>>(Prisma.sql`
      SELECT "id"
      FROM "workflow_instances"
      WHERE "id" = ${instanceId} AND "tenant_id" = ${tenantId}
      FOR UPDATE
    `);
    if (rows.length !== 1) throw ApiError.notFound("Workflow instance not found", "WORKFLOW_INSTANCE_NOT_FOUND");
  }

  private async lockTaskInstance(tx: RuntimeDb, taskId: number, tenantId: number) {
    const task = await tx.workflow_tasks.findFirst({ where: { id: taskId, tenant_id: tenantId }, select: { workflow_instance_id: true } });
    if (!task) throw ApiError.notFound("Workflow task not found", "WORKFLOW_TASK_NOT_FOUND");
    await this.lockInstance(tx, task.workflow_instance_id, tenantId);
    return task.workflow_instance_id;
  }

  async requireActiveTaskWithLock(
    tx: RuntimeDb,
    taskId: number,
    tenantId: number,
    expectedStepType?: WorkflowStepType,
  ) {
    const instanceId = await this.lockTaskInstance(tx, taskId, tenantId);
    const task = await tx.workflow_tasks.findFirst({
      where: { id: taskId, tenant_id: tenantId, workflow_instance_id: instanceId },
      include: { workflow_instance: true, workflow_instance_step: true },
    });
    if (!task) throw ApiError.notFound("Workflow task not found", "WORKFLOW_TASK_NOT_FOUND");
    if (task.workflow_instance.runtime_status !== WorkflowInstanceStatus.ACTIVE) {
      throw ApiError.conflict("Workflow instance is not active", "WORKFLOW_INSTANCE_NOT_ACTIVE");
    }
    if (task.status === WorkflowTaskStatus.SKIPPED) {
      throw ApiError.conflict("Workflow task was skipped by policy", "WORKFLOW_TASK_SKIPPED");
    }
    if (task.status !== WorkflowTaskStatus.ACTIVE || task.workflow_instance_step.status !== WorkflowInstanceStepStatus.ACTIVE) {
      throw ApiError.conflict("Workflow task is not active", "WORKFLOW_TASK_NOT_ACTIVE");
    }
    if (expectedStepType && task.workflow_instance_step.step_type !== expectedStepType) {
      throw ApiError.conflict("Workflow task type does not match the signing command", "WORKFLOW_TASK_TYPE_MISMATCH");
    }
    return task;
  }
  private async notifyDocumentOwnerOfApprovalAction(
    tx: RuntimeDb,
    input: {
      approvalId: number;
      tenantId: number;
      action: "approved" | "rejected";
      comment?: string;
    },
  ) {
    const approval = await tx.document_approvals.findFirst({
      where: { id: input.approvalId, document: { tenant_id: input.tenantId } },
      include: {
        approver: { select: { full_name: true, email: true } },
        document: {
          include: { owner: { select: { id: true, full_name: true, email: true } } },
        },
      },
    });
    const owner = approval?.document.owner;
    if (!approval || !owner) return;

    const approverName = approval.approver.full_name || approval.approver.email;
    const documentTitle = approval.document.title || approval.document.original_file_name || "Tài liệu";
    const approved = input.action === "approved";
    await tx.notifications.create({
      data: {
        tenant_id: input.tenantId,
        user_id: owner.id,
        type: approved ? NotificationType.APPROVAL_APPROVED : NotificationType.APPROVAL_REJECTED,
        title: approved ? "Tài liệu đã được phê duyệt" : "Tài liệu đã bị từ chối",
        message: `${approverName} đã ${approved ? "phê duyệt" : "từ chối"} tài liệu “${documentTitle}”.`,
        link: `/documents/${approval.document.id}/flow`,
      },
    });

    const appBaseUrl = process.env.APP_BASE_URL || process.env.FRONTEND_URL || "http://localhost:3000";
    await outboxDeliveryService.enqueueEmail(tx, {
      tenantId: input.tenantId,
      aggregateType: "document_approval",
      aggregateId: approval.id,
      template: "approval_action",
      data: {
        tenantId: input.tenantId,
        recipientEmail: owner.email,
        recipientName: owner.full_name || owner.email,
        documentTitle,
        documentNumber: approval.document.document_number || "",
        approverName,
        action: input.action,
        comment: input.comment,
        documentUrl: `${appBaseUrl}/documents/${approval.document.id}/flow`,
      },
      deduplicationKey: `approval-action-email:${approval.id}:${input.action}`,
    });
  }

  async submit(input: SubmitInput) {
    return prisma.$transaction((tx) => this.submitInTransaction(tx, input));
  }

  private async submitInTransaction(tx: RuntimeDb, input: SubmitInput) {
    const lockedDocuments = await tx.$queryRaw<Array<{ id: number }>>(Prisma.sql`
      SELECT "id" FROM "documents"
      WHERE "id" = ${input.documentId} AND "tenant_id" = ${input.tenantId}
      FOR UPDATE
    `);
    if (lockedDocuments.length !== 1) throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    const document = await tx.documents.findFirst({
      where: { id: input.documentId, tenant_id: input.tenantId },
      select: {
        id: true,
        status: true,
        sign_request_id: true,
        document_type: {
          select: {
            default_workflow_id: true,
            allow_workflow_override: true,
          },
        },
      },
    });
    if (!document) throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");

    const workflow = await tx.workflows.findFirst({
      where: { id: input.workflowId, tenant_id: input.tenantId, is_active: true },
      include: {
        blocks: {
          orderBy: { block_order: "asc" },
          include: { steps: { orderBy: { order_in_block: "asc" }, include: { assignments: true } } },
        },
      },
    });
    if (!workflow) throw ApiError.notFound("Workflow not found", "WORKFLOW_NOT_FOUND");
    if (workflow.blocks.length === 0 || workflow.blocks.some((block) => block.steps.length === 0)) {
      throw ApiError.badRequest("Workflow has an empty block", "WORKFLOW_NO_STEPS");
    }
    for (const block of workflow.blocks) {
      try {
        validateCompletionPolicy(block.completion_mode, block.minimum_required, block.steps.length);
      } catch (error) {
        throw ApiError.badRequest(error instanceof Error ? error.message : "Invalid workflow block policy", "WORKFLOW_BLOCK_POLICY_INVALID");
      }
    }
    const documentType = document.document_type;
    if (documentType?.default_workflow_id && !documentType.allow_workflow_override) {
      const sourceWorkflowId = workflow.is_template ? workflow.id : workflow.based_on_template;
      if (sourceWorkflowId !== documentType.default_workflow_id) {
        throw ApiError.badRequest("Document type requires its default workflow", "WORKFLOW_OVERRIDE_NOT_ALLOWED");
      }
    }
    const active = await tx.workflow_instances.findFirst({
      where: { tenant_id: input.tenantId, document_id: input.documentId, runtime_status: WorkflowInstanceStatus.ACTIVE },
      select: { id: true },
    });
    if (active) throw ApiError.conflict("Document already has an active workflow", "WORKFLOW_ALREADY_EXISTS");

    const existingSigners = document.sign_request_id
      ? await tx.signers.findMany({
          where: { sign_request_id: document.sign_request_id, role: "signer" },
          orderBy: [{ signing_order: "asc" }, { id: "asc" }],
        })
      : [];
    const reservedSignerIds = new Set<number>();
    type WorkflowBlock = (typeof workflow.blocks)[number];
    type WorkflowStep = WorkflowBlock["steps"][number];
    const stepPlans: Array<{
      block: WorkflowBlock;
      step: WorkflowStep;
      type: WorkflowStepType;
      participants: Array<{
        assignmentId: number;
        userId: number | null;
        external?: ExternalParticipantInput;
        signer: (typeof existingSigners)[number] | null;
      }>;
    }> = [];
    for (const block of workflow.blocks) {
      for (const step of block.steps) {
      const type = requireWorkflowStepType(step);
      if (step.assignments.length === 0) {
        throw ApiError.badRequest("Workflow step has no assignment", "WORKFLOW_ASSIGNMENT_REQUIRED");
      }
      const resolvedUsers = new Map<number, number>();
      let external: ExternalParticipantInput | undefined;
      let externalAssignmentId: number | null = null;
      for (const assignment of step.assignments) {
        if (assignment.assignment_type === WorkflowAssignmentType.USER && assignment.user_id) resolvedUsers.set(assignment.user_id, assignment.id);
        if (assignment.assignment_type === WorkflowAssignmentType.MANAGER) {
          const creator = await tx.users.findFirst({ where: { id: input.userId, tenant_id: input.tenantId, status: "active" }, select: { manager_id: true } });
          if (creator?.manager_id) resolvedUsers.set(creator.manager_id, assignment.id);
        }
        if (assignment.assignment_type === WorkflowAssignmentType.DEPARTMENT && assignment.department_id) {
          const department = await tx.departments.findFirst({ where: { id: assignment.department_id, tenant_id: input.tenantId }, select: { manager_id: true } });
          if (department?.manager_id) resolvedUsers.set(department.manager_id, assignment.id);
        }
        if (assignment.assignment_type === WorkflowAssignmentType.POSITION && assignment.position_id) {
          const members = await tx.users.findMany({ where: { tenant_id: input.tenantId, position_id: assignment.position_id, status: "active" }, select: { id: true } });
          members.forEach((member) => resolvedUsers.set(member.id, assignment.id));
        }
        if (assignment.assignment_type === WorkflowAssignmentType.EXTERNAL_PLACEHOLDER) {
          externalAssignmentId = assignment.id;
          external = input.externalParticipants?.[step.id];
        }
      }
      if (type === WorkflowStepType.EXTERNAL_SIGN) {
        const signer = existingSigners.find((item) => !reservedSignerIds.has(item.id) && !item.is_internal && item.signing_order === step.step_order)
          ?? existingSigners.find((item) => !reservedSignerIds.has(item.id) && !item.is_internal) ?? null;
        if (signer) reservedSignerIds.add(signer.id);
        if (!external && signer?.email && signer.name) {
          const positionData = signer.position_data && typeof signer.position_data === "object" ? signer.position_data as Record<string, unknown> : null;
          external = {
            name: signer.name,
            email: signer.email,
            organization: typeof positionData?.organization === "string" ? positionData.organization : undefined,
          };
        }
        if (!externalAssignmentId) throw ApiError.badRequest("External step requires an external placeholder", "EXTERNAL_ASSIGNMENT_REQUIRED");
        stepPlans.push({ block, step, type, participants: [{ assignmentId: externalAssignmentId, userId: null, external, signer }] });
        continue;
      }
      if (resolvedUsers.size === 0) throw ApiError.badRequest("Workflow assignment resolved no active participant", "WORKFLOW_PARTICIPANT_INVALID");
      stepPlans.push({
        block,
        step,
        type,
        participants: [...resolvedUsers].map(([userId, assignmentId]) => ({
          assignmentId,
          userId,
          signer: type === WorkflowStepType.APPROVAL ? null : existingSigners.find((item) => !reservedSignerIds.has(item.id) && item.is_internal && item.user_id === userId && item.signing_order === step.step_order)
            ?? existingSigners.find((item) => !reservedSignerIds.has(item.id) && item.is_internal && item.user_id === userId) ?? null,
        })),
      });
      stepPlans[stepPlans.length - 1]?.participants.forEach((participant) => {
        if (participant.signer) reservedSignerIds.add(participant.signer.id);
      });
      }
    }
    const userIds = [...new Set(stepPlans.flatMap((plan) => plan.participants.flatMap((participant) => participant.userId ? [participant.userId] : [])))];
    const users = userIds.length ? await tx.users.findMany({ where: { tenant_id: input.tenantId, id: { in: userIds }, status: "active" }, select: { id: true, email: true, full_name: true } }) : [];
    const usersById = new Map(users.map((user) => [user.id, user]));
    if (users.length !== userIds.length) throw ApiError.badRequest("Workflow participant is missing or inactive", "WORKFLOW_PARTICIPANT_INVALID");
    for (const plan of stepPlans) {
      const external = plan.participants[0]?.external;
      if (plan.type === WorkflowStepType.EXTERNAL_SIGN && (!external?.name.trim() || !external.email.trim())) {
        throw ApiError.badRequest("External workflow participant is required", "EXTERNAL_PARTICIPANT_REQUIRED");
      }
      if (plan.type !== WorkflowStepType.APPROVAL && !document.sign_request_id) {
        throw ApiError.badRequest("Signing workflow requires a sign request", "SIGN_REQUEST_REQUIRED");
      }
      try {
        validateCompletionPolicy(plan.step.completion_mode, plan.step.minimum_required, plan.participants.length);
      } catch (error) {
        throw ApiError.badRequest(error instanceof Error ? error.message : "Invalid workflow step policy", "WORKFLOW_STEP_POLICY_INVALID");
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

    const activeSigningStepIds: number[] = [];
    const activeStepActivations: Array<{ stepId: number; stepType: WorkflowStepType }> = [];
    const activatedAt = new Date();
    for (let blockIndex = 0; blockIndex < workflow.blocks.length; blockIndex += 1) {
      const sourceBlock = workflow.blocks[blockIndex];
      const activeBlock = blockIndex === 0;
      const plans = stepPlans.filter((plan) => plan.block.id === sourceBlock.id);
      const instanceBlock = await tx.workflow_instance_blocks.create({ data: {
        tenant_id: input.tenantId,
        workflow_instance_id: instance.id,
        source_workflow_block_id: sourceBlock.id,
        block_order: sourceBlock.block_order,
        name: sourceBlock.name,
        completion_mode: sourceBlock.completion_mode,
        minimum_required: sourceBlock.minimum_required,
        eligible_count: plans.length,
        status: activeBlock ? WorkflowBlockStatus.ACTIVE : WorkflowBlockStatus.PENDING,
        activated_at: activeBlock ? activatedAt : null,
      } });
      for (const plan of plans) {
        const instanceStep = await tx.workflow_instance_steps.create({ data: {
          tenant_id: input.tenantId,
          workflow_instance_id: instance.id,
          workflow_instance_block_id: instanceBlock.id,
          source_workflow_step_id: plan.step.id,
          step_type: plan.type,
          step_order: plan.step.step_order,
          order_in_block: plan.step.order_in_block,
          name: plan.step.step_name,
          description: plan.step.description,
          status: activeBlock ? WorkflowInstanceStepStatus.ACTIVE : WorkflowInstanceStepStatus.PENDING,
          completion_mode: plan.step.completion_mode,
          minimum_required: plan.step.minimum_required,
          eligible_count: plan.participants.length,
          counts_toward_policy: true,
          is_required: plan.step.is_required,
          due_in_days: plan.step.due_in_days,
          activated_at: activeBlock ? activatedAt : null,
        } });
        if (activeBlock) {
          activeStepActivations.push({ stepId: instanceStep.id, stepType: plan.type });
          if (plan.type !== WorkflowStepType.APPROVAL) activeSigningStepIds.push(instanceStep.id);
        }
        for (const participantPlan of plan.participants) {
        const external = participantPlan.external;
        const participant = await tx.workflow_instance_participants.create({
          data: {
            tenant_id: input.tenantId,
            workflow_instance_id: instance.id,
            workflow_instance_step_id: instanceStep.id,
            participant_type: plan.type === WorkflowStepType.EXTERNAL_SIGN ? WorkflowParticipantType.EXTERNAL_SIGNER : WorkflowParticipantType.INTERNAL_USER,
            user_id: participantPlan.userId,
            external_name: external?.name,
            external_email: external?.email,
            external_organization: external?.organization,
            role_label: plan.step.step_name,
            source_assignment_id: participantPlan.assignmentId,
          },
        });
        const task = await tx.workflow_tasks.create({
          data: {
            tenant_id: input.tenantId,
            workflow_instance_id: instance.id,
            workflow_instance_step_id: instanceStep.id,
            workflow_instance_participant_id: participant.id,
            status: activeBlock ? WorkflowTaskStatus.ACTIVE : WorkflowTaskStatus.PENDING,
            activated_at: activeBlock ? activatedAt : null,
            due_at: plan.step.due_in_days ? new Date(Date.now() + plan.step.due_in_days * 86400000) : null,
            sign_request_id: plan.type === WorkflowStepType.APPROVAL ? null : document.sign_request_id,
          },
        });
        if (plan.type !== WorkflowStepType.APPROVAL && document.sign_request_id) {
        const signerStatus = activeBlock ? "pending" : "waiting_signing";
        const signingMethod = plan.type === WorkflowStepType.USB_TOKEN_SIGN ? "usb_token" : "electronic";
        if (participantPlan.signer) {
          const bound = await tx.signers.updateMany({
            where: { id: participantPlan.signer.id, sign_request_id: document.sign_request_id, workflow_task_id: null },
            data: { workflow_task_id: task.id, signing_order: plan.step.step_order, signing_method: signingMethod, status: signerStatus },
          });
          if (bound.count !== 1) throw ApiError.conflict("Signer is already bound to another workflow task", "SIGNER_TASK_ALREADY_BOUND");
        } else if (plan.type === WorkflowStepType.EXTERNAL_SIGN && external) {
          await tx.signers.create({
            data: {
              sign_request_id: document.sign_request_id,
              workflow_task_id: task.id,
              email: external.email.trim().toLowerCase(),
              name: external.name.trim(),
              role: "signer",
              signing_order: plan.step.step_order,
              is_internal: false,
              status: signerStatus,
              signing_method: "electronic",
              position_data: external.organization ? { organization: external.organization } : undefined,
            },
          });
        } else if (participantPlan.userId) {
          const user = usersById.get(participantPlan.userId)!;
          await tx.signers.create({
            data: {
              sign_request_id: document.sign_request_id,
              workflow_task_id: task.id,
              user_id: user.id,
              email: user.email,
              name: user.full_name || user.email,
              role: "signer",
              signing_order: plan.step.step_order,
              is_internal: true,
              status: signerStatus,
              signing_method: signingMethod,
            },
          });
        }
        }
        if (plan.type === WorkflowStepType.APPROVAL && participantPlan.userId) {
        await tx.document_approvals.create({
          data: {
            document_id: input.documentId,
            workflow_id: workflow.id,
            workflow_step_id: plan.step.id,
            workflow_instance_id: instance.id,
            workflow_task_id: task.id,
            approver_user_id: participantPlan.userId,
            action: activeBlock ? "pending" : "waiting",
            due_date: task.due_at,
          },
        });
        }
        }
      }
    }
    const firstBlockPlans = stepPlans.filter((plan) => plan.block.id === workflow.blocks[0].id);
    const hasActiveSigning = firstBlockPlans.some((plan) => plan.type !== WorkflowStepType.APPROVAL);
    await tx.documents.update({ where: { id: input.documentId }, data: { status: hasActiveSigning ? "pending_signature" : "pending_approval" } });
    if (document.sign_request_id) {
      await tx.sign_requests.update({ where: { id: document.sign_request_id }, data: { status: "pending" } });
    }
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
    if (document.sign_request_id && stepPlans.some((plan) => plan.type !== WorkflowStepType.APPROVAL)) {
      await tx.outbox_events.createMany({ data: [{
        tenant_id: input.tenantId,
        aggregate_type: "sign_request",
        aggregate_id: String(document.sign_request_id),
        event_type: "SIGN_STARTED",
        payload: { sign_request_id: document.sign_request_id, document_id: input.documentId, workflow_instance_id: instance.id },
        deduplication_key: `sign-started:runtime:${instance.id}`,
      }], skipDuplicates: true });
    }
    await tx.outbox_events.createMany({
      data: activeStepActivations.flatMap(({ stepId, stepType }) => [
        {
          tenant_id: input.tenantId,
          aggregate_type: "workflow_instance_step",
          aggregate_id: String(stepId),
          event_type: "WORKFLOW_STEP_ACTIVATED",
          payload: { workflow_instance_id: instance.id, workflow_instance_step_id: stepId, document_id: input.documentId, step_type: stepType },
          deduplication_key: `workflow-step-activated:${stepId}`,
        },
        ...(stepType === WorkflowStepType.APPROVAL ? [{
          tenant_id: input.tenantId,
          aggregate_type: "workflow_instance_step",
          aggregate_id: String(stepId),
          event_type: "APPROVAL_STARTED",
          payload: { workflow_instance_id: instance.id, workflow_instance_step_id: stepId, document_id: input.documentId },
          deduplication_key: `approval-started:${stepId}`,
        }] : []),
      ]),
      skipDuplicates: true,
    });
    if (document.sign_request_id && activeSigningStepIds.length) {
      await tx.outbox_events.createMany({ data: activeSigningStepIds.map((stepId) => ({
        tenant_id: input.tenantId,
        aggregate_type: "workflow_instance_step",
        aggregate_id: String(stepId),
        event_type: "SIGNING_STEP_ACTIVATED",
        payload: { workflow_instance_id: instance.id, workflow_instance_step_id: stepId, sign_request_id: document.sign_request_id },
        deduplication_key: `signing-step-activated:${stepId}`,
      })), skipDuplicates: true });
    }
    const firstBlock = await tx.workflow_instance_blocks.findFirstOrThrow({
      where: { workflow_instance_id: instance.id, tenant_id: input.tenantId, block_order: workflow.blocks[0].block_order },
    });
    await tx.audit_logs.create({ data: {
      document_id: input.documentId,
      event: "workflow.block.activated",
      user_id: input.userId,
      metadata: {
        workflow_instance_id: instance.id,
        block_id: firstBlock.id,
        block_order: firstBlock.block_order,
        completion_mode: firstBlock.completion_mode,
        minimum_required: firstBlock.minimum_required,
        eligible_count: firstBlock.eligible_count,
      },
    } });
    return instance;
  }

  async completeTask(taskId: number, tenantId: number, completionKey: string) {
    return prisma.$transaction((tx) => this.completeTaskInTransaction(tx, taskId, tenantId, completionKey));
  }

  async completeTypedTask(taskId: number, tenantId: number, completionKey: string, expectedStepType: WorkflowStepType) {
    return prisma.$transaction((tx) => this.completeTaskInTransaction(tx, taskId, tenantId, completionKey, expectedStepType));
  }

  async bindTaskSignRequest(taskId: number, tenantId: number, signRequestId: number, expectedStepType: WorkflowStepType) {
    return prisma.$transaction(async (tx) => {
      const task = await this.requireActiveTaskWithLock(tx, taskId, tenantId, expectedStepType);
      const request = await tx.sign_requests.findFirst({ where: { id: signRequestId, tenant_id: tenantId }, select: { id: true } });
      if (!request) throw ApiError.notFound("Sign request not found", "SIGN_REQUEST_NOT_FOUND");
      if (task.sign_request_id === signRequestId) return task;
      const changed = await tx.workflow_tasks.updateMany({
        where: { id: taskId, tenant_id: tenantId, workflow_instance_id: task.workflow_instance_id, sign_request_id: null },
        data: { sign_request_id: signRequestId },
      });
      if (changed.count !== 1) throw ApiError.conflict("Workflow task is already bound to another sign request", "SIGN_REQUEST_TASK_ALREADY_BOUND");
      return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
    });
  }

  private async enqueuePolicyCleanup(
    tx: RuntimeDb,
    input: { tenantId: number; instanceId: number; scopeType: "step" | "block"; scopeId: number; skippedTaskIds: number[] },
  ) {
    await tx.outbox_events.createMany({ data: [{
      tenant_id: input.tenantId,
      aggregate_type: "workflow_instance",
      aggregate_id: String(input.instanceId),
      event_type: "WORKFLOW_POLICY_CLEANUP_REQUESTED",
      payload: {
        tenantId: input.tenantId,
        instanceId: input.instanceId,
        scopeType: input.scopeType,
        scopeId: input.scopeId,
        skippedTaskIds: input.skippedTaskIds,
      },
      deduplication_key: `workflow-policy-cleanup:${input.instanceId}:${input.scopeType}:${input.scopeId}:completed`,
    }], skipDuplicates: true });
  }

  private async skipActiveTasks(tx: RuntimeDb, tenantId: number, taskIds: number[], reason: string) {
    if (!taskIds.length) return [];
    const now = new Date();
    const active = await tx.workflow_tasks.findMany({
      where: { tenant_id: tenantId, id: { in: taskIds }, status: WorkflowTaskStatus.ACTIVE },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    const activeIds = active.map((task) => task.id);
    if (activeIds.length) {
      await tx.workflow_tasks.updateMany({
        where: { tenant_id: tenantId, id: { in: activeIds }, status: WorkflowTaskStatus.ACTIVE },
        data: { status: WorkflowTaskStatus.SKIPPED, skipped_at: now, skip_reason: reason },
      });
    }
    return activeIds;
  }

  private async activateBlock(tx: RuntimeDb, tenantId: number, instanceId: number, blockId: number, documentId: number) {
    const now = new Date();
    const changed = await tx.workflow_instance_blocks.updateMany({
      where: { id: blockId, tenant_id: tenantId, workflow_instance_id: instanceId, status: WorkflowBlockStatus.PENDING },
      data: { status: WorkflowBlockStatus.ACTIVE, activated_at: now },
    });
    if (changed.count !== 1) throw ApiError.conflict("Workflow block is not pending", "WORKFLOW_BLOCK_NOT_PENDING");
    await tx.workflow_instance_steps.updateMany({
      where: { tenant_id: tenantId, workflow_instance_id: instanceId, workflow_instance_block_id: blockId, status: WorkflowInstanceStepStatus.PENDING },
      data: { status: WorkflowInstanceStepStatus.ACTIVE, activated_at: now },
    });
    const steps = await tx.workflow_instance_steps.findMany({
      where: { tenant_id: tenantId, workflow_instance_id: instanceId, workflow_instance_block_id: blockId },
      select: { id: true, step_type: true },
      orderBy: [{ order_in_block: "asc" }, { id: "asc" }],
    });
    const stepIds = steps.map((step) => step.id);
    await tx.workflow_tasks.updateMany({
      where: { tenant_id: tenantId, workflow_instance_id: instanceId, workflow_instance_step_id: { in: stepIds }, status: WorkflowTaskStatus.PENDING },
      data: { status: WorkflowTaskStatus.ACTIVE, activated_at: now },
    });
    await tx.signers.updateMany({
      where: { workflow_task: { tenant_id: tenantId, workflow_instance_step_id: { in: stepIds } }, status: "waiting_signing" },
      data: { status: "pending" },
    });
    await tx.document_approvals.updateMany({
      where: { workflow_instance_id: instanceId, workflow_task: { tenant_id: tenantId, workflow_instance_step_id: { in: stepIds } }, action: "waiting" },
      data: { action: "pending" },
    });
    await tx.outbox_events.createMany({
      data: steps.flatMap((step) => [
        {
          tenant_id: tenantId,
          aggregate_type: "workflow_instance_step",
          aggregate_id: String(step.id),
          event_type: "WORKFLOW_STEP_ACTIVATED",
          payload: { workflow_instance_id: instanceId, workflow_instance_step_id: step.id, document_id: documentId, step_type: step.step_type },
          deduplication_key: `workflow-step-activated:${step.id}`,
        },
        ...(step.step_type === WorkflowStepType.APPROVAL ? [{
          tenant_id: tenantId,
          aggregate_type: "workflow_instance_step",
          aggregate_id: String(step.id),
          event_type: "APPROVAL_STARTED",
          payload: { workflow_instance_id: instanceId, workflow_instance_step_id: step.id, document_id: documentId },
          deduplication_key: `approval-started:${step.id}`,
        }] : []),
      ]),
      skipDuplicates: true,
    });
    const document = await tx.documents.findFirstOrThrow({ where: { id: documentId, tenant_id: tenantId }, select: { sign_request_id: true } });
    const signingSteps = steps.filter((step) => step.step_type !== WorkflowStepType.APPROVAL);
    if (document.sign_request_id && signingSteps.length) {
      await tx.outbox_events.createMany({ data: signingSteps.map((step) => ({
        tenant_id: tenantId,
        aggregate_type: "workflow_instance_step",
        aggregate_id: String(step.id),
        event_type: "SIGNING_STEP_ACTIVATED",
        payload: { workflow_instance_id: instanceId, workflow_instance_step_id: step.id, sign_request_id: document.sign_request_id },
        deduplication_key: `signing-step-activated:${step.id}`,
      })), skipDuplicates: true });
    }
    await tx.documents.updateMany({
      where: { id: documentId, tenant_id: tenantId },
      data: { status: signingSteps.length ? "pending_signature" : "pending_approval" },
    });
    const activatedBlock = await tx.workflow_instance_blocks.findFirstOrThrow({
      where: { id: blockId, tenant_id: tenantId, workflow_instance_id: instanceId },
    });
    await tx.audit_logs.create({ data: {
      document_id: documentId,
      event: "workflow.block.activated",
      metadata: {
        workflow_instance_id: instanceId,
        block_id: blockId,
        block_order: activatedBlock.block_order,
        completion_mode: activatedBlock.completion_mode,
        minimum_required: activatedBlock.minimum_required,
        eligible_count: activatedBlock.eligible_count,
      },
    } });
  }

  private async finalizeCompletedInstance(tx: RuntimeDb, tenantId: number, instanceId: number, documentId: number) {
    await tx.workflow_instances.updateMany({
      where: { id: instanceId, tenant_id: tenantId, runtime_status: WorkflowInstanceStatus.ACTIVE },
      data: { runtime_status: WorkflowInstanceStatus.COMPLETED, status: "completed", completed_at: new Date() },
    });
    await tx.audit_logs.create({ data: {
      document_id: documentId,
      event: "workflow.instance.completed",
      metadata: { workflow_instance_id: instanceId },
    } });
    await tx.outbox_events.createMany({ data: [{
      tenant_id: tenantId,
      aggregate_type: "workflow_instance",
      aggregate_id: String(instanceId),
      event_type: "WORKFLOW_COMPLETED",
      payload: { workflow_instance_id: instanceId, document_id: documentId },
      deduplication_key: `workflow-completed:${instanceId}`,
    }], skipDuplicates: true });
    const document = await tx.documents.findFirstOrThrow({
      where: { id: documentId, tenant_id: tenantId },
      select: { sign_request_id: true, signed_file_path: true, hash: true, artifact_metadata: true },
    });
    if (!document.sign_request_id) return;
    if (document.signed_file_path && document.hash) {
      const artifactMetadata = document.artifact_metadata && typeof document.artifact_metadata === "object" && !Array.isArray(document.artifact_metadata)
        ? document.artifact_metadata as Prisma.JsonObject
        : null;
      if (artifactMetadata?.origin === "usb_token_pades") {
        await workflowStateService.transitionUsbTokenSigningPair(tx, {
          tenantId,
          documentId,
          signRequestId: document.sign_request_id,
          documentStatus: "completed",
          signRequestStatus: "completed",
          signedFilePath: document.signed_file_path,
          hash: document.hash,
          artifactMetadata,
        });
      } else {
        await workflowStateService.transitionSigningPair(tx, {
          tenantId,
          documentId,
          signRequestId: document.sign_request_id,
          documentStatus: "completed",
          signRequestStatus: "completed",
        });
      }
      return;
    }
    await tx.documents.updateMany({ where: { id: documentId, tenant_id: tenantId }, data: { status: "generating_artifact" } });
    await tx.sign_requests.updateMany({ where: { id: document.sign_request_id, tenant_id: tenantId, document_id: documentId }, data: { status: "generating_artifact" } });
    await tx.outbox_events.createMany({ data: [{
      tenant_id: tenantId,
      aggregate_type: "sign_request",
      aggregate_id: String(document.sign_request_id),
      event_type: "SIGNED_ARTIFACT_REQUESTED",
      payload: { sign_request_id: document.sign_request_id, document_id: documentId, workflow_instance_id: instanceId },
      deduplication_key: `signed-artifact:runtime:${instanceId}`,
    }], skipDuplicates: true });
  }

  async completeApproval(input: { approvalId: number; tenantId: number; userId: number; comment?: string; signatureData?: string; signatureType?: string; ip?: string; ua?: string }) {
    return prisma.$transaction(async (tx) => {
      const approval = await tx.document_approvals.findFirst({ where: { id: input.approvalId, approver_user_id: input.userId, document: { tenant_id: input.tenantId } } });
      if (!approval) throw ApiError.notFound("Approval not found", "APPROVAL_NOT_FOUND");
      if (!approval.workflow_task_id) throw ApiError.conflict("Approval is not bound to a V2 workflow task", "APPROVAL_TASK_NOT_BOUND");
      await this.lockTaskInstance(tx, approval.workflow_task_id, input.tenantId);
      const changed = await tx.document_approvals.updateMany({ where: { id: input.approvalId, action: "pending" }, data: { action: "approved", comment: input.comment, signature_data: input.signatureData, signature_type: input.signatureType, acted_at: new Date() } });
      if (changed.count !== 1) throw ApiError.conflict("Approval was already processed", "CONCURRENT_MODIFICATION");
      const task = await this.completeTaskInTransaction(tx, approval.workflow_task_id, input.tenantId, `approval:${approval.id}`);
      await tx.outbox_events.createMany({ data: [{
        tenant_id: input.tenantId,
        aggregate_type: "document_approval",
        aggregate_id: String(approval.id),
        event_type: "APPROVAL_COMPLETED",
        payload: { approval_id: approval.id, workflow_task_id: approval.workflow_task_id, document_id: approval.document_id, approver_user_id: input.userId },
        deduplication_key: `approval-completed:${approval.id}`,
      }], skipDuplicates: true });
      await tx.audit_logs.create({ data: {
        document_id: approval.document_id,
        event: "workflow.approval.approved",
        user_id: input.userId,
        ip: input.ip,
        ua: input.ua,
        metadata: { approval_id: approval.id, comment: input.comment || null },
      } });
      await this.notifyDocumentOwnerOfApprovalAction(tx, {
        approvalId: approval.id,
        tenantId: input.tenantId,
        action: "approved",
        comment: input.comment,
      });
      return task;
    });
  }

  async rejectApproval(input: { approvalId: number; tenantId: number; userId: number; comment: string; ip?: string; ua?: string }) {
    return prisma.$transaction(async (tx) => {
      const approval = await tx.document_approvals.findFirst({ where: { id: input.approvalId, approver_user_id: input.userId, document: { tenant_id: input.tenantId } } });
      if (!approval) throw ApiError.notFound("Approval not found", "APPROVAL_NOT_FOUND");
      if (!approval.workflow_task_id) throw ApiError.conflict("Approval is not bound to a V2 workflow task", "APPROVAL_TASK_NOT_BOUND");
      await this.lockTaskInstance(tx, approval.workflow_task_id, input.tenantId);
      const changed = await tx.document_approvals.updateMany({ where: { id: input.approvalId, action: "pending" }, data: { action: "rejected", comment: input.comment, acted_at: new Date() } });
      if (changed.count !== 1) throw ApiError.conflict("Approval was already processed", "CONCURRENT_MODIFICATION");
      const task = await this.rejectTaskInTransaction(tx, approval.workflow_task_id, input.tenantId, input.comment);
      await tx.outbox_events.createMany({ data: [{
        tenant_id: input.tenantId,
        aggregate_type: "document_approval",
        aggregate_id: String(approval.id),
        event_type: "APPROVAL_REJECTED",
        payload: { approval_id: approval.id, workflow_task_id: approval.workflow_task_id, document_id: approval.document_id, approver_user_id: input.userId, reason: input.comment },
        deduplication_key: `approval-rejected:${approval.id}`,
      }], skipDuplicates: true });
      await tx.audit_logs.create({ data: {
        document_id: approval.document_id,
        event: "workflow.approval.rejected",
        user_id: input.userId,
        ip: input.ip,
        ua: input.ua,
        metadata: { approval_id: approval.id, comment: input.comment },
      } });
      await this.notifyDocumentOwnerOfApprovalAction(tx, {
        approvalId: approval.id,
        tenantId: input.tenantId,
        action: "rejected",
        comment: input.comment,
      });
      return task;
    });
  }

  async completeTaskInTransaction(tx: RuntimeDb, taskId: number, tenantId: number, completionKey: string, expectedStepType?: WorkflowStepType) {
    const instanceId = await this.lockTaskInstance(tx, taskId, tenantId);
    const task = await tx.workflow_tasks.findFirst({
      where: { id: taskId, tenant_id: tenantId, workflow_instance_id: instanceId },
      include: { workflow_instance_step: true, workflow_instance: true },
    });
    if (!task) throw ApiError.notFound("Workflow task not found", "WORKFLOW_TASK_NOT_FOUND");
    if (expectedStepType && task.workflow_instance_step.step_type !== expectedStepType) {
      throw ApiError.conflict("Workflow task type does not match the signing command", "WORKFLOW_TASK_TYPE_MISMATCH");
    }
    if (task.status === WorkflowTaskStatus.COMPLETED) {
      if (task.completion_key === completionKey) return task;
      throw ApiError.conflict("Workflow task was already completed", "WORKFLOW_TASK_ALREADY_COMPLETED");
    }
    if (task.workflow_instance.runtime_status !== WorkflowInstanceStatus.ACTIVE) {
      throw ApiError.conflict("Workflow instance is not active", "WORKFLOW_INSTANCE_NOT_ACTIVE");
    }
    if (task.status === WorkflowTaskStatus.SKIPPED) {
      throw ApiError.conflict("Workflow task was skipped by policy", "WORKFLOW_TASK_SKIPPED");
    }
    if (task.status !== WorkflowTaskStatus.ACTIVE) throw ApiError.conflict("Workflow task is not active", "WORKFLOW_TASK_NOT_ACTIVE");
    if (task.workflow_instance_step.status !== WorkflowInstanceStepStatus.ACTIVE) {
      throw ApiError.conflict("Workflow step is not active", "WORKFLOW_STEP_NOT_ACTIVE");
    }

    const now = new Date();
    const updated = await tx.workflow_tasks.updateMany({
      where: { id: taskId, tenant_id: tenantId, status: WorkflowTaskStatus.ACTIVE },
      data: { status: WorkflowTaskStatus.COMPLETED, completed_at: now, completion_key: completionKey },
    });
    if (updated.count !== 1) throw ApiError.conflict("Workflow task changed concurrently", "CONCURRENT_MODIFICATION");
    await tx.outbox_events.createMany({ data: [{
      tenant_id: tenantId,
      aggregate_type: "workflow_instance",
      aggregate_id: String(instanceId),
      event_type: "workflow.task.completed",
      payload: { taskId },
      deduplication_key: `workflow-task-completed:${taskId}:${completionKey}`,
    }], skipDuplicates: true });

    const stepTasks = await tx.workflow_tasks.findMany({
      where: { tenant_id: tenantId, workflow_instance_step_id: task.workflow_instance_step_id },
      select: { id: true, status: true, counts_toward_policy: true },
      orderBy: { id: "asc" },
    });
    const stepEvaluation = evaluateCompletionPolicy({
      completionMode: task.workflow_instance_step.completion_mode,
      minimumRequired: task.workflow_instance_step.minimum_required,
      eligibleCount: task.workflow_instance_step.eligible_count,
    }, stepTasks);
    if (!stepEvaluation.satisfied) {
      if (stepEvaluation.impossible) throw ApiError.conflict("Workflow step policy is no longer reachable", "WORKFLOW_STEP_POLICY_UNREACHABLE");
      return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
    }

    const skippedInStep = await this.skipActiveTasks(
      tx,
      tenantId,
      stepTasks.filter((candidate) => candidate.id !== taskId).map((candidate) => candidate.id),
      "STEP_POLICY_SATISFIED",
    );
    await tx.workflow_instance_steps.updateMany({
      where: { id: task.workflow_instance_step_id, tenant_id: tenantId, status: WorkflowInstanceStepStatus.ACTIVE },
      data: { status: WorkflowInstanceStepStatus.COMPLETED, completed_at: now },
    });
    await this.enqueuePolicyCleanup(tx, {
      tenantId,
      instanceId,
      scopeType: "step",
      scopeId: task.workflow_instance_step_id,
      skippedTaskIds: skippedInStep,
    });
    await tx.audit_logs.create({ data: {
      document_id: task.workflow_instance.document_id,
      event: "workflow.step.policy_satisfied",
      metadata: {
        workflow_instance_id: instanceId,
        workflow_instance_step_id: task.workflow_instance_step_id,
        completion_mode: task.workflow_instance_step.completion_mode,
        minimum_required: task.workflow_instance_step.minimum_required,
        eligible_count: task.workflow_instance_step.eligible_count,
        completed_count: stepEvaluation.completedCount,
        skipped_task_ids: skippedInStep,
      },
    } });

    const instanceBlock = await tx.workflow_instance_blocks.findFirstOrThrow({
      where: { id: task.workflow_instance_step.workflow_instance_block_id, tenant_id: tenantId, workflow_instance_id: instanceId },
      include: { steps: { select: { id: true, status: true, counts_toward_policy: true } } },
    });
    const blockEvaluation = evaluateCompletionPolicy({
      completionMode: instanceBlock.completion_mode,
      minimumRequired: instanceBlock.minimum_required,
      eligibleCount: instanceBlock.eligible_count,
    }, instanceBlock.steps);
    if (!blockEvaluation.satisfied) {
      if (blockEvaluation.impossible) throw ApiError.conflict("Workflow block policy is no longer reachable", "WORKFLOW_BLOCK_POLICY_UNREACHABLE");
      return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
    }

    const losingSteps = instanceBlock.steps.filter((step) => step.status === WorkflowInstanceStepStatus.ACTIVE);
    const losingStepIds = losingSteps.map((step) => step.id);
    const losingTasks = losingStepIds.length ? await tx.workflow_tasks.findMany({
      where: { tenant_id: tenantId, workflow_instance_step_id: { in: losingStepIds }, status: WorkflowTaskStatus.ACTIVE },
      select: { id: true },
      orderBy: { id: "asc" },
    }) : [];
    const skippedInBlock = await this.skipActiveTasks(tx, tenantId, losingTasks.map((candidate) => candidate.id), "BLOCK_POLICY_SATISFIED");
    if (losingStepIds.length) {
      await tx.workflow_instance_steps.updateMany({
        where: { tenant_id: tenantId, id: { in: losingStepIds }, status: WorkflowInstanceStepStatus.ACTIVE },
        data: { status: WorkflowInstanceStepStatus.SKIPPED, skipped_at: now, skip_reason: "BLOCK_POLICY_SATISFIED" },
      });
    }
    await tx.workflow_instance_blocks.updateMany({
      where: { id: instanceBlock.id, tenant_id: tenantId, status: WorkflowBlockStatus.ACTIVE },
      data: { status: WorkflowBlockStatus.COMPLETED, completed_at: now },
    });
    await this.enqueuePolicyCleanup(tx, {
      tenantId,
      instanceId,
      scopeType: "block",
      scopeId: instanceBlock.id,
      skippedTaskIds: skippedInBlock,
    });
    await tx.audit_logs.create({ data: {
      document_id: task.workflow_instance.document_id,
      event: "workflow.block.policy_satisfied",
      metadata: {
        workflow_instance_id: instanceId,
        workflow_instance_block_id: instanceBlock.id,
        completion_mode: instanceBlock.completion_mode,
        minimum_required: instanceBlock.minimum_required,
        eligible_count: instanceBlock.eligible_count,
        completed_count: blockEvaluation.completedCount,
        skipped_step_ids: losingStepIds,
        skipped_task_ids: skippedInBlock,
      },
    } });
    if (skippedInStep.length || skippedInBlock.length) {
      await tx.audit_logs.create({ data: {
        document_id: task.workflow_instance.document_id,
        event: "workflow.branch.skipped",
        metadata: {
          workflow_instance_id: instanceId,
          step_policy_skipped_task_ids: skippedInStep,
          block_policy_skipped_step_ids: losingStepIds,
          block_policy_skipped_task_ids: skippedInBlock,
        },
      } });
    }

    const nextBlock = await tx.workflow_instance_blocks.findFirst({
      where: { tenant_id: tenantId, workflow_instance_id: instanceId, status: WorkflowBlockStatus.PENDING },
      orderBy: { block_order: "asc" },
      select: { id: true },
    });
    if (nextBlock) {
      await this.activateBlock(tx, tenantId, instanceId, nextBlock.id, task.workflow_instance.document_id);
    } else {
      await this.finalizeCompletedInstance(tx, tenantId, instanceId, task.workflow_instance.document_id);
    }
    return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
  }

  async rejectTask(taskId: number, tenantId: number, reason: string) {
    return prisma.$transaction((tx) => this.rejectTaskInTransaction(tx, taskId, tenantId, reason));
  }

  async failTask(taskId: number, tenantId: number, reason: string, expired = false) {
    return prisma.$transaction(async (tx) => {
      const instanceId = await this.lockTaskInstance(tx, taskId, tenantId);
      const task = await tx.workflow_tasks.findFirst({
        where: { id: taskId, tenant_id: tenantId, workflow_instance_id: instanceId },
        include: { workflow_instance: true, workflow_instance_step: true },
      });
      if (!task) throw ApiError.notFound("Workflow task not found", "WORKFLOW_TASK_NOT_FOUND");
      if (task.workflow_instance.runtime_status !== WorkflowInstanceStatus.ACTIVE) throw ApiError.conflict("Workflow instance is not active", "WORKFLOW_INSTANCE_NOT_ACTIVE");
      if (task.status !== WorkflowTaskStatus.ACTIVE) throw ApiError.conflict("Workflow task is not active", "WORKFLOW_TASK_NOT_ACTIVE");
      const terminalStatus = expired ? WorkflowTaskStatus.EXPIRED : WorkflowTaskStatus.FAILED;
      const changed = await tx.workflow_tasks.updateMany({
        where: { id: taskId, tenant_id: tenantId, status: WorkflowTaskStatus.ACTIVE },
        data: { status: terminalStatus, completion_key: reason },
      });
      if (changed.count !== 1) throw ApiError.conflict("Workflow task changed concurrently", "CONCURRENT_MODIFICATION");
      await tx.outbox_events.createMany({ data: [{
        tenant_id: tenantId,
        aggregate_type: "workflow_task",
        aggregate_id: String(taskId),
        event_type: "WORKFLOW_RUNTIME_CLEANUP_REQUESTED",
        payload: { tenantId, instanceId, taskIds: [taskId] },
        deduplication_key: `workflow-runtime-cleanup:${instanceId}:task:${taskId}:${terminalStatus.toLowerCase()}`,
      }], skipDuplicates: true });
      const stepTasks = await tx.workflow_tasks.findMany({
        where: { tenant_id: tenantId, workflow_instance_step_id: task.workflow_instance_step_id },
        select: { id: true, status: true, counts_toward_policy: true },
        orderBy: { id: "asc" },
      });
      const stepEvaluation = evaluateCompletionPolicy({
        completionMode: task.workflow_instance_step.completion_mode,
        minimumRequired: task.workflow_instance_step.minimum_required,
        eligibleCount: task.workflow_instance_step.eligible_count,
      }, stepTasks);
      if (!stepEvaluation.impossible) return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });

      await tx.workflow_instance_steps.updateMany({
        where: { id: task.workflow_instance_step_id, tenant_id: tenantId, status: WorkflowInstanceStepStatus.ACTIVE },
        data: { status: WorkflowInstanceStepStatus.FAILED },
      });
      const block = await tx.workflow_instance_blocks.findFirstOrThrow({
        where: { id: task.workflow_instance_step.workflow_instance_block_id, tenant_id: tenantId, workflow_instance_id: instanceId },
        include: { steps: { select: { id: true, status: true, counts_toward_policy: true } } },
      });
      const blockEvaluation = evaluateCompletionPolicy({
        completionMode: block.completion_mode,
        minimumRequired: block.minimum_required,
        eligibleCount: block.eligible_count,
      }, block.steps);
      if (!blockEvaluation.impossible) return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });

      const cleanupTasks = await tx.workflow_tasks.findMany({
        where: { workflow_instance_id: instanceId, tenant_id: tenantId, status: { in: [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.ACTIVE] } },
        select: { id: true },
        orderBy: { id: "asc" },
      });
      await tx.workflow_instance_blocks.updateMany({ where: { id: block.id, tenant_id: tenantId, status: WorkflowBlockStatus.ACTIVE }, data: { status: WorkflowBlockStatus.FAILED } });
      await tx.workflow_instances.updateMany({
        where: { id: instanceId, tenant_id: tenantId, runtime_status: WorkflowInstanceStatus.ACTIVE },
        data: { runtime_status: WorkflowInstanceStatus.FAILED, status: "failed", completed_at: new Date() },
      });
      await tx.workflow_tasks.updateMany({
        where: { workflow_instance_id: instanceId, tenant_id: tenantId, status: { in: [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.ACTIVE] } },
        data: { status: WorkflowTaskStatus.CANCELLED, cancelled_at: new Date() },
      });
      await tx.workflow_instance_steps.updateMany({
        where: { workflow_instance_id: instanceId, tenant_id: tenantId, status: { in: [WorkflowInstanceStepStatus.PENDING, WorkflowInstanceStepStatus.ACTIVE] } },
        data: { status: WorkflowInstanceStepStatus.CANCELLED },
      });
      await tx.workflow_instance_blocks.updateMany({
        where: { workflow_instance_id: instanceId, tenant_id: tenantId, status: { in: [WorkflowBlockStatus.PENDING, WorkflowBlockStatus.ACTIVE] } },
        data: { status: WorkflowBlockStatus.CANCELLED },
      });
      const cleanupTaskIds = cleanupTasks.map((candidate) => candidate.id);
      await tx.outbox_events.createMany({ data: [{
        tenant_id: tenantId,
        aggregate_type: "workflow_instance",
        aggregate_id: String(instanceId),
        event_type: "WORKFLOW_RUNTIME_CLEANUP_REQUESTED",
        payload: { tenantId, instanceId, taskIds: cleanupTaskIds },
        deduplication_key: `workflow-runtime-cleanup:${instanceId}:failed`,
      }], skipDuplicates: true });
      await tx.audit_logs.create({ data: {
        document_id: task.workflow_instance.document_id,
        event: "workflow.instance.failed",
        metadata: {
          workflow_instance_id: instanceId,
          failed_task_id: taskId,
          reason,
          step_required_count: stepEvaluation.requiredCount,
          step_reachable_count: stepEvaluation.completedCount + stepEvaluation.actionableCount,
          block_required_count: blockEvaluation.requiredCount,
          block_reachable_count: blockEvaluation.completedCount + blockEvaluation.actionableCount,
        },
      } });
      return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
    });
  }

  async rejectTaskInTransaction(tx: RuntimeDb, taskId: number, tenantId: number, reason: string) {
      const instanceId = await this.lockTaskInstance(tx, taskId, tenantId);
      const task = await tx.workflow_tasks.findFirst({ where: { id: taskId, tenant_id: tenantId, workflow_instance_id: instanceId }, include: { workflow_instance: true, workflow_instance_step: true } });
      if (!task) throw ApiError.notFound("Workflow task not found", "WORKFLOW_TASK_NOT_FOUND");
      if (task.status === WorkflowTaskStatus.REJECTED) return task;
      if (task.workflow_instance.runtime_status !== WorkflowInstanceStatus.ACTIVE) throw ApiError.conflict("Workflow instance is not active", "WORKFLOW_INSTANCE_NOT_ACTIVE");
      if (task.status === WorkflowTaskStatus.SKIPPED) throw ApiError.conflict("Workflow task was skipped by policy", "WORKFLOW_TASK_SKIPPED");
      if (task.status !== WorkflowTaskStatus.ACTIVE) throw ApiError.conflict("Workflow task is not active", "WORKFLOW_TASK_NOT_ACTIVE");
      const changed = await tx.workflow_tasks.updateMany({ where: { id: taskId, tenant_id: tenantId, status: WorkflowTaskStatus.ACTIVE }, data: { status: WorkflowTaskStatus.REJECTED, rejected_at: new Date(), completion_key: reason } });
      if (changed.count !== 1) return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
      await tx.workflow_instance_steps.update({ where: { id: task.workflow_instance_step_id }, data: { status: WorkflowInstanceStepStatus.REJECTED } });
      await tx.workflow_instance_blocks.updateMany({ where: { id: task.workflow_instance_step.workflow_instance_block_id, tenant_id: tenantId }, data: { status: WorkflowBlockStatus.REJECTED } });
      await tx.workflow_instances.update({ where: { id: task.workflow_instance_id }, data: { runtime_status: WorkflowInstanceStatus.REJECTED, status: "rejected", completed_at: new Date() } });
      await tx.workflow_tasks.updateMany({ where: { workflow_instance_id: task.workflow_instance_id, tenant_id: tenantId, status: { in: [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.ACTIVE] } }, data: { status: WorkflowTaskStatus.CANCELLED, cancelled_at: new Date() } });
      await tx.workflow_instance_steps.updateMany({ where: { workflow_instance_id: task.workflow_instance_id, tenant_id: tenantId, status: { in: [WorkflowInstanceStepStatus.PENDING, WorkflowInstanceStepStatus.ACTIVE] } }, data: { status: WorkflowInstanceStepStatus.CANCELLED } });
      await tx.workflow_instance_blocks.updateMany({ where: { workflow_instance_id: task.workflow_instance_id, tenant_id: tenantId, status: { in: [WorkflowBlockStatus.PENDING, WorkflowBlockStatus.ACTIVE] } }, data: { status: WorkflowBlockStatus.CANCELLED } });
      const instance = await tx.workflow_instances.findUniqueOrThrow({ where: { id: task.workflow_instance_id }, select: { document_id: true } });
      const document = await tx.documents.findUniqueOrThrow({ where: { id: instance.document_id }, select: { sign_request_id: true } });
      await tx.documents.update({ where: { id: instance.document_id }, data: { status: "rejected" } });
      if (document.sign_request_id) {
        await tx.sign_requests.update({ where: { id: document.sign_request_id }, data: { status: "rejected", cancellation_reason: reason } });
        await tx.signers.updateMany({ where: { sign_request_id: document.sign_request_id, status: { in: ["draft", "pending", "waiting_signing", "otp_sent"] } }, data: { status: "cancelled", otp: null, otp_expire: null, signing_token: null } });
        await tx.usb_token_signing_sessions.updateMany({ where: { sign_request_id: document.sign_request_id, status: { in: ["issued", "activated", "uploading", "received", "validating"] } }, data: { status: "cancelled", cancelled_at: new Date(), version: { increment: 1 } } });
      }
      await tx.outbox_events.create({ data: { tenant_id: tenantId, aggregate_type: "workflow_instance", aggregate_id: String(task.workflow_instance_id), event_type: "workflow.task.rejected", payload: { taskId, reason }, deduplication_key: `workflow-task-rejected:${taskId}:${reason}` } });
      await tx.outbox_events.create({ data: { tenant_id: tenantId, aggregate_type: "document", aggregate_id: String(instance.document_id), event_type: "DOCUMENT_REJECTED", payload: { document_id: instance.document_id, task_id: taskId }, deduplication_key: `document-rejected:${instance.document_id}` } });
      return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
  }

  async cancel(instanceId: number, tenantId: number) {
    return prisma.$transaction((tx) => this.cancelInTransaction(tx, instanceId, tenantId));
  }

  async cancelInTransaction(tx: RuntimeDb, instanceId: number, tenantId: number) {
      await this.lockInstance(tx, instanceId, tenantId);
      const result = await tx.workflow_instances.updateMany({ where: { id: instanceId, tenant_id: tenantId, runtime_status: WorkflowInstanceStatus.ACTIVE }, data: { runtime_status: WorkflowInstanceStatus.CANCELLED, status: "cancelled", cancelled_at: new Date() } });
      if (result.count === 0) return tx.workflow_instances.findFirst({ where: { id: instanceId, tenant_id: tenantId } });
      await tx.workflow_tasks.updateMany({ where: { workflow_instance_id: instanceId, tenant_id: tenantId, status: { in: [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.ACTIVE] } }, data: { status: WorkflowTaskStatus.CANCELLED, cancelled_at: new Date() } });
      await tx.workflow_instance_steps.updateMany({ where: { workflow_instance_id: instanceId, tenant_id: tenantId, status: { in: [WorkflowInstanceStepStatus.PENDING, WorkflowInstanceStepStatus.ACTIVE] } }, data: { status: WorkflowInstanceStepStatus.CANCELLED } });
      await tx.workflow_instance_blocks.updateMany({ where: { workflow_instance_id: instanceId, tenant_id: tenantId, status: { in: [WorkflowBlockStatus.PENDING, WorkflowBlockStatus.ACTIVE] } }, data: { status: WorkflowBlockStatus.CANCELLED } });
      return tx.workflow_instances.findUnique({ where: { id: instanceId } });
  }
}

export const workflowRuntimeService = new WorkflowRuntimeService();
