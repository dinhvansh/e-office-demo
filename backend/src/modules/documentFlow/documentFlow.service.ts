import { prisma } from '../../config/prisma';
import { authorizationService } from '../authorization/authorization.service';
import { canAccessDocumentAudit } from '../audit/document-audit-access.service';
import { canArchiveDocumentStatus } from '../documents/documentLifecycle.policy';


interface FlowStep {
  id: string;
  type: 'approval' | 'signing';
  order: number;
  sign_request_id?: number;
  user: {
    id: number;
    name: string;
    email: string;
    avatar?: string;
  } | null;
  status: 'pending' | 'in_progress' | 'approved' | 'rejected' | 'signed' | 'info_requested' | 'skipped' | 'cancelled' | 'failed';
  started_at?: string;
  completed_at?: string;
  comment?: string;
  signer_kind?: 'internal' | 'external';
}

interface FlowActivity {
  timestamp: string;
  actor: string;
  action: string;
  details?: string;
}

interface FlowPhase {
  key: 'approval' | 'signing';
  label: string;
  status: 'pending' | 'in_progress' | 'completed' | 'rejected';
}

export class DocumentFlowService {
  /**
   * Get unified flow data for a document
   * Combines workflow approval steps and signing steps
   */
  async getDocumentFlow(documentId: number, tenantId: number, userId: number) {
    const currentUser = await prisma.users.findFirst({
      where: {
        id: userId,
        tenant_id: tenantId,
      },
      select: {
        email: true,
      },
    });

    // 1. Get document with all relations
    const loadedDocument = await prisma.documents.findFirst({
      where: {
        id: documentId,
        tenant_id: tenantId,
      },
      include: {
        document_type: true,
        owner: {
          select: {
            id: true,
            email: true,
            full_name: true,
          },
        },
        workflow_instances: {
          orderBy: { run_number: 'desc' },
          include: {
            workflow: true,
            instance_blocks: {
              orderBy: { block_order: 'asc' },
              include: {
                steps: {
                  orderBy: [{ order_in_block: 'asc' }, { id: 'asc' }],
                  include: {
                    tasks: {
                      orderBy: { id: 'asc' },
                      include: {
                        participant: {
                          include: { user: { select: { id: true, email: true, full_name: true } } },
                        },
                      },
                    },
                  },
                },
              },
            },
            instance_steps: {
              orderBy: { step_order: 'asc' },
              include: {
                participants: {
                  include: {
                    user: { select: { id: true, email: true, full_name: true } },
                    tasks: {
                      include: {
                        approval_detail: true,
                        signer: true,
                        usb_token_sessions: { select: { id: true, status: true }, take: 1 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        approvals: {
          include: {
            workflow_step: true,
            approver: {
              select: {
                id: true,
                email: true,
                full_name: true,
              },
            },
          },
          orderBy: {
            created_at: 'asc',
          },
        },
        sign_request: {
          include: {
            signers: {
              include: {
                user: {
                  select: {
                    id: true,
                    email: true,
                    full_name: true,
                  },
                },
              },
              orderBy: {
                signing_order: 'asc',
              },
            },
          },
        },
      },
    });

    if (!loadedDocument) {
      throw new Error('Document not found');
    }
    // Prefer the actionable run while a request is active. Once the request is
    // closed there is no in-progress run, so fall back to the latest run rather
    // than hiding the completed/rejected workflow and its approvals.
    const currentWorkflowInstance = loadedDocument.workflow_instances.find(
      (instance) => instance.status === 'in_progress'
    ) || loadedDocument.workflow_instances[0] || null;
    // Earlier requests can have approval history created before workflow runs
    // were persisted. Keep that history visible instead of rendering an empty
    // "0/0" approval screen for the assigned approver.
    const visibleApprovals = currentWorkflowInstance
      ? loadedDocument.approvals.filter((approval) => approval.workflow_instance_id === currentWorkflowInstance.id)
      : loadedDocument.approvals.filter((approval) => approval.workflow_instance_id == null);
    const document = {
      ...loadedDocument,
      workflow_instance: currentWorkflowInstance,
      approvals: visibleApprovals,
    };
    // An active approval task is the authority for an assigned approver to
    // participate in the workflow discussion. It must not depend on the
    // broader sign-request update permission.
    const activeApprovalForCurrentUser = document.approvals.find(
      (approval) => approval.approver_user_id === userId && approval.action === 'pending',
    ) || null;

    // 2. Build phases
    const phases: FlowPhase[] = [];
    
    // Approval phase
    if (document.workflow_instance && document.approvals) {
      const approvals = document.approvals;
      let approvalStatus: FlowPhase['status'] = 'pending';
      
      if (approvals.some(a => a.action === 'rejected')) {
        approvalStatus = 'rejected';
      } else if (approvals.every(a => a.action === 'approved')) {
        approvalStatus = 'completed';
      } else if (approvals.some(a => a.action === 'approved')) {
        approvalStatus = 'in_progress';
      }
      
      phases.push({
        key: 'approval',
        label: 'Phê duyệt',
        status: approvalStatus,
      });
    }
    
    // Signing phase
    if (document.sign_request) {
      const signers = document.sign_request.signers;
      let signingStatus: FlowPhase['status'] = 'pending';
      
      if (signers.some(s => s.status === 'rejected')) {
        signingStatus = 'rejected';
      } else if (signers.every(s => s.status === 'signed' || s.status === 'completed')) {
        signingStatus = 'completed';
      } else if (signers.some(s => s.status === 'signed' || s.status === 'completed')) {
        signingStatus = 'in_progress';
      }
      
      phases.push({
        key: 'signing',
        label: 'Ký điện tử',
        status: signingStatus,
      });
    }

    // 3. Build steps array
    const steps: FlowStep[] = [];
    // Keep the persisted workflow order. Approval and signing records are
    // intentionally collected from separate relations, so assigning a new
    // counter here would incorrectly put every approval before every signer.
    const configuredOrders = [
      ...(document.approvals || []).map((approval) => approval.workflow_step.step_order),
      ...(document.sign_request?.signers || [])
        .map((signer) => signer.signing_order)
        .filter((order): order is number => order != null),
    ];
    let fallbackSignerOrder = Math.max(0, ...configuredOrders);

    // Runtime V2 snapshots are the timeline authority. Domain tables remain
    // attached details only (approval comments, signer result, USB session).
    if (currentWorkflowInstance?.runtime_status && currentWorkflowInstance.instance_steps.length > 0) {
      for (const instanceStep of currentWorkflowInstance.instance_steps) {
        for (const participant of instanceStep.participants) {
          for (const task of participant.tasks) {
            const isApproval = instanceStep.step_type === 'APPROVAL';
            const actor = participant.user
              ? { id: participant.user.id, name: participant.user.full_name || participant.user.email, email: participant.user.email }
              : participant.external_email
                ? { id: 0, name: participant.external_name || participant.external_email, email: participant.external_email }
                : null;
            steps.push({
              id: task.approval_detail ? `approval-${task.approval_detail.id}` : `task-${task.id}`,
              type: isApproval ? 'approval' : 'signing',
              order: instanceStep.step_order,
              sign_request_id: task.sign_request_id || undefined,
              user: actor,
              status: this.mapRuntimeTaskStatus(task.status, isApproval),
              started_at: task.activated_at?.toISOString(),
              completed_at: task.completed_at?.toISOString(),
              comment: task.approval_detail?.comment || undefined,
              signer_kind: isApproval ? undefined : participant.participant_type === 'EXTERNAL_SIGNER' ? 'external' : 'internal',
            });
          }
        }
      }
    } else {
    // Compatibility read for historical demo rows created before Runtime V2.
    if (document.workflow_instance && document.approvals) {
      for (const approval of document.approvals) {
        steps.push({
          id: `approval-${approval.id}`,
          type: 'approval',
          order: approval.workflow_step.step_order,
          user: approval.approver ? {
            id: approval.approver.id,
            name: approval.approver.full_name || approval.approver.email,
            email: approval.approver.email,
          } : null,
          status: this.mapApprovalStatus(approval.action),
          started_at: approval.created_at?.toISOString(),
          completed_at: approval.acted_at?.toISOString(),
          comment: approval.comment || undefined,
        });
      }
    }

    // Add signing steps
    if (document.sign_request) {
      for (const signer of document.sign_request.signers) {
        steps.push({
          id: `signing-${signer.id}`,
          type: 'signing',
          // Older/manual signer records can have no configured order. Keep
          // those at the end deterministically instead of showing a giant
          // synthetic order number or moving configured steps around.
          order: signer.signing_order ?? ++fallbackSignerOrder,
          sign_request_id: document.sign_request.id,
          user: signer.user ? {
            id: signer.user.id,
            name: signer.user.full_name || signer.user.email,
            email: signer.user.email,
          } : {
            id: 0,
            name: signer.name || signer.email,
            email: signer.email,
          },
          status: this.mapSignerStatus(signer.status),
          started_at: undefined, // Signers don't have created_at field
          completed_at: signer.signed_at?.toISOString(),
          signer_kind: signer.is_internal ? 'internal' : 'external',
        });
      }
    }
    }

    // Prisma relation queries do not guarantee a combined ordering. The
    // explicit tie breakers make parallel steps stable across refreshes and
    // after a signer/approver changes status.
    steps.sort((left, right) =>
      left.order - right.order ||
      (left.type === right.type ? 0 : left.type === 'approval' ? -1 : 1) ||
      left.id.localeCompare(right.id),
    );

    // 4. Build activities timeline
    const activities: FlowActivity[] = [];

    // Document created
    activities.push({
      timestamp: document.created_at.toISOString(),
      actor: document.owner.full_name || document.owner.email,
      action: 'Tạo tài liệu',
      details: document.title,
    });

    // Approval activities
    if (document.workflow_instance && document.approvals) {
      for (const approval of document.approvals) {
        if (approval.acted_at) {
          const actionText = this.getApprovalActionText(approval.action);
          activities.push({
            timestamp: approval.acted_at.toISOString(),
            actor: approval.approver?.full_name || approval.approver?.email || 'Hệ thống',
            action: actionText,
            details: approval.comment || undefined,
          });
        }
      }
    }

    // Signing activities
    if (document.sign_request) {
      // Sign request sent
      if (document.sign_request.status !== 'draft') {
        activities.push({
          timestamp: document.sign_request.created_at.toISOString(),
          actor: 'Hệ thống',
          action: 'Gửi yêu cầu ký',
          details: `Gửi cho ${document.sign_request.signers.length} người ký`,
        });
      }

      // Signing activities
      for (const signer of document.sign_request.signers) {
        if (signer.signed_at) {
          activities.push({
            timestamp: signer.signed_at.toISOString(),
            actor: signer.name || signer.email,
            action: 'Đã ký tài liệu',
          });
        }
      }
    }

    // Sort activities by timestamp
    activities.sort((a, b) => 
      new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );

    const [documentPermissions, canViewAudit] = await Promise.all([
      authorizationService.resolveDocumentPermission(userId, tenantId, documentId),
      canAccessDocumentAudit(userId, tenantId, documentId),
    ]);

    // 5. Determine overall status
    return {
      document: {
        id: document.id,
        title: document.title,
        document_number: document.document_number,
        original_file_name: document.original_file_name,
        status: document.status,
        sign_request_id: document.sign_request?.id || null,
        document_type: document.document_type?.name,
        created_at: document.created_at.toISOString(),
        signed_file_path: document.signed_file_path, // ✅ Include signed file path for progressive PDF
        owner: {
          id: document.owner.id,
          name: document.owner.full_name || document.owner.email,
          email: document.owner.email,
        },
      },
      phases,
      steps,
      runtime_blocks: currentWorkflowInstance?.instance_blocks.map((block) => ({
        id: block.id,
        order: block.block_order,
        name: block.name,
        status: block.status,
        completion_mode: block.completion_mode,
        minimum_required: block.minimum_required,
        eligible_count: block.eligible_count,
        activated_at: block.activated_at?.toISOString() || null,
        completed_at: block.completed_at?.toISOString() || null,
        steps: block.steps.map((step) => ({
          id: step.id,
          order: step.order_in_block,
          name: step.name,
          step_type: step.step_type,
          status: step.status,
          completion_mode: step.completion_mode,
          minimum_required: step.minimum_required,
          eligible_count: step.eligible_count,
          skipped_at: step.skipped_at?.toISOString() || null,
          skip_reason: step.skip_reason,
          tasks: step.tasks.map((task) => ({
            id: task.id,
            status: task.status,
            counts_toward_policy: task.counts_toward_policy,
            skipped_at: task.skipped_at?.toISOString() || null,
            skip_reason: task.skip_reason,
            participant: task.participant.user
              ? {
                  type: 'internal',
                  id: task.participant.user.id,
                  name: task.participant.user.full_name || task.participant.user.email,
                  email: task.participant.user.email,
                }
              : {
                  type: 'external',
                  id: null,
                  name: task.participant.external_name,
                  email: task.participant.external_email,
                },
          })),
        })),
      })) || [],
      activities,
      workflow_runs: loadedDocument.workflow_instances.map((instance) => ({
        id: instance.id,
        run_number: instance.run_number,
        status: instance.status,
        workflow_name: instance.workflow.name,
        started_at: instance.started_at.toISOString(),
        completed_at: instance.completed_at?.toISOString() || null,
        approvals: loadedDocument.approvals
          .filter((approval) => approval.workflow_instance_id === instance.id)
          .map((approval) => ({
            id: approval.id,
            step_order: approval.workflow_step.step_order,
            step_name: approval.workflow_step.step_name,
            actor: approval.approver?.full_name || approval.approver?.email || null,
            action: approval.action,
            acted_at: approval.acted_at?.toISOString() || null,
            comment: approval.comment || null,
          })),
      })),
      status_summary: this.buildStatusSummary(document, userId),
      // User permissions for actions
      can_approve: this.canUserApprove(document, userId),
      active_approval_id: activeApprovalForCurrentUser?.id || null,
      can_sign: this.canUserSign(document, userId, currentUser?.email || null),
      can_manage_sign_request: document.owner.id === userId && !!document.sign_request?.id,
      // A completed document is immutable, so canEdit is intentionally false.
      // Reuse the manage/share capability for lifecycle disposal while the route
      // still requires the tenant-level documents:update permission.
      can_archive: documentPermissions.canShare && canArchiveDocumentStatus(document.status),
      can_download: documentPermissions.canView && documentPermissions.canDownload,
      can_share: documentPermissions.canShare,
      can_view_audit: canViewAudit,
    };
  }

  private mapApprovalStatus(action: string | null): FlowStep['status'] {
    switch (action) {
      case 'approved':
        return 'approved';
      case 'rejected':
        return 'rejected';
      case 'info_requested':
        return 'info_requested';
      default:
        return 'pending';
    }
  }

  private mapRuntimeTaskStatus(status: string, isApproval: boolean): FlowStep['status'] {
    switch (status) {
      case 'COMPLETED': return isApproval ? 'approved' : 'signed';
      case 'REJECTED': return 'rejected';
      case 'ACTIVE': return 'in_progress';
      case 'SKIPPED': return 'skipped';
      case 'CANCELLED': return 'cancelled';
      case 'FAILED':
      case 'EXPIRED': return 'failed';
      default: return 'pending';
    }
  }

  private buildStatusSummary(document: {
    status: string | null;
    owner: { id: number };
    approvals?: Array<{ action: string | null }>;
    sign_request?: { status: string | null; deadline: Date | null; signers: Array<{ status: string | null }> } | null;
  }, userId: number) {
    const status = document.sign_request?.status || document.status || 'draft';
    const signers = document.sign_request?.signers || [];
    const approvals = document.approvals || [];
    const hasSigningSteps = signers.length > 0;
    const completed = hasSigningSteps
      ? signers.filter((signer) => ['signed', 'completed'].includes(signer.status || '')).length
      : approvals.filter((approval) => approval.action === 'approved').length;
    const total = hasSigningSteps ? signers.length : approvals.length;
    const actor = status === 'pending_approval' ? 'approver' : ['pending', 'pending_signature', 'in_progress'].includes(status) ? 'signer' : ['generating_artifact', 'artifact_failed'].includes(status) ? 'system' : status === 'draft' ? 'requester' : null;
    return {
      status,
      current_actor: actor,
      next_action: status === 'artifact_failed' ? 'RETRY_ARTIFACT' : 'REVIEW_STATUS',
      progress: { completed, total, kind: hasSigningSteps ? 'signing' : 'approval' },
      deadline: document.sign_request?.deadline?.toISOString() || null,
      can_retry_artifact: status === 'artifact_failed' && document.owner.id === userId,
    };
  }

  private mapSignerStatus(status: string): FlowStep['status'] {
    switch (status) {
      case 'signed':
      case 'completed':
        return 'signed';
      case 'rejected':
        return 'rejected';
      case 'otp_sent':
        return 'in_progress';
      default:
        return 'pending';
    }
  }

  private getApprovalActionText(action: string | null): string {
    switch (action) {
      case 'approved':
        return 'Phê duyệt';
      case 'rejected':
        return 'Từ chối';
      case 'info_requested':
        return 'Yêu cầu bổ sung';
      default:
        return 'Chờ phê duyệt';
    }
  }

  private canUserApprove(document: {
    workflow_instance?: unknown;
    approvals?: Array<{ approver_user_id: number | null; action: string | null }>;
  }, userId: number): boolean {
    if (!document.workflow_instance || !document.approvals) return false;
    
    // Check if user is pending approver
    const pendingApproval = document.approvals.find(
      (approval) => approval.approver_user_id === userId && approval.action === 'pending'
    );
    
    return !!pendingApproval;
  }

  private canUserSign(document: {
    sign_request?: { signers: Array<{ status: string | null; user_id: number | null; email: string | null }> };
  }, userId: number, userEmail: string | null): boolean {
    if (!document.sign_request) return false;
    
    // Check if user is pending signer
    const pendingSigner = document.sign_request.signers.find(
      (signer) =>
        signer.status === 'pending' &&
        (signer.user_id === userId || (!!userEmail && signer.email?.toLowerCase() === userEmail.toLowerCase()))
    );
    
    return !!pendingSigner;
  }
}

export const documentFlowService = new DocumentFlowService();
