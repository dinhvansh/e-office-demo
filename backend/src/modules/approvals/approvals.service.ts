import { ApiError } from '../../core/errors/api-error';
import { approvalsRepository } from './approvals.repository';
import { prisma } from '../../config/prisma';
import { emailService } from '../common/email.service';
import { notificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/notifications.types';
import { authorizationService } from '../authorization/authorization.service';
import { inspectAttachments } from "../documents/uploadPolicy";
import { Prisma, type documents } from '@prisma/client';

type CombinedTask = {
  task_type: 'approval' | 'signing';
  task_id: number;
  document_id: number;
  document_number: string | null;
  document_title: string | null;
  document_type: { id: number } | null;
  owner: unknown;
  status: string | null;
  created_at: Date;
  due_date: Date | null;
  [key: string]: unknown;
};

const historicalApprovalActions = ['approved', 'rejected', 'request_info', 'info_requested', 'skipped'] as const;
const visibleSignerStatuses = ['pending', 'otp_sent', 'signed', 'completed', 'rejected'] as const;
const closedSignRequestStatuses = new Set(['cancelled', 'archived', 'completed', 'rejected']);

function buildVisibleApprovalTaskWhere(userId: number, tenantId: number): Prisma.document_approvalsWhereInput {
  return {
    approver_user_id: userId,
    document: { tenant_id: tenantId, status: { not: 'archived' } },
    OR: [
      {
        action: 'pending',
        workflow_instance: { status: 'in_progress' },
        document: { status: 'pending_approval' },
      },
      { action: { in: [...historicalApprovalActions] } },
    ],
  };
}

function normalizeApprovalStatusFilter(status: string): string {
  return status === 'info_requested' ? 'request_info' : status;
}

function isVisibleSignerTask(
  signerStatus: string | null,
  signRequestStatus: string | null,
  workflowTaskStatus?: string | null,
): boolean {
  if (workflowTaskStatus === 'SKIPPED') return true;
  if (!signerStatus) return false;
  if (['signed', 'completed', 'rejected'].includes(signerStatus)) return true;
  return ['pending', 'otp_sent'].includes(signerStatus)
    && !closedSignRequestStatuses.has(String(signRequestStatus || '').toLowerCase());
}
import { buildWorkflowStatusSummary } from '../signRequests/signRequestFlow.policy';
import { documentsService } from '../documents/documents.service';
import { workflowRuntimeService } from '../workflows/workflowRuntime.service';

class ApprovalsService {
  /**
   * List all approvals for a tenant
   */
  async listApprovals(tenantId: number, userId: number, role?: string | null) {
    const normalizedRole = role?.toLowerCase();
    const isAdmin = normalizedRole === 'admin' || normalizedRole === 'super_admin';

    return await prisma.document_approvals.findMany({
      where: {
        document: {
          tenant_id: tenantId
        },
        ...(isAdmin ? {} : { approver_user_id: userId })
      },
      include: {
        document: {
          select: { id: true, title: true, status: true }
        },
        workflow_step: {
          select: { step_name: true, step_order: true }
        },
        approver: {
          select: { id: true, email: true, full_name: true }
        }
      },
      orderBy: { created_at: 'desc' }
    });
  }

  /**
   * Get approval by ID with full details
   */
  async getApprovalById(approvalId: number, userId: number, tenantId: number) {
    const approval = await prisma.document_approvals.findFirst({
      where: {
        id: approvalId,
      },
      include: {
        document: {
          include: {
            owner: {
              select: {
                id: true,
                email: true,
                full_name: true,
              }
            }
          }
        },
        workflow: {
          select: {
            id: true,
            name: true,
            description: true,
          }
        },
        workflow_step: {
          select: {
            id: true,
            step_order: true,
            step_name: true,
            step_type: true,
            assignments: true,
          }
        },
        approver: {
          select: {
            id: true,
            email: true,
            full_name: true,
          }
        }
      }
    });

    if (!approval) {
      throw ApiError.notFound('Approval not found', 'APPROVAL_NOT_FOUND');
    }

    // Verify tenant through document
    if (approval.document.tenant_id !== tenantId) {
      throw ApiError.forbidden('Access denied', 'ACCESS_DENIED');
    }

    // Check if user is the approver
    if (approval.approver_user_id !== userId) {
      throw ApiError.forbidden('You are not authorized to view this approval', 'NOT_AUTHORIZED');
    }

    return {
      ...approval,
      status_summary: buildWorkflowStatusSummary({
        status: approval.action === 'pending' ? 'pending_approval' : approval.action,
        signers: [],
        deadline: approval.due_date,
      }),
    };
  }

  async listComments(approvalId: number, userId: number, tenantId: number) {
    const approval = await this.getApprovalById(approvalId, userId, tenantId);
    const signRequestId = approval.document.sign_request_id;
    if (!signRequestId) {
      return [];
    }

    return prisma.sign_request_comments.findMany({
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
        attachments: { include: { uploader: { select: { id: true, full_name: true, email: true } } } },
      },
      orderBy: { created_at: 'asc' },
    });
  }

  async addComment(approvalId: number, userId: number, tenantId: number, body: string, attachments: Array<{ file_name: string; file_base64: string; file_type?: string }> = []) {
    const content = body.trim();
    if (!content) {
      throw ApiError.badRequest('Comment is required', 'COMMENT_REQUIRED');
    }
    if (content.length > 2000) {
      throw ApiError.badRequest('Comment must be 2000 characters or less', 'COMMENT_TOO_LONG');
    }

    const approval = await this.getApprovalById(approvalId, userId, tenantId);
    const signRequestId = approval.document.sign_request_id;
    if (!signRequestId) {
      throw ApiError.badRequest('This approval document does not have a signing discussion thread', 'DISCUSSION_NOT_AVAILABLE');
    }

    if (attachments.length) {
      const capabilities = await documentsService.getAttachmentCapabilities(approval.document_id, tenantId, userId);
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

    const ownerId = approval.document.owner_id;
    if (ownerId && ownerId !== userId) {
      const commenter = comment.user?.full_name || comment.user?.email || 'Người dùng';
      await notificationsService.createNotification({
        tenantId,
        userId: ownerId,
        type: NotificationType.DOCUMENT_COMMENTED,
        title: 'Có bình luận mới trong luồng phê duyệt',
        message: `${commenter} đã bình luận trên tài liệu "${approval.document.title || approval.document.original_file_name || 'Untitled'}"`,
        link: `/documents/${approval.document_id}/flow#discussion`,
      });
    }

    for (const attachment of attachments) {
      await documentsService.addAttachment(approval.document_id, tenantId, userId, { ...attachment, attachment_kind: 'COMMENT_ATTACHMENT', comment_id: comment.id });
    }
    return prisma.sign_request_comments.findUniqueOrThrow({
      where: { id: comment.id },
      include: {
        user: { select: { id: true, full_name: true, email: true } },
        attachments: { include: { uploader: { select: { id: true, full_name: true, email: true } } } },
      },
    });
  }

  /**
   * Submit document for approval
   * Creates workflow instance and approval records for first step
   */
  async submitForApproval(
    documentId: number,
    workflowId: number,
    tenantId: number,
    userId: number,
  ) {
    const document = await prisma.documents.findFirst({
      where: { id: documentId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!document) throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');

    const existingInstance = await approvalsRepository.findWorkflowInstance(documentId);
    if (existingInstance) {
      throw ApiError.badRequest('Document already has an active workflow', 'WORKFLOW_ALREADY_EXISTS');
    }

    const workflow = await prisma.workflows.findFirst({
      where: { id: workflowId, tenant_id: tenantId, is_active: true },
      include: { steps: { orderBy: { step_order: 'asc' } } },
    });
    if (!workflow) throw ApiError.notFound('Workflow not found', 'WORKFLOW_NOT_FOUND');
    if (workflow.steps.length === 0) {
      throw ApiError.badRequest('Workflow has no steps', 'WORKFLOW_NO_STEPS');
    }
    if (!workflow.steps.every((step) => step.step_type != null)) {
      throw ApiError.conflict('Workflow must be migrated before submission', 'WORKFLOW_V2_REQUIRED');
    }

    const runtimeInstance = await workflowRuntimeService.submit({ tenantId, documentId, workflowId, userId });
    return {
      instance: runtimeInstance,
      approvals: await prisma.document_approvals.count({
        where: { workflow_instance_id: runtimeInstance.id, action: 'pending' },
      }),
      message: 'Document submitted to Workflow Runtime V2.',
    };
  }

  /**
   * Approve a document
   * Moves to next step or completes workflow
   */
  async approve(
    approvalId: number,
    userId: number,
    tenantId: number,
    comment?: string,
    signatureData?: string,
    signatureType?: 'drawn' | 'uploaded' | 'typed' | 'certificate',
    ip?: string,
    ua?: string,
  ) {
    const approval = await approvalsRepository.findApprovalById(approvalId);
    if (!approval) throw ApiError.notFound('Approval not found', 'APPROVAL_NOT_FOUND');
    if (approval.approver_user_id !== userId) {
      throw ApiError.forbidden('You are not the approver', 'NOT_APPROVER');
    }
    if (approval.document.tenant_id !== tenantId) {
      throw ApiError.forbidden('Access denied', 'ACCESS_DENIED');
    }
    if (approval.action !== 'pending') {
      throw ApiError.badRequest(`Approval already ${approval.action}`, 'APPROVAL_ALREADY_ACTED');
    }
    if (!approval.workflow_task_id) {
      throw ApiError.conflict('Approval is not bound to Workflow Runtime V2', 'WORKFLOW_TASK_REQUIRED');
    }
    await workflowRuntimeService.completeApproval({ approvalId, tenantId, userId, comment, signatureData, signatureType, ip, ua });
    return { message: 'Approval completed.', status: 'approved' };
  }

  /**
   * Reject a document
   * Ends workflow and sets document status to rejected
   */
  async reject(
    approvalId: number,
    userId: number,
    tenantId: number,
    comment?: string,
    ip?: string,
    ua?: string,
  ) {
    const approval = await approvalsRepository.findApprovalById(approvalId);
    if (!approval) throw ApiError.notFound('Approval not found', 'APPROVAL_NOT_FOUND');
    if (approval.approver_user_id !== userId) {
      throw ApiError.forbidden('You are not the approver', 'NOT_APPROVER');
    }
    if (approval.document.tenant_id !== tenantId) {
      throw ApiError.forbidden('Access denied', 'ACCESS_DENIED');
    }
    if (approval.action !== 'pending') {
      throw ApiError.badRequest(`Approval already ${approval.action}`, 'APPROVAL_ALREADY_ACTED');
    }
    if (!approval.workflow_task_id) {
      throw ApiError.conflict('Approval is not bound to Workflow Runtime V2', 'WORKFLOW_TASK_REQUIRED');
    }
    await workflowRuntimeService.rejectApproval({
      approvalId,
      tenantId,
      userId,
      ip,
      ua,
      comment: comment?.trim() || 'Từ chối',
    });
    return { message: 'Document rejected.', status: 'rejected' };
  }

  /**
   * Request more information
   * Pauses workflow and notifies document owner
   */
  async requestMoreInfo(
    approvalId: number,
    userId: number,
    tenantId: number,
    comment: string
  ) {
    if (!comment || comment.trim().length === 0) {
      throw ApiError.badRequest('Comment is required', 'COMMENT_REQUIRED');
    }

    // Get approval record
    const approval = await approvalsRepository.findApprovalById(approvalId);

    if (!approval) {
      throw ApiError.notFound('Approval not found', 'APPROVAL_NOT_FOUND');
    }

    // Verify approver
    if (approval.approver_user_id !== userId) {
      throw ApiError.forbidden('You are not the approver', 'NOT_APPROVER');
    }

    // Verify tenant
    if (approval.document.tenant_id !== tenantId) {
      throw ApiError.forbidden('Access denied', 'ACCESS_DENIED');
    }

    // Check if already acted
    if (approval.action !== 'pending') {
      throw ApiError.badRequest(
        `Approval already ${approval.action}`,
        'APPROVAL_ALREADY_ACTED'
      );
    }

    // Update approval record
    await approvalsRepository.updateApproval(approvalId, {
      action: 'request_info',
      comment,
      acted_at: new Date(),
    });

    // Send notification to document owner
    const document = await prisma.documents.findUnique({
      where: { id: approval.document_id },
      include: { owner: true },
    });

    const approver = await prisma.users.findUnique({
      where: { id: userId },
      select: { full_name: true, email: true },
    });

    if (document?.owner && approver) {
      const documentUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/documents/${document.id}`;
      
      // Send email notification
      emailService.sendApprovalActionNotification({
        recipientEmail: document.owner.email,
        recipientName: document.owner.full_name || document.owner.email,
        documentTitle: document.title || 'Untitled',
        documentNumber: document.document_number || '',
        approverName: approver.full_name || approver.email,
        action: 'request_info',
        comment,
        documentUrl,
      }).catch(err => console.error('Failed to send request info email:', err));

      // Create in-app notification
      notificationsService.createNotification({
        tenantId,
        userId: document.owner.id,
        type: NotificationType.APPROVAL_INFO_REQUESTED,
        title: 'Yêu cầu bổ sung thông tin',
        message: `${approver.full_name || approver.email} yêu cầu bổ sung thông tin cho tài liệu "${document.title || 'Untitled'}"`,
        link: `/documents/${document.id}/flow`,
      }).catch(err => console.error('Failed to create notification:', err));
    }

    return {
      message: 'Information requested. Document owner will be notified.',
      status: 'request_info',
    };
  }

  /**
   * Get my visible approvals with filters, pagination, search, sort.
   * Pending rows are active-run scoped; terminal rows remain visible as history.
   */
  async getMyPendingApprovals(
    userId: number,
    tenantId: number,
    options?: {
      page?: number;
      limit?: number;
      search?: string;
      status?: string;
      documentTypeId?: number;
      creatorSearch?: string;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
    }
  ) {
    const page = options?.page || 1;
    const limit = options?.limit || 10;
    const skip = (page - 1) * limit;

    const where = buildVisibleApprovalTaskWhere(userId, tenantId);

    // For complex filters, we'll filter in memory after fetching
    // This is simpler and avoids Prisma nested where issues

    // Get all approvals for this user (we'll filter in memory)
    let allApprovals = await prisma.document_approvals.findMany({
      where,
      include: {
        document: {
          include: {
            owner: { select: { id: true, email: true, full_name: true } },
            document_type: { select: { id: true, name: true, code: true } }
          }
        },
        workflow: { select: { id: true, name: true } },
        workflow_step: { select: { id: true, step_order: true, step_name: true } },
        approver: { select: { id: true, email: true, full_name: true } }
      }
    });

    // Filter by document type
    if (options?.documentTypeId) {
      allApprovals = allApprovals.filter(a => 
        a.document.document_type_id === options.documentTypeId
      );
    }

    // Filter by creator (search by name or email)
    if (options?.creatorSearch) {
      const creatorLower = options.creatorSearch.toLowerCase();
      allApprovals = allApprovals.filter(a => {
        const owner = a.document.owner;
        return (
          owner.full_name?.toLowerCase().includes(creatorLower) ||
          owner.email?.toLowerCase().includes(creatorLower)
        );
      });
    }

    if (options?.status) {
      const requestedStatus = normalizeApprovalStatusFilter(options.status);
      allApprovals = allApprovals.filter((approval) => approval.action === requestedStatus);
    }

    // Search filter (document title, number)
    if (options?.search) {
      const searchLower = options.search.toLowerCase();
      allApprovals = allApprovals.filter(a => {
        const doc = a.document;
        return (
          doc.title?.toLowerCase().includes(searchLower) ||
          doc.document_number?.toLowerCase().includes(searchLower)
        );
      });
    }

    // Sort
    allApprovals.sort((a, b) => {
      if (options?.sortBy === 'document_number') {
        const aNum = a.document.document_number || '';
        const bNum = b.document.document_number || '';
        return options.sortOrder === 'asc' ? aNum.localeCompare(bNum) : bNum.localeCompare(aNum);
      } else {
        const aDate = new Date(a.created_at).getTime();
        const bDate = new Date(b.created_at).getTime();
        return options?.sortOrder === 'asc' ? aDate - bDate : bDate - aDate;
      }
    });

    // Pagination
    const total = allApprovals.length;
    const approvals = allApprovals.slice(skip, skip + limit);

    // Calculate statistics from filtered approvals
    const allApprovalsForUser = await prisma.document_approvals.findMany({
      where: buildVisibleApprovalTaskWhere(userId, tenantId),
      select: { action: true },
    });
    
    const statistics = {
      total: allApprovalsForUser.length,
      pending: allApprovalsForUser.filter(a => a.action === 'pending').length,
      approved: allApprovalsForUser.filter(a => a.action === 'approved').length,
      rejected: allApprovalsForUser.filter(a => a.action === 'rejected').length,
      info_requested: allApprovalsForUser.filter(a => ['request_info', 'info_requested'].includes(a.action)).length
    };

    return {
      approvals,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      },
      statistics
    };
  }

  /**
   * Get document approval history
   */
  async getDocumentApprovals(documentId: number, tenantId: number, userId: number) {
    // Verify document belongs to tenant
    const document = await prisma.documents.findFirst({
      where: { id: documentId, tenant_id: tenantId },
    });

    if (!document) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    const access = await authorizationService.canAccessDocument(userId, tenantId, documentId, 'read');
    if (!access.allowed) {
      throw ApiError.forbidden('You are not authorized to view this document approval history', 'DOCUMENT_ACCESS_DENIED');
    }

    return approvalsRepository.findDocumentApprovals(documentId);
  }

  /**
   * Get workflow instance for document
   */
  async getWorkflowInstance(documentId: number, tenantId: number, userId: number) {
    // Verify document belongs to tenant
    const document = await prisma.documents.findFirst({
      where: { id: documentId, tenant_id: tenantId },
    });

    if (!document) {
      throw ApiError.notFound('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    const access = await authorizationService.canAccessDocument(userId, tenantId, documentId, 'read');
    if (!access.allowed) {
      throw ApiError.forbidden('You are not authorized to view this workflow instance', 'DOCUMENT_ACCESS_DENIED');
    }

    return approvalsRepository.findWorkflowInstance(documentId);
  }

  /**
   * Get my combined tasks (approvals + signing)
   */
  async getMyCombinedTasks(
    userId: number,
    tenantId: number,
    options?: {
      page?: number;
      limit?: number;
      search?: string;
      view?: 'active' | 'history';
      taskType?: string; // 'approval' | 'signing' | undefined (all)
      status?: string;
      documentTypeId?: number;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
    }
  ) {
    const page = options?.page || 1;
    const limit = options?.limit || 10;
    const skip = (page - 1) * limit;
    const currentUser = await prisma.users.findFirst({
      where: { id: userId, tenant_id: tenantId },
      select: { email: true },
    });

    let allTasks: CombinedTask[] = [];

    // Get approvals if taskType is 'approval' or undefined (all)
    if (!options?.taskType || options.taskType === 'approval') {
      const approvals = await prisma.document_approvals.findMany({
        where: buildVisibleApprovalTaskWhere(userId, tenantId),
        include: {
          document: {
            include: {
              owner: { select: { id: true, email: true, full_name: true } },
              document_type: { select: { id: true, name: true, code: true } }
            }
          },
          workflow_step: { select: { step_name: true, step_order: true } },
          workflow_task: { select: { status: true, skip_reason: true } },
        }
      });

      // Map to unified task format
      approvals.forEach(approval => {
        const skippedByPolicy = approval.workflow_task?.status === 'SKIPPED' || approval.action === 'skipped';
        allTasks.push({
          task_type: 'approval',
          task_id: approval.id,
          document_id: approval.document_id,
          document_number: approval.document.document_number,
          document_title: approval.document.title,
          document_type: approval.document.document_type,
          owner: approval.document.owner,
          status: skippedByPolicy ? 'skipped' : approval.action,
          skip_reason: skippedByPolicy ? approval.workflow_task?.skip_reason : null,
          workflow_step: approval.workflow_step?.step_name,
          created_at: approval.created_at,
          due_date: approval.due_date,
          next_action: !skippedByPolicy && approval.action === 'pending' ? 'REVIEW_APPROVAL' : 'VIEW_STATUS',
        });
      });
    }

    // Get signing tasks if taskType is 'signing' or undefined (all)
    if (!options?.taskType || options.taskType === 'signing') {
      // Get all sign requests with signers
      // ✅ Only get signers that are ready to sign (pending, otp_sent)
      // ❌ Exclude waiting_signing (waiting for their turn)
      const signRequests = await prisma.sign_requests.findMany({
        where: {
          tenant_id: tenantId,
          status: { not: 'archived' },
          document: { status: { not: 'archived' } },
        },
        include: {
          signers: {
            where: {
              is_internal: true,
              AND: [
                {
                  OR: [
                    { user_id: userId },
                    ...(currentUser?.email ? [{ email: currentUser.email }] : []),
                  ],
                },
                {
                  OR: [
                    { status: { in: [...visibleSignerStatuses] } },
                    { workflow_task: { status: 'SKIPPED' } },
                  ],
                },
              ],
            },
            include: { workflow_task: { select: { status: true, skip_reason: true } } },
          },
          document: {
            include: {
              owner: { select: { id: true, email: true, full_name: true } },
              document_type: { select: { id: true, name: true, code: true } }
            }
          }
        }
      });

      // Filter by tenant and map to tasks
      signRequests.forEach((signRequest) => {
        if (signRequest.signers.length > 0) {
          signRequest.signers
            .filter((signer) => isVisibleSignerTask(signer.status, signRequest.status, signer.workflow_task?.status))
            .forEach((signer) => {
              const skippedByPolicy = signer.workflow_task?.status === 'SKIPPED';
              allTasks.push({
                task_type: 'signing',
                task_id: signer.id,
                sign_request_id: signRequest.id,
                document_id: signRequest.document_id,
                document_number: signRequest.document.document_number,
                document_title: signRequest.document.title,
                document_type: signRequest.document.document_type,
                owner: signRequest.document.owner,
                status: skippedByPolicy ? 'skipped' : signer.status,
                skip_reason: skippedByPolicy ? signer.workflow_task?.skip_reason : null,
                signing_order: signer.signing_order,
                created_at: signRequest.created_at,
                due_date: null, // Signers don't have due dates
                next_action: !skippedByPolicy && ['pending', 'otp_sent'].includes(signer.status || '') ? 'SIGN_NOW' : 'VIEW_STATUS',
              });
            });
        }
      });
    }

    // Partition the authorized set before sorting, counting or slicing a page.
    if (options?.view) {
      const active = options.view === 'active';
      allTasks = allTasks.filter(task => (task.next_action === 'REVIEW_APPROVAL' || task.next_action === 'SIGN_NOW') === active);
    }

    // Apply filters
    if (options?.documentTypeId) {
      allTasks = allTasks.filter(t => t.document_type?.id === options.documentTypeId);
    }

    if (options?.status) {
      allTasks = allTasks.filter(t => t.status === options.status);
    }

    if (options?.search) {
      const searchLower = options.search.toLowerCase();
      allTasks = allTasks.filter(t =>
        t.document_title?.toLowerCase().includes(searchLower) ||
        t.document_number?.toLowerCase().includes(searchLower)
      );
    }

    // Sort
    allTasks.sort((a, b) => {
      if (options?.sortBy === 'document_number') {
        const aNum = a.document_number || '';
        const bNum = b.document_number || '';
        return options.sortOrder === 'asc' ? aNum.localeCompare(bNum) : bNum.localeCompare(aNum);
      } else {
        const aDate = new Date(a.created_at).getTime();
        const bDate = new Date(b.created_at).getTime();
        return options?.sortOrder === 'asc' ? aDate - bDate : bDate - aDate;
      }
    });

    // Pagination
    const total = allTasks.length;
    const tasks = allTasks.slice(skip, skip + limit);

    // Calculate statistics
    const statistics = {
      total: allTasks.length,
      approval_pending: allTasks.filter(t => t.task_type === 'approval' && t.status === 'pending').length,
      signing_pending: allTasks.filter(t => t.task_type === 'signing' && (t.status === 'pending' || t.status === 'otp_sent')).length,
      completed: allTasks.filter(t => 
        (t.task_type === 'approval' && t.status === 'approved') ||
        (t.task_type === 'signing' && (t.status === 'signed' || t.status === 'completed'))
      ).length,
    };

    return {
      tasks,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      },
      statistics
    };
  }

  /**
   * Auto-send sign request after approval completes
   * ✅ Activates signers (waiting_approval → pending) and sends emails
   */
  private async autoSendSignRequest(
    document: Pick<documents, 'id' | 'sign_request_id' | 'owner_id'>,
    tenantId: number,
  ) {
    const { signRequestsService } = await import('../signRequests/signRequests.service');
    const { signersRepository } = await import('../signers/signers.repository');
    
    try {
      console.log(`[Auto-Send] Activating signers for sign request ${document.sign_request_id}`);
      
      // ✅ STEP 1: Activate signers (update status from 'waiting_approval' to 'pending')
      const signers = await signersRepository.findBySignRequest(document.sign_request_id);
      const waitingSigners = signers.filter(s => s.status === 'waiting_approval');
      
      console.log(`[Auto-Send] Found ${waitingSigners.length} signers waiting for approval`);
      
      for (const signer of waitingSigners) {
        await signersRepository.update(signer.id, {
          status: 'pending'
        });
        console.log(`[Auto-Send] Activated signer: ${signer.email}`);
      }
      
      // ✅ STEP 2: Send sign request (generates tokens & sends emails)
      await signRequestsService.sendSignRequest(
        document.sign_request_id,
        tenantId,
        document.owner_id || 0 // Use document owner as sender
      );
      
      // Update document status
      await prisma.documents.update({
        where: { id: document.id },
        data: { status: 'pending_signature' },
      });
      
      console.log(`[Auto-Send] ✓ Sign request ${document.sign_request_id} sent for document ${document.id}`);
    } catch (error) {
      console.error('[Auto-Send] ✗ Failed to auto-send sign request:', error);
      // Don't fail the approval, just log the error
      // Document stays in 'approved' status
      await prisma.documents.update({
        where: { id: document.id },
        data: { status: 'approved' },
      });
    }
  }
}

export const approvalsService = new ApprovalsService();

