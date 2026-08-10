import { Prisma, WorkflowAssignmentType, WorkflowInstanceStepStatus, WorkflowInstanceStatus, WorkflowParticipantType, WorkflowStepType, WorkflowTaskStatus } from "@prisma/client";
import { prisma, type DbClient } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { requireWorkflowStepType } from "./workflowStepType";
import { workflowStateService } from "./workflowState.service";
import { outboxDeliveryService } from "../outbox/outboxDelivery.service";
import { NotificationType } from "../notifications/notifications.types";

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
      include: { steps: { orderBy: { step_order: "asc" }, include: { assignments: true } } },
    });
    if (!workflow) throw ApiError.notFound("Workflow not found", "WORKFLOW_NOT_FOUND");
    if (workflow.approval_mode !== "sequential") {
      throw ApiError.badRequest("V2 runtime currently supports sequential workflows only", "WORKFLOW_MODE_UNSUPPORTED");
    }
    if (workflow.steps.length === 0) throw ApiError.badRequest("Workflow has no steps", "WORKFLOW_NO_STEPS");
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
    const stepPlans: Array<{
      step: (typeof workflow.steps)[number];
      type: WorkflowStepType;
      participants: Array<{
        assignmentId: number;
        userId: number | null;
        external?: ExternalParticipantInput;
        signer: (typeof existingSigners)[number] | null;
      }>;
    }> = [];
    for (const step of workflow.steps) {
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
        stepPlans.push({ step, type, participants: [{ assignmentId: externalAssignmentId, userId: null, external, signer }] });
        continue;
      }
      if (resolvedUsers.size === 0) throw ApiError.badRequest("Workflow assignment resolved no active participant", "WORKFLOW_PARTICIPANT_INVALID");
      stepPlans.push({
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
            status: activeStep ? WorkflowTaskStatus.ACTIVE : WorkflowTaskStatus.PENDING,
            activated_at: activeStep ? new Date() : null,
            due_at: plan.step.due_in_days ? new Date(Date.now() + plan.step.due_in_days * 86400000) : null,
            sign_request_id: plan.type === WorkflowStepType.APPROVAL ? null : document.sign_request_id,
          },
        });
        if (plan.type !== WorkflowStepType.APPROVAL && document.sign_request_id) {
        const signerStatus = activeStep ? "pending" : "waiting_signing";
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
            action: activeStep ? "pending" : "waiting",
            due_date: task.due_at,
          },
        });
        }
      }
    }
    await tx.documents.update({ where: { id: input.documentId }, data: { status: stepPlans[0].type === WorkflowStepType.APPROVAL ? "pending_approval" : "pending_signature" } });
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
    return instance;
  }

  async completeTask(taskId: number, tenantId: number, completionKey: string) {
    return prisma.$transaction((tx) => this.completeTaskInTransaction(tx, taskId, tenantId, completionKey));
  }

  async completeApproval(input: { approvalId: number; tenantId: number; userId: number; comment?: string; signatureData?: string; signatureType?: string; ip?: string; ua?: string }) {
    return prisma.$transaction(async (tx) => {
      const approval = await tx.document_approvals.findFirst({ where: { id: input.approvalId, approver_user_id: input.userId, document: { tenant_id: input.tenantId } } });
      if (!approval) throw ApiError.notFound("Approval not found", "APPROVAL_NOT_FOUND");
      if (!approval.workflow_task_id) throw ApiError.conflict("Approval is not bound to a V2 workflow task", "APPROVAL_TASK_NOT_BOUND");
      const changed = await tx.document_approvals.updateMany({ where: { id: input.approvalId, action: "pending" }, data: { action: "approved", comment: input.comment, signature_data: input.signatureData, signature_type: input.signatureType, acted_at: new Date() } });
      if (changed.count !== 1) throw ApiError.conflict("Approval was already processed", "CONCURRENT_MODIFICATION");
      const task = await this.completeTaskInTransaction(tx, approval.workflow_task_id, input.tenantId, `approval:${approval.id}`);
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
      const changed = await tx.document_approvals.updateMany({ where: { id: input.approvalId, action: "pending" }, data: { action: "rejected", comment: input.comment, acted_at: new Date() } });
      if (changed.count !== 1) throw ApiError.conflict("Approval was already processed", "CONCURRENT_MODIFICATION");
      const task = await this.rejectTaskInTransaction(tx, approval.workflow_task_id, input.tenantId, input.comment);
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

  async completeTaskInTransaction(tx: RuntimeDb, taskId: number, tenantId: number, completionKey: string) {
      const task = await tx.workflow_tasks.findFirst({ where: { id: taskId, tenant_id: tenantId }, include: { workflow_instance_step: true, workflow_instance: true } });
      if (!task) throw ApiError.notFound("Workflow task not found", "WORKFLOW_TASK_NOT_FOUND");
      if (task.status === WorkflowTaskStatus.COMPLETED) return task;
      if (task.status !== WorkflowTaskStatus.ACTIVE) throw ApiError.conflict("Workflow task is not active", "WORKFLOW_TASK_NOT_ACTIVE");
      const updated = await tx.workflow_tasks.updateMany({ where: { id: taskId, tenant_id: tenantId, status: WorkflowTaskStatus.ACTIVE }, data: { status: WorkflowTaskStatus.COMPLETED, completed_at: new Date(), completion_key: completionKey } });
      if (updated.count !== 1) return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
      await tx.outbox_events.create({ data: { tenant_id: tenantId, aggregate_type: "workflow_instance", aggregate_id: String(task.workflow_instance_id), event_type: "workflow.task.completed", payload: { taskId }, deduplication_key: `workflow-task-completed:${taskId}:${completionKey}` } });
      const remainingTasks = await tx.workflow_tasks.count({
        where: {
          workflow_instance_step_id: task.workflow_instance_step_id,
          status: { in: [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.ACTIVE] },
        },
      });
      if (remainingTasks > 0) return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
      await tx.workflow_instance_steps.update({ where: { id: task.workflow_instance_step_id }, data: { status: WorkflowInstanceStepStatus.COMPLETED, completed_at: new Date() } });
      const next = await tx.workflow_instance_steps.findFirst({ where: { workflow_instance_id: task.workflow_instance_id, status: WorkflowInstanceStepStatus.PENDING }, orderBy: { step_order: "asc" }, include: { participants: true } });
      if (next) {
        await tx.workflow_instance_steps.update({ where: { id: next.id }, data: { status: WorkflowInstanceStepStatus.ACTIVE, activated_at: new Date() } });
        for (const participant of next.participants) await tx.workflow_tasks.updateMany({ where: { workflow_instance_step_id: next.id, workflow_instance_participant_id: participant.id, status: WorkflowTaskStatus.PENDING }, data: { status: WorkflowTaskStatus.ACTIVE, activated_at: new Date() } });
        await tx.signers.updateMany({ where: { workflow_task: { workflow_instance_step_id: next.id }, status: "waiting_signing" }, data: { status: "pending" } });
        await tx.document_approvals.updateMany({ where: { workflow_instance_id: task.workflow_instance_id, workflow_task: { workflow_instance_step_id: next.id }, action: "waiting" }, data: { action: "pending" } });
        if (next.step_type !== WorkflowStepType.APPROVAL) {
          const signRequestId = task.workflow_instance.document_id
            ? (await tx.documents.findUnique({ where: { id: task.workflow_instance.document_id }, select: { sign_request_id: true } }))?.sign_request_id
            : null;
          if (signRequestId) {
            await tx.outbox_events.createMany({
              data: [{
                tenant_id: tenantId,
                aggregate_type: "workflow_instance_step",
                aggregate_id: String(next.id),
                event_type: "SIGNING_STEP_ACTIVATED",
                payload: { workflow_instance_id: task.workflow_instance_id, workflow_instance_step_id: next.id, sign_request_id: signRequestId },
                deduplication_key: `signing-step-activated:${next.id}`,
              }],
              skipDuplicates: true,
            });
          }
        }
        await tx.documents.update({ where: { id: task.workflow_instance.document_id }, data: { status: next.step_type === WorkflowStepType.APPROVAL ? "pending_approval" : "pending_signature" } });
      } else {
        await tx.workflow_instances.update({ where: { id: task.workflow_instance_id }, data: { runtime_status: WorkflowInstanceStatus.COMPLETED, status: "completed", completed_at: new Date() } });
        const document = await tx.documents.findUniqueOrThrow({
          where: { id: task.workflow_instance.document_id },
          select: { sign_request_id: true, signed_file_path: true, hash: true, artifact_metadata: true },
        });
        if (document.sign_request_id) {
          if (document.signed_file_path && document.hash) {
            const artifactMetadata = document.artifact_metadata && typeof document.artifact_metadata === "object" && !Array.isArray(document.artifact_metadata)
              ? document.artifact_metadata as Prisma.JsonObject
              : null;
            if (artifactMetadata?.origin === "usb_token_pades") {
              await workflowStateService.transitionUsbTokenSigningPair(tx, {
                documentId: task.workflow_instance.document_id,
                signRequestId: document.sign_request_id,
                documentStatus: "completed",
                signRequestStatus: "completed",
                signedFilePath: document.signed_file_path,
                hash: document.hash,
                artifactMetadata,
              });
            } else {
              await workflowStateService.transitionSigningPair(tx, {
                documentId: task.workflow_instance.document_id,
                signRequestId: document.sign_request_id,
                documentStatus: "completed",
                signRequestStatus: "completed",
              });
            }
          } else {
            await tx.documents.update({ where: { id: task.workflow_instance.document_id }, data: { status: "generating_artifact" } });
            await tx.sign_requests.update({ where: { id: document.sign_request_id }, data: { status: "generating_artifact" } });
            await tx.outbox_events.createMany({
              data: [{
                tenant_id: tenantId,
                aggregate_type: "sign_request",
                aggregate_id: String(document.sign_request_id),
                event_type: "SIGNED_ARTIFACT_REQUESTED",
                payload: { sign_request_id: document.sign_request_id, document_id: task.workflow_instance.document_id, workflow_instance_id: task.workflow_instance_id },
                deduplication_key: `signed-artifact:runtime:${task.workflow_instance_id}`,
              }],
              skipDuplicates: true,
            });
          }
        }
      }
      return tx.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
  }

  async rejectTask(taskId: number, tenantId: number, reason: string) {
    return prisma.$transaction((tx) => this.rejectTaskInTransaction(tx, taskId, tenantId, reason));
  }

  async rejectTaskInTransaction(tx: RuntimeDb, taskId: number, tenantId: number, reason: string) {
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
      const result = await tx.workflow_instances.updateMany({ where: { id: instanceId, tenant_id: tenantId, runtime_status: WorkflowInstanceStatus.ACTIVE }, data: { runtime_status: WorkflowInstanceStatus.CANCELLED, status: "cancelled", cancelled_at: new Date() } });
      if (result.count === 0) return tx.workflow_instances.findFirst({ where: { id: instanceId, tenant_id: tenantId } });
      await tx.workflow_tasks.updateMany({ where: { workflow_instance_id: instanceId, tenant_id: tenantId, status: { in: [WorkflowTaskStatus.PENDING, WorkflowTaskStatus.ACTIVE] } }, data: { status: WorkflowTaskStatus.CANCELLED, cancelled_at: new Date() } });
      await tx.workflow_instance_steps.updateMany({ where: { workflow_instance_id: instanceId, tenant_id: tenantId, status: { in: [WorkflowInstanceStepStatus.PENDING, WorkflowInstanceStepStatus.ACTIVE] } }, data: { status: WorkflowInstanceStepStatus.CANCELLED } });
      return tx.workflow_instances.findUnique({ where: { id: instanceId } });
  }
}

export const workflowRuntimeService = new WorkflowRuntimeService();
