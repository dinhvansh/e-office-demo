import { inspectAttachments } from "../documents/uploadPolicy";
import { Prisma, WorkflowStepType } from "@prisma/client";
import * as crypto from "crypto";
import { prisma } from "../../config/prisma";
import { storageService } from "../../core/storage/storage.service";
import { readStoredFile } from "../../core/storage/fileStorage";
import { ApiError } from "../../core/errors/api-error";
import { auditService } from "../audit/audit.service";
import { documentsRepository } from "../documents/documents.repository";
import { licenseService } from "../licenses/license.service";
import { signersRepository } from "../signers/signers.repository";
import { signRequestsRepository } from "./signRequests.repository";
import { signRequestFieldsService } from "./signRequestFields.service";
import { notificationsService } from "../notifications/notifications.service";
import { NotificationType } from "../notifications/notifications.types";
import { authorizationService } from "../authorization/authorization.service";
import { documentWorkflowOrchestratorService } from "../documents/documentWorkflowOrchestrator.service";
import { canSignerActInOrder } from "./signingOrder.policy";
import { workflowStateService } from "../workflows/workflowState.service";
import { buildSignRequestFlowHints, canSendSignRequestStatus, isEditableSignRequestStatus } from "./signRequestFlow.policy";
import { signRequestQueriesService } from "./signRequestQueries.service";
import type { SignRequestFlowSigner } from "./signRequestFlow.policy";
import { signingProgressService } from "./signingProgress.service";
import { signRequestQueryService } from "./signRequestQuery.service";
import { signRequestDraftService, type CreateDraftSignRequestInput } from "./signRequestDraft.service";
import { signerManagementService } from "./signerManagement.service";
import { signRequestLifecycleService } from "./signRequestLifecycle.service";
import { internalSigningCommandService } from "./internalSigningCommand.service";
import { DEFAULT_SIGNATURE_APPEARANCE, type SignatureAppearanceConfig } from "./signatureAppearance";
import { documentsService } from "../documents/documents.service";
import bcrypt from "bcrypt";
import { findStaleManualDuplicateIds } from "./signerIdentity.policy";
import { workflowRuntimeService } from "../workflows/workflowRuntime.service";
import { outboxDeliveryService } from "../outbox/outboxDelivery.service";
import { createBlockStep } from "../workflows/workflowBlockPersistence";

export interface SignerInput {
  email: string;
  name: string;
  role?: string;
  position_data?: Record<string, unknown>;
}

export interface CreateSignRequestInput {
  document_id: number;
  title?: string;
  message?: string;
  workflow_type?: string;
  deadline?: Date | null;
  signers: SignerInput[];
}

type DraftWorkflowAssignment =
  | { assignment_type: "USER"; user_id: number }
  | { assignment_type: "EXTERNAL_PLACEHOLDER"; role_label?: string | null; quantity?: number | null };

type DraftWorkflowStep = {
  step_name: string;
  step_type: WorkflowStepType;
  assignments: DraftWorkflowAssignment[];
  due_in_days?: number;
  order?: number;
};

class SignRequestsService {
  private isEditableStatus(status: string | null | undefined) {
    return isEditableSignRequestStatus(status);
  }

  private ensureEditableStatus(status: string | null | undefined) {
    if (!this.isEditableStatus(status)) {
      throw ApiError.badRequest(
        "Cannot edit sign request after sign request is sent",
        "SIGN_REQUEST_EDIT_DENIED"
      );
    }
  }

  private async findInternalSignerForUser(signRequestId: number, userId: number) {
    const currentUser = await prisma.users.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });

    if (!currentUser?.email) {
      throw ApiError.notFound("User not found", "USER_NOT_FOUND");
    }

    const candidateSigners = await prisma.signers.findMany({
      where: {
        sign_request_id: signRequestId,
        is_internal: true,
        OR: [
          { user_id: currentUser.id },
          { email: currentUser.email },
        ],
      },
    });
    const signer = candidateSigners.find((candidate) =>
      candidate.workflow_task_id !== null && !['signed', 'completed', 'rejected'].includes(candidate.status)
    ) ?? candidateSigners.find((candidate) => !['signed', 'completed', 'rejected'].includes(candidate.status));

    if (!signer) {
      throw ApiError.notFound(
        "Bạn không phải là người ký của tài liệu này",
        "SIGNER_NOT_FOUND"
      );
    }

    return signer;
  }

  private async ensureCanManageSignRequest(signRequestId: number, tenantId: number, userId: number) {
    const signRequest = await this.getSignRequest(signRequestId, tenantId);
    const decision = await authorizationService.canAccessDocument(
      userId,
      tenantId,
      signRequest.document_id,
      "edit"
    );
    if (!decision.allowed) {
      throw ApiError.forbidden("Permission denied to manage sign request", "SIGN_REQUEST_EDIT_DENIED");
    }
    return signRequest;
  }

  private buildFlowHints(signRequest: { status?: string | null; signers?: SignRequestFlowSigner[] | null }) {
    return buildSignRequestFlowHints(signRequest.status, signRequest.signers ?? []);
  }

  async listSignRequests(tenantId: number, userId: number) {
    return signRequestQueryService.listSignRequests(tenantId, userId);
  }

  /**
   * Get single sign request by ID
   */
  async getSignRequest(id: number, tenantId: number, userId?: number) {
    return signRequestQueriesService.getSignRequest(id, tenantId, userId);
  }

  async listComments(signRequestId: number, tenantId: number, userId: number) {
    const request = await this.getSignRequest(signRequestId, tenantId, userId);

    const comments = await prisma.sign_request_comments.findMany({
      where: {
        tenant_id: tenantId,
        sign_request_id: signRequestId,
      },
      include: {
        user: {
          select: {
            id: true,
            full_name: true,
            email: true,
          },
        },
        attachments: { include: { uploader: { select: { id: true, full_name: true, email: true } }, document: { select: { owner_id: true } } } },
      },
      orderBy: { created_at: "asc" },
    });
    const final = ["completed", "cancelled", "rejected"].includes((request.status || "").toLowerCase());
    return Promise.all(comments.map(async (comment) => ({
      ...comment,
      can_withdraw: !final && !comment.deleted_at && comment.user_id === userId && Date.now() - comment.created_at.getTime() <= 15 * 60 * 1000,
      attachments: await Promise.all(comment.attachments.map(async (attachment) => ({ ...attachment, can_withdraw: await documentsService.canWithdrawAttachment(attachment, request.document_id, tenantId, userId) }))),
    })));
  }

  async addComment(signRequestId: number, tenantId: number, userId: number, body: string, attachments: Array<{ file_name: string; file_base64: string; file_type?: string }> = []) {
    const content = body.trim();
    if (!content) {
      throw ApiError.badRequest("Comment is required", "COMMENT_REQUIRED");
    }
    if (content.length > 2000) {
      throw ApiError.badRequest("Comment must be 2000 characters or less", "COMMENT_TOO_LONG");
    }

    const signRequest = await this.getSignRequest(signRequestId, tenantId);
    if (["completed", "cancelled", "rejected"].includes((signRequest.status || "").toLowerCase())) {
      throw ApiError.forbidden("Completed sign requests are read-only", "SIGN_REQUEST_READ_ONLY");
    }

    if (attachments.length) {
      const capabilities = await documentsService.getAttachmentCapabilities(signRequest.document_id, tenantId, userId);
      if (!capabilities.can_upload) throw ApiError.forbidden("Attachment upload denied", "DOCUMENT_ATTACHMENT_DENIED");
      await inspectAttachments(attachments);
    }
    const comment = await prisma.sign_request_comments.create({
      data: {
        tenant_id: tenantId,
        sign_request_id: signRequestId,
        user_id: userId,
        body: content,
      },
      include: {
        user: {
          select: {
            id: true,
            full_name: true,
            email: true,
          },
        },
      },
    });

    await auditService.record({
      tenantId,
      documentId: signRequest.document_id,
      event: "sign_request.comment_added",
      userId,
    });

    const document = await prisma.documents.findFirst({
      where: { id: signRequest.document_id, tenant_id: tenantId },
      select: {
        owner_id: true,
        title: true,
        original_file_name: true,
      },
    });

    if (document?.owner_id && document.owner_id !== userId) {
      const commenter = comment.user?.full_name || comment.user?.email || "Người dùng";
      await notificationsService.createNotification({
        tenantId,
        userId: document.owner_id,
        type: NotificationType.DOCUMENT_COMMENTED,
        title: "Có bình luận mới trong luồng ký",
        message: `${commenter} đã bình luận trên tài liệu "${document.title || document.original_file_name || "Untitled"}"`,
        link: `/documents/${signRequest.document_id}/flow#discussion`,
      });
    }

    for (const attachment of attachments) {
      await documentsService.addAttachment(signRequest.document_id, tenantId, userId, {
        ...attachment,
        attachment_kind: "COMMENT_ATTACHMENT",
        comment_id: comment.id,
      });
    }
    return prisma.sign_request_comments.findUniqueOrThrow({
      where: { id: comment.id },
      include: { user: { select: { id: true, full_name: true, email: true } }, attachments: { include: { uploader: { select: { id: true, full_name: true, email: true } } } } },
    });
  }

  private async getEditableComment(signRequestId: number, commentId: number, tenantId: number, userId: number) {
    const [request, comment] = await Promise.all([
      this.getSignRequest(signRequestId, tenantId, userId),
      prisma.sign_request_comments.findFirst({ where: { id: commentId, sign_request_id: signRequestId, tenant_id: tenantId } }),
    ]);
    if (!comment) throw ApiError.notFound("Comment not found", "COMMENT_NOT_FOUND");
    if (comment.user_id !== userId) throw ApiError.forbidden("You can only change your own comment", "COMMENT_OWNER_REQUIRED");
    if (comment.deleted_at) throw ApiError.conflict("Comment has already been deleted", "COMMENT_DELETED");
    if (["completed", "cancelled", "rejected"].includes((request.status || "").toLowerCase())) throw ApiError.forbidden("Comments are locked for this request state", "COMMENT_LOCKED");
    if (Date.now() - comment.created_at.getTime() > 15 * 60 * 1000) throw ApiError.forbidden("Comments can only be changed within 15 minutes", "COMMENT_EDIT_WINDOW_EXPIRED");
    return { request, comment };
  }

  async editComment(signRequestId: number, commentId: number, tenantId: number, userId: number, body: string) {
    const content = body.trim(); if (!content || content.length > 2000) throw ApiError.badRequest("Comment must be 1-2000 characters", "COMMENT_INVALID");
    const { request } = await this.getEditableComment(signRequestId, commentId, tenantId, userId);
    const comment = await prisma.sign_request_comments.update({ where: { id: commentId }, data: { body: content, edited_at: new Date() }, include: { user: { select: { id: true, full_name: true, email: true } }, attachments: { include: { uploader: { select: { id: true, full_name: true, email: true } } } } } });
    await auditService.record({ tenantId, documentId: request.document_id, event: "sign_request.comment_edited", userId });
    return comment;
  }

  async deleteComment(signRequestId: number, commentId: number, tenantId: number, userId: number) {
    const { request } = await this.getEditableComment(signRequestId, commentId, tenantId, userId);
    const comment = await prisma.sign_request_comments.update({ where: { id: commentId }, data: { deleted_at: new Date(), deleted_by: userId }, include: { user: { select: { id: true, full_name: true, email: true } }, attachments: { include: { uploader: { select: { id: true, full_name: true, email: true } } } } } });
    await auditService.record({ tenantId, documentId: request.document_id, event: "sign_request.comment_deleted", userId });
    return comment;
  }

  /**
   * Get sign requests created by the current user with pagination
   */
  async getMySignRequests(
    userId: number,
    tenantId: number,
    status?: string,
    page: number = 1,
    limit: number = 10,
    filters?: {
      search?: string;
      stepType?: WorkflowStepType;
      documentTypeId?: number;
      createdFrom?: Date;
      createdTo?: Date;
    },
  ) {
    return signRequestQueryService.getMySignRequests(userId, tenantId, status, page, limit, filters);
  }

  /**
   * Create draft sign request (auto-created by system)
   */
  async createDraftSignRequest(data: CreateDraftSignRequestInput) {
    return signRequestDraftService.createDraftSignRequest(data);
  }

  async createSignRequest(tenantId: number, userId: number, input: CreateSignRequestInput) {
    await licenseService.ensureLicenseForTenant(tenantId);
    const document = await documentsRepository.findById(input.document_id, tenantId);
    if (!document) {
      throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    }

    let signerRows: Prisma.signersCreateManyInput[] = [];
    if (input.signers?.length) {
      // Check which signers are internal users
      const signerEmails = input.signers.map(s => s.email);
      const internalUsers = await prisma.users.findMany({
        where: {
          tenant_id: tenantId,
          email: { in: signerEmails },
          status: 'active'
        },
        select: { id: true, email: true } // ✅ Get user ID
      });
      const internalUserMap = new Map(internalUsers.map(u => [u.email, u.id]));

      signerRows = input.signers.map((signer) => ({
          sign_request_id: 0,
          email: signer.email,
          name: signer.name,
          role: signer.role || 'signer', // ✅ Default to 'signer' if not specified
          status: "pending",
          is_internal: internalUserMap.has(signer.email), // ✅ Set based on user existence
          user_id: internalUserMap.get(signer.email) || null, // ✅ Set user_id for internal users
          position_data: signer.position_data ? (signer.position_data as Prisma.InputJsonValue) : undefined,
        }));
    }

    const signRequest = await prisma.$transaction(async (tx) => {
      const created = await tx.sign_requests.create({
        data: {
          tenant_id: tenantId,
          document_id: document.id,
          title: input.title,
          message: input.message,
          workflow_type: input.workflow_type ?? "sequential",
          status: "draft",
          deadline: input.deadline ?? null,
        },
      });
      if (signerRows.length) {
        await tx.signers.createMany({
          data: signerRows.map((signer) => ({ ...signer, sign_request_id: created.id })),
        });
      }
      await tx.audit_logs.create({
        data: { document_id: document.id, event: "sign.started", user_id: userId },
      });
      await tx.outbox_events.create({
        data: {
          tenant_id: tenantId,
          aggregate_type: "sign_request",
          aggregate_id: String(created.id),
          event_type: "SIGN_REQUEST_CREATED",
          payload: { sign_request_id: created.id, document_id: document.id },
          deduplication_key: `sign-request-created:${created.id}`,
        },
      });
      return created;
    });
    return this.getSignRequest(signRequest.id, tenantId);
  }

  /**
   * Auto-create internal signers from workflow template
   * Only creates signers for Runtime V2 signing step types.
   */
  async createInternalSignersFromWorkflow(
    signRequestId: number,
    workflowId: number,
  ): Promise<void> {
    // Runtime V2 signing steps only.
    const workflowSteps = await prisma.workflow_steps.findMany({
      where: {
        workflow_id: workflowId,
        step_type: { in: [WorkflowStepType.INTERNAL_ELECTRONIC_SIGN, WorkflowStepType.USB_TOKEN_SIGN] },
      },
      include: { assignments: true },
      orderBy: {
        step_order: 'asc'
      }
    });

    if (workflowSteps.length === 0) {
      return; // No internal signers in workflow
    }

    // Create signers for each step
    for (const step of workflowSteps) {
      let userId: number | null = null;
      let email = '';
      let name = '';

      // Resolve the typed assignment selected by the template.
      const assignment = step.assignments.find((item) => item.assignment_type === 'USER');
      if (assignment?.user_id) {
        const user = await prisma.users.findUnique({
          where: { id: assignment.user_id },
          select: { id: true, email: true, full_name: true, status: true }
        });
        if (user && user.status === 'active') {
          userId = user.id;
          email = user.email;
          name = user.full_name || user.email;
        }
      } else if (step.assignments.find((item) => item.assignment_type === 'DEPARTMENT')?.department_id) {
        // Get department manager
        const dept = await prisma.departments.findUnique({
          where: { id: step.assignments.find((item) => item.assignment_type === 'DEPARTMENT')!.department_id! },
          include: { 
            manager: { 
              select: { id: true, email: true, full_name: true, status: true } 
            } 
          }
        });
        if (dept?.manager && dept.manager.status === 'active') {
          userId = dept.manager.id;
          email = dept.manager.email;
          name = dept.manager.full_name || dept.manager.email;
        }
      }
      // Note: 'manager' type cannot be determined at workflow config time
      // It requires document owner context, so skip for now

      // Create signer if user found
      if (userId && email) {
        const signerData: Prisma.signersCreateInput = {
          sign_request: { connect: { id: signRequestId } },
          email,
          name,
          role: 'signer',
          signing_order: step.step_order,
          status: 'pending',
          is_internal: true,
          signing_method: step.step_type === WorkflowStepType.USB_TOKEN_SIGN ? "usb_token" : "electronic",
          user: { connect: { id: userId } }
        };

        await signersRepository.create(signerData);
      }
    }
  }





  async addSigner(
    signRequestId: number,
    tenantId: number,
    userId: number,
    signerData: SignerInput & { signing_order?: number }
  ) {
    const signRequest = await this.ensureCanManageSignRequest(signRequestId, tenantId, userId);
    this.ensureEditableStatus(signRequest.status);
    return signerManagementService.createDraftSigner(signRequestId, tenantId, signerData);
  }

  async sendSignRequest(id: number, tenantId: number, userId: number) {
    const signRequest = await this.ensureCanManageSignRequest(id, tenantId, userId);

    this.ensureSendableStatus(signRequest.status || "");
    await documentWorkflowOrchestratorService.validateDraftRequirements(id, tenantId);
    await this.validateSignFieldsIfNeeded(id, tenantId);

    if (["rejected", "cancelled"].includes(signRequest.status)) {
      await this.prepareResubmission(id, tenantId, userId);
    }

    if (["draft", "rejected", "cancelled"].includes(signRequest.status)) {
      const runtime = await documentWorkflowOrchestratorService.beginRuntimeFlow(id, tenantId, userId);

      if (runtime.phase === "approval") {
        await auditService.record({
          tenantId,
          documentId: signRequest.document_id,
          event: "sign.submitted_for_approval",
          userId,
        });
        return this.getSignRequestWithFlowHints(id, tenantId);
      }

      await this.dispatchPendingSigners(id, tenantId, userId, true);
      return this.getSignRequestWithFlowHints(id, tenantId);
    }

    if (signRequest.status === "pending_approval") {
      return this.getSignRequestWithFlowHints(id, tenantId);
    }

    await this.dispatchPendingSigners(id, tenantId, userId, false);
    return this.getSignRequestWithFlowHints(id, tenantId);
  }

  async dispatchPendingSigners(
    signRequestId: number,
    tenantId: number,
    userId: number,
    fromDraft: boolean
  ) {
    void fromDraft;
    const signRequest = await this.getSignRequest(signRequestId, tenantId);
    await this.generateSignerTokens(signRequestId);

    const signersWithTokens = await signersRepository.findBySignRequest(signRequestId);
    if (signersWithTokens.some((signer) => signer.status === "waiting_approval")) {
      return;
    }

    await this.notifyPendingSigners(signRequest, signersWithTokens, tenantId, userId);

    await auditService.record({
      tenantId,
      documentId: signRequest.document_id,
      event: "sign.sent",
      userId,
    });
  }

  /**
   * Runs only after Runtime V2 committed a signing-step activation.  It creates
   * an immutable external link and queues delivery through the outbox; retrying
   * the activation event therefore cannot replace a link or send a duplicate.
   */
  async dispatchRuntimeActivatedSigners(signRequestId: number, tenantId: number) {
    await prisma.$transaction(async (tx) => {
      const signRequest = await tx.sign_requests.findFirst({
        where: { id: signRequestId, tenant_id: tenantId },
        include: { document: { select: { title: true, document_number: true } } },
      });
      if (!signRequest) throw ApiError.notFound("Sign request not found", "SIGN_REQUEST_NOT_FOUND");
      const signers = await tx.signers.findMany({
        where: { sign_request_id: signRequestId, status: "pending", workflow_task: { status: "ACTIVE" } },
      });
      const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
      for (const signer of signers) {
        if (signer.is_internal) continue;
        const signingToken = signer.signing_token || crypto.randomBytes(32).toString("hex");
        if (!signer.signing_token) await tx.signers.update({ where: { id: signer.id }, data: { signing_token: signingToken } });
        await outboxDeliveryService.enqueueEmail(tx, {
          tenantId,
          aggregateType: "signer",
          aggregateId: signer.id,
          template: "sign_request",
          data: {
            tenantId,
            recipientEmail: signer.email,
            recipientName: signer.name,
            documentTitle: signRequest.title || signRequest.document?.title || "Document",
            documentNumber: signRequest.document?.document_number || undefined,
            senderName: "System",
            message: signRequest.message,
            signUrl: `${frontendUrl}/sign/${signingToken}`,
          },
          deduplicationKey: `runtime-sign-request:${signer.id}`,
        });
      }
      if (signers.length > 0) await tx.outbox_events.createMany({
        data: signers.map((signer) => ({
          tenant_id: tenantId,
          aggregate_type: "signer",
          aggregate_id: String(signer.id),
          event_type: "SIGNER_ACTIVATED",
          payload: {
            sign_request_id: signRequestId,
            signer_id: signer.id,
            workflow_task_id: signer.workflow_task_id,
            signing_order: signer.signing_order,
            is_internal: signer.is_internal,
          },
          deduplication_key: `signer-activated:${signRequestId}:${signer.id}`,
        })),
        skipDuplicates: true,
      });
    });
  }

  async remindPendingParticipants(id: number, tenantId: number, userId: number) {
    const signRequest = await this.ensureCanManageSignRequest(id, tenantId, userId);
    const { emailService } = await import("../common/email.service");
    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";

    let approvalsReminded = 0;
    let internalSignersReminded = 0;
    let externalSignersReminded = 0;

    if (signRequest.document_id) {
      const loadedDocument = await prisma.documents.findUnique({
        where: { id: signRequest.document_id },
        include: {
          workflow_instances: {
            where: { status: 'in_progress' },
            orderBy: { run_number: 'desc' },
            take: 1,
            include: {
              workflow: true,
              current_step: true,
            },
          },
          owner: {
            select: { full_name: true, email: true },
          },
        },
      });

      const activeWorkflowInstance = loadedDocument?.workflow_instances[0] || null;
      const document = loadedDocument ? { ...loadedDocument, workflow_instance: activeWorkflowInstance } : null;
      const currentStepId = activeWorkflowInstance?.current_step_id || null;
      if (currentStepId) {
        const pendingApprovals = await prisma.document_approvals.findMany({
          where: {
            document_id: signRequest.document_id,
            workflow_instance_id: activeWorkflowInstance!.id,
            workflow_step_id: currentStepId,
            action: "pending",
          },
          include: {
            approver: {
              select: { id: true, email: true, full_name: true },
            },
            workflow_step: {
              select: { step_name: true, step_order: true },
            },
          },
        });

        const approvalUrl = `${frontendUrl}/approvals`;

        for (const approval of pendingApprovals) {
          await notificationsService.createNotification({
            tenantId,
            userId: approval.approver.id,
            type: NotificationType.APPROVAL_REQUEST,
            title: "Nhắc phê duyệt tài liệu",
            message: `Tài liệu "${signRequest.title || document?.title || "Document"}" đang chờ bạn phê duyệt`,
            link: "/approvals?filter=pending",
          }).catch((error) => console.error("Failed to create approval reminder notification:", error));

          await emailService.sendApprovalRequestNotification({
            tenantId,
            recipientEmail: approval.approver.email,
            recipientName: approval.approver.full_name || approval.approver.email,
            documentTitle: signRequest.title || document?.title || "Untitled",
            documentNumber: document?.document_number || "",
            submitterName: document?.owner?.full_name || document?.owner?.email || "System",
            workflowName: document?.workflow_instance?.workflow?.name || "Workflow",
            stepName: approval.workflow_step.step_name || `Bước ${approval.workflow_step.step_order}`,
            dueDate: approval.due_date || undefined,
            approvalUrl,
            comment: "Đây là email nhắc nhở phê duyệt từ người gửi.",
          }).catch((error) => console.error("Failed to send approval reminder email:", error));

          approvalsReminded += 1;
        }
      }
    }

    const sender = await prisma.users.findUnique({
      where: { id: userId },
      select: { full_name: true, email: true },
    });

    const signers = await signersRepository.findBySignRequest(id);
    const pendingSigners = signers.filter((signer) => signer.status === "pending" || signer.status === "otp_sent");

    for (const signer of pendingSigners) {
      if (signer.is_internal && signer.user_id) {
        await notificationsService.createNotification({
          tenantId,
          userId: signer.user_id,
          type: NotificationType.SIGN_REQUEST,
          title: "Nhắc ký tài liệu",
          message: `Tài liệu "${signRequest.title || signRequest.document?.title || "Document"}" vẫn đang chờ bạn ký`,
          link: `/sign-requests/${id}/internal-sign`,
        }).catch((error) => console.error("Failed to create signer reminder notification:", error));

        internalSignersReminded += 1;
        continue;
      }

      if (!signer.is_internal && signer.email) {
        let signingToken = signer.signing_token;
        if (!signingToken) {
          signingToken = crypto.randomBytes(32).toString("hex");
          await signersRepository.update(signer.id, { signing_token: signingToken });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const otpHash = await bcrypt.hash(otp, 10);
        const otpExpire = new Date(Date.now() + 10 * 60 * 1000);
        const signUrl = `${frontendUrl}/sign/${signingToken}`;        try {
          await emailService.sendSignRequestWithOTP({
            tenantId,
            recipientEmail: signer.email,
            recipientName: signer.name,
            documentTitle: signRequest.title || signRequest.document?.title || "Document",
            documentNumber: signRequest.document?.document_number,
            senderName: sender?.full_name || sender?.email || "System",
            signUrl,
            otp,
            expiryMinutes: 10,
          });

          await signersRepository.update(signer.id, {
            otp: otpHash,
            otp_expire: otpExpire,
            otp_sent_at: new Date(),
            otp_verified_at: null,
            otp_attempt_count: 0,
            status: "otp_sent",
          });

          externalSignersReminded += 1;
        } catch (error: unknown) {
          console.error(
            `Failed to send signer reminder email to ${signer.email}:`,
            error instanceof Error ? error.message : error,
          );
        }
      }
    }

    await auditService.record({
      tenantId,
      documentId: signRequest.document_id,
      event: "sign.reminded",
      userId,
    });

    return {
      reminded: true,
      approvals_reminded: approvalsReminded,
      internal_signers_reminded: internalSignersReminded,
      external_signers_reminded: externalSignersReminded,
      total_reminded: approvalsReminded + internalSignersReminded + externalSignersReminded,
    };
  }

  private async getShareableExternalSigner(signRequestId: number, signerId: number, tenantId: number, userId: number) {
    const signRequest = await this.ensureCanManageSignRequest(signRequestId, tenantId, userId);
    const signer = await prisma.signers.findFirst({
      where: { id: signerId, sign_request_id: signRequestId, sign_request: { tenant_id: tenantId } },
      include: { workflow_task: { select: { status: true } } },
    });
    if (!signer) throw ApiError.notFound("Signer not found", "SIGNER_NOT_FOUND");
    if (signer.is_internal) throw ApiError.badRequest("Signing links are only available for external signers", "SIGNER_NOT_EXTERNAL");
    if (!["pending", "otp_sent"].includes(signer.status || "")) {
      throw ApiError.conflict("External signer is not currently waiting to sign", "SIGNER_LINK_NOT_ACTIVE");
    }
    if (signer.workflow_task_id && signer.workflow_task?.status !== "ACTIVE") {
      throw ApiError.conflict("External signer has not reached the active workflow step", "SIGNER_TASK_NOT_ACTIVE");
    }
    return { signRequest, signer };
  }

  async getExternalSignerLink(signRequestId: number, signerId: number, tenantId: number, userId: number) {
    const { signRequest, signer } = await this.getShareableExternalSigner(signRequestId, signerId, tenantId, userId);
    const signingToken = signer.signing_token || crypto.randomBytes(32).toString("hex");
    await prisma.$transaction(async (tx) => {
      if (!signer.signing_token) {
        await tx.signers.updateMany({
          where: { id: signer.id, sign_request_id: signRequestId, sign_request: { tenant_id: tenantId } },
          data: { signing_token: signingToken },
        });
      }
      await tx.audit_logs.create({
        data: {
          document_id: signRequest.document_id,
          event: "sign.external_link_accessed",
          user_id: userId,
          metadata: { signer_id: signer.id, actor_name: signer.name, actor_email: signer.email },
        },
      });
    });
    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
    return { signer_id: signer.id, sign_url: `${frontendUrl}/sign/${signingToken}` };
  }

  async resendExternalSignerInvitation(signRequestId: number, signerId: number, tenantId: number, userId: number) {
    const { signRequest, signer } = await this.getShareableExternalSigner(signRequestId, signerId, tenantId, userId);
    if (!signer.email) throw ApiError.badRequest("External signer email is required", "SIGNER_EMAIL_REQUIRED");
    const cooldownSince = new Date(Date.now() - 60_000);
    const recent = await prisma.outbox_events.findFirst({
      where: {
        tenant_id: tenantId,
        aggregate_type: "signer",
        aggregate_id: String(signer.id),
        event_type: "EMAIL_DELIVERY_REQUESTED",
        deduplication_key: { startsWith: `manual-sign-invite:${signer.id}:` },
        created_at: { gte: cooldownSince },
      },
      select: { id: true },
    });
    if (recent) throw ApiError.conflict("Please wait before resending the signing invitation", "SIGNER_INVITE_COOLDOWN");

    const signingToken = signer.signing_token || crypto.randomBytes(32).toString("hex");
    const sender = await prisma.users.findFirst({ where: { id: userId, tenant_id: tenantId }, select: { full_name: true, email: true } });
    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
    const bucket = Math.floor(Date.now() / 60_000);
    await prisma.$transaction(async (tx) => {
      if (!signer.signing_token) {
        await tx.signers.updateMany({
          where: { id: signer.id, sign_request_id: signRequestId, sign_request: { tenant_id: tenantId } },
          data: { signing_token: signingToken },
        });
      }
      await outboxDeliveryService.enqueueEmail(tx, {
        tenantId,
        aggregateType: "signer",
        aggregateId: signer.id,
        template: "sign_request",
        data: {
          tenantId,
          recipientEmail: signer.email,
          recipientName: signer.name,
          documentTitle: signRequest.title || signRequest.document?.title || "Document",
          documentNumber: signRequest.document?.document_number || undefined,
          senderName: sender?.full_name || sender?.email || "System",
          message: signRequest.message,
          signUrl: `${frontendUrl}/sign/${signingToken}`,
        },
        deduplicationKey: `manual-sign-invite:${signer.id}:${bucket}`,
      });
      await tx.audit_logs.create({
        data: {
          document_id: signRequest.document_id,
          event: "sign.external_invite_resent",
          user_id: userId,
          metadata: { signer_id: signer.id, actor_name: signer.name, actor_email: signer.email },
        },
      });
    });
    return { queued: true, signer_id: signer.id };
  }

  private async getSignRequestWithFlowHints(id: number, tenantId: number) {
    return signRequestQueriesService.getSignRequestWithFlowHints(id, tenantId);
  }

  private ensureSendableStatus(status: string) {
    if (!canSendSignRequestStatus(status)) {
      throw ApiError.badRequest(
        `Cannot send sign request with status: ${status}`,
        "SIGN_REQUEST_INVALID_STATUS"
      );
    }
  }

  private async prepareResubmission(signRequestId: number, tenantId: number, userId: number) {
    const signRequest = await this.getSignRequest(signRequestId, tenantId);
    if (!['rejected', 'cancelled'].includes(signRequest.status)) {
      return;
    }

    await prisma.sign_request_comments.create({
      data: {
        tenant_id: tenantId,
        sign_request_id: signRequestId,
        user_id: userId,
        body: "Gửi lại luồng ký sau khi bị từ chối",
      },
    });

    // Keep the historical runtime and its approval rows immutable. A new,
    // numbered runtime is created by submitForApproval during this resubmission.
    await prisma.workflow_instances.updateMany({
      where: { document_id: signRequest.document_id, status: 'in_progress' },
      data: {
        status: signRequest.status === 'cancelled' ? 'cancelled' : 'rejected',
        completed_at: new Date(),
      },
    });

    const signers = await signersRepository.findBySignRequest(signRequestId);
    for (const signer of signers) {
      await signersRepository.update(signer.id, {
        workflow_task: { disconnect: true },
        status: "draft",
        signed_at: null,
        signature_data: null,
        signature_type: null,
        ip_address: null,
        user_agent: null,
        otp: null,
        otp_expire: null,
        otp_sent_at: null,
        otp_verified_at: null,
        otp_attempt_count: 0,
        signing_token: null,
      });
    }

    await prisma.sign_requests.update({
      where: { id: signRequestId, tenant_id: tenantId },
      data: {
        status: "draft",
      },
    });

    await prisma.documents.update({
      where: { id: signRequest.document_id },
      data: {
        status: "draft",
        signed_file_path: null,
      },
    });
  }

  private async validateSignFieldsIfNeeded(signRequestId: number, tenantId: number) {
    const usbSigners = await prisma.signers.findMany({
      where: {
        sign_request_id: signRequestId,
        signing_method: 'usb_token',
        sign_request: { tenant_id: tenantId },
      },
      select: { id: true, name: true, email: true },
    });
    for (const signer of usbSigners) {
      const signatureFieldCount = await prisma.sign_request_fields.count({
        where: {
          sign_request_id: signRequestId,
          assigned_signer_id: signer.id,
          type: 'signature',
        },
      });
      if (signatureFieldCount !== 1) {
        throw ApiError.badRequest(
          `${signer.name || signer.email || `Signer #${signer.id}`} requires exactly one USB Token signature field`,
          'USB_TOKEN_FIELD_CONFIGURATION_REQUIRED',
        );
      }
    }
    const fieldCount = await signRequestsRepository.countFields(signRequestId);
    if (fieldCount === 0) return;

    const validation = await signRequestFieldsService.validateFieldsBeforeSend(signRequestId);
    if (!validation.valid) {
      throw ApiError.badRequest(validation.message || "Field validation failed");
    }
  }

  private async generateSignerTokens(signRequestId: number) {
    const signers = await signersRepository.findBySignRequest(signRequestId);
    for (const signer of signers) {
      if (!signer.signing_token) {
        const token = crypto.randomBytes(32).toString("hex");
        await signersRepository.update(signer.id, { signing_token: token });
      }
    }
  }

  private async notifyPendingSigners(
    signRequest: {
      id: number;
      title: string | null;
      message: string | null;
      document?: { title: string | null; document_number: string | null } | null;
    },
    signersWithTokens: Array<{
      id: number;
      status: string | null;
      is_internal: boolean;
      user_id: number | null;
      signing_token: string | null;
      email: string | null;
      name: string | null;
    }>,
    tenantId: number,
    userId: number
  ) {
    const { emailService } = await import("../common/email.service");
    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
    const pendingSigners = signersWithTokens.filter((s) => s.status === "pending");

    const sender = await prisma.users.findUnique({
      where: { id: userId },
      select: { full_name: true, email: true }
    });

    for (const signer of pendingSigners) {
      if (signer.is_internal && signer.user_id) {
        await notificationsService.createNotification({
          tenantId,
          userId: signer.user_id,
          type: NotificationType.SIGN_REQUEST,
          title: "Yeu cau ky moi",
          message: `Ban co yeu cau ky cho tai lieu "${signRequest.title || signRequest.document?.title || "Document"}"`,
          link: `/sign-requests/${signRequest.id}/internal-sign`,
        }).catch(err => console.error(`Failed to create notification for user ${signer.user_id}:`, err));
        continue;
      }

      if (!signer.is_internal && signer.signing_token) {
        const signUrl = `${frontendUrl}/sign/${signer.signing_token}`;
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const otpHash = await bcrypt.hash(otp, 10);
        const otpExpire = new Date(Date.now() + 10 * 60 * 1000);

        try {
          await emailService.sendSignRequestWithOTP({
            tenantId,
            recipientEmail: signer.email,
            recipientName: signer.name,
            documentTitle: signRequest.title || signRequest.document?.title || "Document",
            documentNumber: signRequest.document?.document_number,
            senderName: sender?.full_name || sender?.email || "System",
            message: signRequest.message,
            signUrl,
            otp,
            expiryMinutes: 10
          });

          await signersRepository.update(signer.id, {
            otp: otpHash,
            otp_expire: otpExpire,
            otp_sent_at: new Date(),
            otp_verified_at: null,
            otp_attempt_count: 0,
            status: "otp_sent"
          });
        } catch (error: unknown) {
          console.error(`Failed to send email to ${signer.email}:`, error instanceof Error ? error.message : error);
        }
      }
    }
  }

  /**
   * Cancel sign request and notify all signers
   */
  async cancelSignRequest(id: number, tenantId: number, userId: number, reason?: string) {
    const signRequest = await this.ensureCanManageSignRequest(id, tenantId, userId);
    await signRequestLifecycleService.cancel(signRequest, id, tenantId, userId, reason);

    await auditService.record({
      tenantId,
      documentId: signRequest.document_id,
      event: "sign.cancelled",
      userId,
    });

    return this.getSignRequest(id, tenantId);
  }

  /**
   * Internal user signs document (no OTP required)
   */
  async signInternal(
    signRequestId: number,
    userId: number,
    tenantId: number,
    signatureData: string | Record<string, string>,  // Support both formats
    signatureType: string,
    ipAddress: string,
    userAgent: string,
    appearance: SignatureAppearanceConfig = DEFAULT_SIGNATURE_APPEARANCE,
  ) {
    // Get sign request
    const signRequest = await this.getSignRequest(signRequestId, tenantId);

    const actor = await prisma.users.findUnique({
      where: { id: userId, tenant_id: tenantId, status: "active" },
      select: { email: true },
    });
    if (!actor) throw ApiError.forbidden("Active signer required", "SIGNER_NOT_FOUND");
    const candidateSigners = await prisma.signers.findMany({
      where: {
        sign_request_id: signRequestId, sign_request: { tenant_id: tenantId },
        is_internal: true, status: "pending",
        OR: [
          { workflow_task: { tenant_id: tenantId, sign_request_id: signRequestId, status: "ACTIVE", participant: { user_id: userId } } },
          { workflow_task_id: null, user_id: userId, sign_request: { workflow_tasks: { none: {} } } },
          { workflow_task_id: null, user_id: null, email: actor.email, sign_request: { workflow_tasks: { none: {} } } },
        ],
      },
      orderBy: [{ signing_order: "asc" }, { id: "asc" }],
    });
    const signer = candidateSigners.find(candidate => candidate.workflow_task_id != null) ?? candidateSigners[0];

    if (!signer) {
      throw ApiError.notFound(
        'Bạn không phải là người ký của tài liệu này',
        'SIGNER_NOT_FOUND'
      );
    }

    // Check if already signed
    if (signer.status === 'signed' || signer.status === 'completed') {
      throw ApiError.badRequest(
        'Bạn đã ký tài liệu này rồi',
        'ALREADY_SIGNED'
      );
    }

    // Check signing order (sequential workflow)
    if (signRequest.workflow_type === 'sequential' && signer.signing_order) {
      const allSigners = await signersRepository.findBySignRequest(signRequestId);
      if (!canSignerActInOrder(signRequest.workflow_type, signer.signing_order, allSigners)) {
        const previousSigners = allSigners.filter(s =>
          s.signing_order && s.signing_order < signer.signing_order
        );
        const pendingSigners = previousSigners.filter(s => 
          s.status !== 'signed' && s.status !== 'completed'
        );
        throw ApiError.conflict(
          `Vui lòng đợi người ký trước hoàn thành. Đang chờ: ${pendingSigners.map(s => s.name).join(', ')}`,
          'SIGNING_ORDER_VIOLATION'
        );
      }
    }

    // Handle signature data - convert to string if it's an object
    let finalSignatureData: string;
    if (typeof signatureData === 'string') {
      // Old format: single signature
      finalSignatureData = signatureData;
    } else {
      // New format: field_signatures object. The complete per-field map is
      // persisted by internalSigningCommandService in sign_request_field_values.
      // Keep the first value in the legacy column for older readers.
      const firstSignature = Object.values(signatureData)[0];
      finalSignatureData = firstSignature || '';
      
    }

    const completionConfig = signer.signing_order && signRequest.document_id
      ? await signingProgressService.getSignerStepCompletionConfig(signRequest.document_id, signer.signing_order)
      : null;

    // State changes that make a signature visible must commit together.  PDF
    // generation and notifications intentionally happen after this transaction.
    await internalSigningCommandService.persistSignature({
      signRequestId,
      tenantId,
      userId,
      signer,
      signRequest,
      completionConfig,
      signatureData,
      finalSignatureData,
      signatureType,
      ipAddress,
      userAgent,
      appearance,
    });

    // Check if all signers have signed
    const allSigners = await signersRepository.findBySignRequest(signRequestId);
    const allSigned = allSigners.every((s) => signingProgressService.isSignerStatusComplete(s.status));

    // ✅ PROGRESSIVE PDF: Generate PDF after each signature
    if (!allSigned) try {
      console.log(`[Internal Signing] Generating progressive PDF for sign request ${signRequestId}`);
      const { pdfGenerationService } = await import('./pdfGeneration.service');
      
      const signedPdfPath = await pdfGenerationService.generateProgressivePdf(signRequestId);
      const artifactBytes = await readStoredFile(storageService, signedPdfPath);
      const artifactHash = crypto.createHash("sha256").update(artifactBytes).digest("hex");
      
      await prisma.$transaction((tx) => workflowStateService.transitionSigningPair(tx, {
        tenantId: signRequest.tenant_id,
        documentId: signRequest.document_id,
        signRequestId,
        documentStatus: "in_progress",
        signRequestStatus: "in_progress",
        signedFilePath: signedPdfPath,
        hash: artifactHash,
      }));
      
      console.log(`[Internal Signing] Progressive PDF generated: ${signedPdfPath}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown artifact generation error";
      console.error(`[Internal Signing] Failed to generate progressive PDF: ${message}`);
    }

    if (allSigned) {
      try {
        const { emailService } = await import("../common/email.service");
        const documentWithOwner = await prisma.documents.findUnique({
          where: { id: signRequest.document_id },
          include: {
            owner: {
              select: {
                email: true,
                full_name: true,
              },
            },
          },
        });
        const owner = documentWithOwner?.owner;
        if (owner?.email) {
          const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
          await emailService.sendSignCompletedNotification({
            tenantId,
            recipientEmail: owner.email,
            recipientName: owner.full_name || owner.email,
            documentTitle: signRequest.title || signRequest.document?.title || "Document",
            documentNumber: signRequest.document?.document_number || undefined,
            signerName: signer.name || signer.email,
            documentUrl: `${frontendUrl}/documents/${signRequest.document_id}/flow`
          });
        }
      } catch (error) {
        console.error("Failed to send sign completed email:", error);
      }
    }

    return {
      success: true,
      message: allSigned ? 'Tất cả đã ký xong!' : 'Ký thành công!',
      all_signed: allSigned,
      signer_id: signer.id
    };
  }

  async retrySignedArtifactGeneration(signRequestId: number, tenantId: number, userId: number) {
    const signRequest = await this.ensureCanManageSignRequest(signRequestId, tenantId, userId);
    return signRequestLifecycleService.retrySignedArtifactGeneration(signRequest, signRequestId, tenantId);
  }

  // ✅ Phase 2: Get Signers
  async rejectInternal(
    signRequestId: number,
    userId: number,
    tenantId: number,
    comment: string,
    ipAddress: string,
    userAgent: string
  ) {
    const reason = comment.trim();
    if (!reason) {
      throw ApiError.badRequest("Comment is required", "COMMENT_REQUIRED");
    }

    const signRequest = await this.getSignRequest(signRequestId, tenantId);
    const signer = await this.findInternalSignerForUser(signRequestId, userId);

    if (signer.status === "signed" || signer.status === "completed") {
      throw ApiError.badRequest(
        "Bạn đã ký tài liệu này rồi",
        "ALREADY_SIGNED"
      );
    }

    if (signer.status === "rejected") {
      throw ApiError.badRequest(
        "Bạn đã từ chối tài liệu này",
        "ALREADY_REJECTED"
      );
    }

    if (signer.status !== "pending") {
      throw ApiError.badRequest(
        "Chưa đến lượt bạn xử lý tài liệu này",
        "SIGNER_NOT_ACTIVE"
      );
    }

    if (signer.workflow_task_id) {
      await prisma.$transaction(async (tx) => {
        await workflowRuntimeService.requireActiveTaskWithLock(tx, signer.workflow_task_id!, tenantId);
        const changed = await tx.signers.updateMany({
          where: { id: signer.id, sign_request_id: signRequestId, status: "pending" },
          data: {
            status: "rejected",
            signed_at: new Date(),
            ip_address: ipAddress,
            user_agent: userAgent,
            position_data: {
              ...(typeof signer.position_data === "object" && signer.position_data ? signer.position_data as Record<string, unknown> : {}),
              rejection_reason: reason,
              rejected_at: new Date().toISOString(),
            } as Prisma.InputJsonValue,
          },
        });
        if (changed.count !== 1) throw ApiError.conflict("Signer was already processed", "CONCURRENT_MODIFICATION");
        await tx.sign_request_comments.create({ data: { tenant_id: tenantId, sign_request_id: signRequestId, user_id: userId, body: `Từ chối ký: ${reason}` } });
        await workflowRuntimeService.rejectTaskInTransaction(tx, signer.workflow_task_id!, tenantId, reason);
        await tx.outbox_events.createMany({ data: [{
          tenant_id: tenantId,
          aggregate_type: "signer",
          aggregate_id: String(signer.id),
          event_type: "SIGN_DECLINED",
          payload: { sign_request_id: signRequestId, document_id: signRequest.document_id, signer_id: signer.id, actor_type: "internal_signer", reason },
          deduplication_key: `sign-declined:${signer.id}`,
        }], skipDuplicates: true });
      });
      await auditService.record({ tenantId, documentId: signRequest.document_id, event: "sign.rejected", userId, ip: ipAddress, ua: userAgent });
      return { success: true, message: "Đã từ chối ký tài liệu", status: "rejected" };
    }

    await signersRepository.update(signer.id, {
      status: "rejected",
      signed_at: new Date(),
      ip_address: ipAddress,
      user_agent: userAgent,
      position_data: {
        ...(typeof signer.position_data === "object" && signer.position_data ? signer.position_data as Record<string, unknown> : {}),
        rejection_reason: reason,
        rejected_at: new Date().toISOString(),
      } as Prisma.InputJsonValue,
    });

    await prisma.sign_requests.update({
      where: { id: signRequestId, tenant_id: tenantId },
      data: {
        status: "rejected",
        cancellation_reason: reason,
      },
    });

    await prisma.documents.update({
      where: { id: signRequest.document_id },
      data: { status: "rejected" },
    });

    await prisma.workflow_instances.updateMany({
      where: { document_id: signRequest.document_id },
      data: {
        status: "rejected",
        completed_at: new Date(),
      },
    });

    await prisma.sign_request_comments.create({
      data: {
        tenant_id: tenantId,
        sign_request_id: signRequestId,
        user_id: userId,
        body: `Từ chối ký: ${reason}`,
      },
    });

    await prisma.outbox_events.create({
      data: {
        tenant_id: tenantId,
        aggregate_type: "signer",
        aggregate_id: String(signer.id),
        event_type: "SIGN_DECLINED",
        payload: { sign_request_id: signRequestId, document_id: signRequest.document_id, signer_id: signer.id, actor_type: "internal_signer", reason },
        deduplication_key: `sign-declined:${signer.id}`,
      },
    });

    await auditService.record({
      tenantId,
      documentId: signRequest.document_id,
      event: "sign.internal_rejected",
      userId,
    });

    const document = await prisma.documents.findUnique({
      where: { id: signRequest.document_id },
      include: {
        owner: {
          select: { id: true, email: true, full_name: true },
        },
      },
    });

    const actor = await prisma.users.findUnique({
      where: { id: userId },
      select: { full_name: true, email: true },
    });

    if (document?.owner && document.owner.id !== userId) {
      await notificationsService.createNotification({
        tenantId,
        userId: document.owner.id,
        type: NotificationType.APPROVAL_REJECTED,
        title: "Tài liệu bị từ chối ký",
        message: `Tài liệu "${document.title || signRequest.title || "Untitled"}" đã bị từ chối bởi ${actor?.full_name || actor?.email || "người ký"}`,
        link: `/documents/${document.id}/flow`,
      }).catch((error) => console.error("Failed to create sign rejection notification:", error));
    }

    return {
      success: true,
      message: "Đã từ chối ký tài liệu",
      signer_id: signer.id,
      status: "rejected",
    };
  }

  async getSigners(signRequestId: number, tenantId: number) {
    await this.getSignRequest(signRequestId, tenantId);
    return signerManagementService.getSigners(signRequestId);
  }

  // ✅ Phase 2: Remove Signer
  async removeSignerFromRequest(signRequestId: number, signerId: number, tenantId: number, userId: number) {
    const signRequest = await this.ensureCanManageSignRequest(signRequestId, tenantId, userId);
    await signerManagementService.removeSignerAndReorder(signRequestId, signerId);

    // Audit log (optional - may fail if audit service has issues)
    try {
      await auditService.record({
        tenantId,
        documentId: signRequest.document_id,
        event: 'sign_request.signer_removed',
        userId,
      });
    } catch (error: unknown) {
      console.error('⚠️ Audit log failed (non-critical):', error instanceof Error ? error.message : error);
    }
  }

  // ✅ Phase 2: Update Signer
  async updateSigner(
    signerId: number,
    updates: Partial<SignerInput & { signing_order?: number }>,
    tenantId: number,
    userId: number
  ) {
    // Get signer to verify tenant
    const signer = await signersRepository.findById(signerId);
    if (!signer) {
      throw ApiError.notFound('Signer not found', 'SIGNER_NOT_FOUND');
    }

    const signRequest = await this.ensureCanManageSignRequest(signer.sign_request_id, tenantId, userId);
    this.ensureEditableStatus(signRequest.status);
    await signerManagementService.updateSignerRecord(signerId, signer, tenantId, updates);

    // Audit log (optional - may fail if audit service has issues)
    try {
      await auditService.record({
        tenantId,
        documentId: signRequest.document_id,
        event: 'sign_request.signer_updated',
        userId,
      });
    } catch (error: unknown) {
      console.error('⚠️ Audit log failed (non-critical):', error instanceof Error ? error.message : error);
    }

    return await signersRepository.findById(signerId);
  }

  private async syncWorkflowSnapshotAndInternalSigners(
    signRequestId: number,
    tenantId: number,
    documentId: number,
    workflowSteps: DraftWorkflowStep[]
  ) {
    const normalizedSteps = workflowSteps
      .map((step, index) => ({
        step_name: step.step_name?.trim() || `Bước ${index + 1}`,
        assignments: step.assignments,
        step_type: step.step_type,
        due_in_days: step.due_in_days && step.due_in_days > 0 ? step.due_in_days : 3,
        order: step.order && step.order > 0 ? step.order : index + 1,
      }))
      .sort((a, b) => a.order - b.order)
      .map((step, index) => ({
        ...step,
        order: index + 1,
      }));

    for (const step of normalizedSteps) {
      const expectedAssignmentType = step.step_type === WorkflowStepType.EXTERNAL_SIGN
        ? "EXTERNAL_PLACEHOLDER"
        : "USER";
      if (
        step.assignments.length === 0 ||
        step.assignments.some((assignment) => assignment.assignment_type !== expectedAssignmentType)
      ) {
        throw ApiError.badRequest("Mỗi bước phải chọn đúng người phụ trách", "INVALID_WORKFLOW_STEP");
      }
    }

    const workflow = await prisma.workflows.findFirst({
      where: {
        tenant_id: tenantId,
        created_for_doc: documentId,
        is_active: true,
      },
      orderBy: { id: "desc" },
    });

    if (!workflow) {
      throw ApiError.notFound("Workflow snapshot not found", "WORKFLOW_SNAPSHOT_NOT_FOUND");
    }

    const resolvedUsers = await prisma.users.findMany({
      where: {
        tenant_id: tenantId,
        id: {
          in: normalizedSteps
            .flatMap((step) => step.assignments)
            .filter((assignment): assignment is Extract<DraftWorkflowAssignment, { assignment_type: "USER" }> => assignment.assignment_type === "USER")
            .map((assignment) => assignment.user_id),
        },
      },
      select: {
        id: true,
        email: true,
        full_name: true,
        status: true,
      },
    });

    const userMap = new Map(resolvedUsers.map((user) => [user.id, user]));

    const assignedUserIds = normalizedSteps
      .flatMap((step) => step.assignments)
      .filter((assignment): assignment is Extract<DraftWorkflowAssignment, { assignment_type: "USER" }> => assignment.assignment_type === "USER")
      .map((assignment) => assignment.user_id);

    for (const userId of assignedUserIds) {
      const user = userMap.get(userId);
      if (!user || user.status !== "active") {
        throw ApiError.badRequest("Có bước đang chọn người không hợp lệ hoặc đã bị khóa", "INVALID_WORKFLOW_APPROVER");
      }
    }

    await prisma.$transaction(async (tx) => {
      const historicalRunCount = await tx.workflow_instances.count({
        where: { workflow_id: workflow.id },
      });
      let targetWorkflowId = workflow.id;

      if (historicalRunCount > 0) {
        const snapshotCount = await tx.workflows.count({
          where: { tenant_id: tenantId, created_for_doc: documentId },
        });
        const replacement = await tx.workflows.create({
          data: {
            tenant_id: tenantId,
            name: `Quy trình tài liệu #${documentId} - bản ${snapshotCount + 1}`,
            description: workflow.description,
            document_type_id: workflow.document_type_id,
            is_template: false,
            created_for_doc: documentId,
            based_on_template: workflow.based_on_template,
            is_active: true,
            approval_mode: workflow.approval_mode,
            created_by: workflow.created_by,
          },
        });
        await tx.workflows.update({
          where: { id: workflow.id },
          data: { is_active: false },
        });
        targetWorkflowId = replacement.id;
      } else {
        await tx.workflow_blocks.deleteMany({
          where: { workflow_id: workflow.id },
        });
      }

      for (const step of normalizedSteps) {
        const createdStep = await createBlockStep(tx, {
          tenantId,
          workflowId: targetWorkflowId,
          blockOrder: step.order,
          blockName: step.step_name,
          stepOrder: step.order,
          stepName: step.step_name,
          stepType: step.step_type,
          dueInDays: step.due_in_days,
          isRequired: true,
        });
        await tx.workflow_step_assignments.createMany({
          data: step.assignments.map((assignment) => ({
            tenant_id: tenantId,
            workflow_step_id: createdStep.id,
            assignment_type: assignment.assignment_type,
            user_id: assignment.assignment_type === "USER" ? assignment.user_id : null,
            role_label: assignment.assignment_type === "EXTERNAL_PLACEHOLDER"
              ? assignment.role_label || step.step_name
              : step.step_name,
            quantity: assignment.assignment_type === "EXTERNAL_PLACEHOLDER" ? assignment.quantity || 1 : null,
          })),
        });
      }

      const signerSteps = normalizedSteps.filter(
        (step) => step.step_type === WorkflowStepType.INTERNAL_ELECTRONIC_SIGN || step.step_type === WorkflowStepType.USB_TOKEN_SIGN
      );
      const signerUsers = signerSteps
        .flatMap((step) => step.assignments.map((assignment) => {
          const user = assignment.assignment_type === "USER" ? userMap.get(assignment.user_id) : null;
          return user
            ? {
                id: user.id,
                email: user.email,
                name: user.full_name || user.email,
                order: step.order,
                signatureMethod: step.step_type === WorkflowStepType.USB_TOKEN_SIGN ? "usb_token" as const : "electronic" as const,
              }
            : null;
        }))
        .filter((user): user is { id: number; email: string; name: string; order: number; signatureMethod: "electronic" | "usb_token" } => !!user);

      const existingInternalSigners = await tx.signers.findMany({
        where: {
          sign_request_id: signRequestId,
          is_internal: true,
        },
      });

      const signerIdsToKeep = new Set(signerUsers.map((user) => user.id));
      const signersToDelete = existingInternalSigners.filter(
        (signer) => !signer.user_id || !signerIdsToKeep.has(signer.user_id)
      );

      if (signersToDelete.length > 0) {
        const deleteIds = signersToDelete.map((signer) => signer.id);
        await tx.sign_request_fields.deleteMany({
          where: {
            sign_request_id: signRequestId,
            assigned_signer_id: { in: deleteIds },
          },
        });
        await tx.signers.deleteMany({
          where: {
            id: { in: deleteIds },
          },
        });
      }

      const existingInternalByUserId = new Map(
        existingInternalSigners
          .filter((signer) => signer.user_id)
          .map((signer) => [signer.user_id as number, signer])
      );

      for (const signerUser of signerUsers) {
        const existingSigner = existingInternalByUserId.get(signerUser.id);
        if (existingSigner) {
          await tx.signers.update({
            where: { id: existingSigner.id },
            data: {
              email: signerUser.email,
              name: signerUser.name,
              role: "signer",
              signing_order: signerUser.order,
              signing_method: signerUser.signatureMethod,
              is_internal: true,
              user_id: signerUser.id,
              status: "draft",
            },
          });
          continue;
        }

        await tx.signers.create({
          data: {
            sign_request_id: signRequestId,
            user_id: signerUser.id,
            email: signerUser.email,
            name: signerUser.name,
            role: "signer",
            signing_order: signerUser.order,
            signing_method: signerUser.signatureMethod,
            is_internal: true,
            status: "draft",
          },
        });
      }

    });
  }

  async updateDraftConfig(
    signRequestId: number,
    tenantId: number,
    userId: number,
    payload: {
      message?: string;
      signers: Array<{
        id?: number | null;
        email: string;
        name: string;
        role?: string;
        external_org_id?: number | null;
      }>;
      internal_signers?: Array<{
        user_id: number;
        signing_order?: number;
        role?: "signer";
      }>;
      workflow_steps?: DraftWorkflowStep[] | null;
    }
  ) {
    const signRequest = await this.ensureCanManageSignRequest(signRequestId, tenantId, userId);
    this.ensureEditableStatus(signRequest.status);
    const externalStepOrders = (payload.workflow_steps || [])
      .filter((step) => step.step_type === WorkflowStepType.EXTERNAL_SIGN)
      .sort((left, right) => (left.order || 0) - (right.order || 0))
      .map((step, index) => step.order || index + 1);

    if (payload.message !== undefined) {
      await prisma.sign_requests.updateMany({
        where: { id: signRequestId, tenant_id: tenantId },
        data: { message: payload.message.trim() || null },
      });
    }

    if (payload.workflow_steps?.length) {
      await this.syncWorkflowSnapshotAndInternalSigners(
        signRequestId,
        tenantId,
        signRequest.document_id,
        payload.workflow_steps
      );
    }

    if (payload.internal_signers) {
      const requestedUserIds = [...new Set(payload.internal_signers.map((signer) => signer.user_id))];
      if (requestedUserIds.length !== payload.internal_signers.length) {
        throw ApiError.badRequest("Internal signers must be unique", "DUPLICATE_INTERNAL_SIGNER");
      }
      const activeUsers = requestedUserIds.length
        ? await prisma.users.findMany({
            where: { id: { in: requestedUserIds }, tenant_id: tenantId, status: "active" },
            select: { id: true, email: true, full_name: true },
          })
        : [];
      if (activeUsers.length !== requestedUserIds.length) {
        throw ApiError.badRequest("An internal signer is inactive or outside the tenant", "INVALID_INTERNAL_SIGNER");
      }

      const activeUserById = new Map(activeUsers.map((user) => [user.id, user]));
      const existingInternal = (await signersRepository.findBySignRequest(signRequestId))
        .filter((signer) => signer.is_internal);
      const requestedUserIdSet = new Set(requestedUserIds);
      for (const signer of existingInternal) {
        if (!signer.user_id || !requestedUserIdSet.has(signer.user_id)) {
          await prisma.sign_request_fields.deleteMany({ where: { assigned_signer_id: signer.id } });
          await signersRepository.delete(signer.id);
        }
      }

      const remainingInternal = (await signersRepository.findBySignRequest(signRequestId))
        .filter((signer) => signer.is_internal && signer.user_id);
      const existingByUserId = new Map(remainingInternal.map((signer) => [signer.user_id as number, signer]));
      for (let index = 0; index < payload.internal_signers.length; index += 1) {
        const input = payload.internal_signers[index];
        const user = activeUserById.get(input.user_id)!;
        const existing = existingByUserId.get(input.user_id);
        const data = {
          email: user.email,
          name: user.full_name || user.email,
          role: "signer",
          signing_order: input.signing_order || index + 1,
          // Manual/legacy draft signers are explicitly electronic. USB Token
          // can only be selected by a signer workflow step.
          signing_method: "electronic",
          status: "draft",
          is_internal: true,
          user: { connect: { id: user.id } },
        };
        if (existing) await signersRepository.update(existing.id, data);
        else await signersRepository.create({ ...data, sign_request: { connect: { id: signRequestId } } });
      }
    }

    const existingSigners = await signersRepository.findBySignRequest(signRequestId);
    const externalSigners = existingSigners.filter((signer) => !signer.is_internal);
    const existingExternalById = new Map(externalSigners.map((signer) => [signer.id, signer]));
    const incomingIds = new Set(
      payload.signers
        .map((signer) => (typeof signer.id === "number" ? signer.id : null))
        .filter((id): id is number => id !== null)
    );

    for (const signer of externalSigners) {
      if (!incomingIds.has(signer.id)) {
        await prisma.sign_request_fields.deleteMany({
          where: { assigned_signer_id: signer.id },
        });
        await signersRepository.delete(signer.id);
      }
    }

    const currentSigners = await signersRepository.findBySignRequest(signRequestId);
    const internalMaxOrder = currentSigners
      .filter((signer) => signer.is_internal)
      .reduce((max, signer) => Math.max(max, signer.signing_order || 0), 0);

    for (let index = 0; index < payload.signers.length; index += 1) {
      const signerInput = payload.signers[index];
      const externalOrder = externalStepOrders[index] || internalMaxOrder + index + 1;
      const existingSigner =
        typeof signerInput.id === "number" ? existingExternalById.get(signerInput.id) : null;

      if (existingSigner) {
        await signersRepository.update(existingSigner.id, {
          email: signerInput.email,
          name: signerInput.name,
          role: signerInput.role || "signer",
          signing_order: externalOrder,
          position_data: {
            ...(typeof existingSigner.position_data === "object" && existingSigner.position_data
              ? (existingSigner.position_data as Record<string, unknown>)
              : {}),
            external_org_id: signerInput.external_org_id || null,
          } as Prisma.InputJsonValue,
        });
        continue;
      }

      await signersRepository.create({
        sign_request: { connect: { id: signRequestId } },
        email: signerInput.email,
        name: signerInput.name,
        role: signerInput.role || "signer",
        signing_order: externalOrder,
        status: "draft",
        is_internal: false,
        position_data: signerInput.external_org_id
          ? ({
              external_org_id: signerInput.external_org_id,
            } as Prisma.InputJsonValue)
          : undefined,
      });
    }

    // Legacy drafts could contain the same internal user twice: once seeded
    // from a workflow signer step and once submitted as a manual signer.
    // Keep the workflow-backed row (it has the method snapshot) and remove
    // only the stale method-less manual duplicate. Two intentional workflow
    // signer steps remain untouched because both carry a signing method.
    const internalAfterUpdate = await prisma.signers.findMany({
      where: { sign_request_id: signRequestId, is_internal: true, user_id: { not: null } },
      include: { usb_token_signing_sessions: { select: { id: true } } },
    });
    const staleManualDuplicateIds = findStaleManualDuplicateIds(internalAfterUpdate);
    if (staleManualDuplicateIds.length > 0) {
      await prisma.sign_request_fields.deleteMany({ where: { assigned_signer_id: { in: staleManualDuplicateIds } } });
      await prisma.signers.deleteMany({ where: { id: { in: staleManualDuplicateIds } } });
    }

    // A signer row is the editable projection reused by the next run. Runtime
    // tasks and participants remain immutable history, so only detach the
    // projection after the replacement draft has been saved successfully.
    await prisma.signers.updateMany({
      where: {
        sign_request_id: signRequestId,
        workflow_task_id: { not: null },
        sign_request: { tenant_id: tenantId },
      },
      data: { workflow_task_id: null },
    });

    return this.getSignRequest(signRequestId, tenantId);
  }

  // ✅ Reorder Signers (Drag & Drop)
  async reorderSigners(
    signRequestId: number,
    tenantId: number,
    userId: number,
    signers: Array<{ id: number; signing_order: number }>
  ) {
    const signRequest = await this.ensureCanManageSignRequest(signRequestId, tenantId, userId);
    this.ensureEditableStatus(signRequest.status);
    await signerManagementService.reorderSigners(signers);

    // Audit log (optional)
    try {
      await auditService.record({
        tenantId,
        documentId: signRequest.document_id,
        event: 'sign_request.signers_reordered',
        userId,
      });
    } catch (error: unknown) {
      console.error('⚠️ Audit log failed (non-critical):', error instanceof Error ? error.message : error);
    }

    return { success: true };
  }

  /**
   * Apply the linked document's delete/archive lifecycle policy.
   */
  async deleteSignRequest(id: number, tenantId: number, userId: number) {
    const signRequest = await this.ensureCanManageSignRequest(id, tenantId, userId);
    const document = await documentsRepository.findById(signRequest.document_id, tenantId);
    if (!document) throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    await documentsService.deleteDocument(document.id, tenantId, userId);

    return { success: true };
  }

}

export const signRequestsService = new SignRequestsService();
