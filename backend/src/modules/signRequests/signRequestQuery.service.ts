import { Prisma, WorkflowStepType } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { authorizationService } from "../authorization/authorization.service";
import { signRequestsRepository } from "./signRequests.repository";
import { buildSignRequestFlowHints } from "./signRequestFlow.policy";
import type { SignRequestFlowSigner } from "./signRequestFlow.policy";
import { buildSignRequestProgress } from "./signRequestProgress.policy";
import { buildWorkflowProfile } from './workflowProfile.policy';
import { buildAvailableActions, loadLatestRuntimeExecutions } from './signRequestExecution.view';

const activeRequestStatuses = ['pending_approval', 'pending', 'pending_signature', 'in_progress', 'generating_artifact'];

class SignRequestQueryService {
  async listSignRequests(tenantId: number, userId: number) {
    const signRequests = await signRequestsRepository.listByTenant(tenantId);
    const decisions = await Promise.all(signRequests.map(async (signRequest) => {
      const access = await authorizationService.canAccessDocument(userId, tenantId, signRequest.document_id, "read");
      return access.allowed ? signRequest : null;
    }));
    return decisions.filter((signRequest): signRequest is NonNullable<typeof signRequest> => !!signRequest);
  }

  async getMySignRequests(userId: number, tenantId: number, status?: string, page = 1, limit = 10, filters?: {
    search?: string;
    stepType?: WorkflowStepType;
    documentTypeId?: number;
    createdFrom?: Date;
    createdTo?: Date;
  }) {
    const baseDocumentWhere: Prisma.documentsWhereInput = { owner_id: userId, status: { not: "archived" } };
    const baseWhere: Prisma.sign_requestsWhereInput = { tenant_id: tenantId, status: { not: "archived" }, document: { is: baseDocumentWhere } };
    const documentWhere: Prisma.documentsWhereInput = { ...baseDocumentWhere };
    if (filters?.documentTypeId) documentWhere.document_type_id = filters.documentTypeId;
    if (filters?.stepType) {
      documentWhere.workflow_instances = {
        some: {
          tenant_id: tenantId,
          status: 'ACTIVE',
          instance_steps: { some: { status: 'ACTIVE', step_type: filters.stepType } },
        },
      };
    }
    const where: Prisma.sign_requestsWhereInput = { ...baseWhere, document: { is: documentWhere } };
    if (status === "pending") where.status = { in: activeRequestStatuses };
    else if (status) where.status = status;
    if (filters?.search) {
      where.OR = [
        { title: { contains: filters.search, mode: 'insensitive' } },
        { document: { is: { ...documentWhere, title: { contains: filters.search, mode: 'insensitive' } } } },
        { document: { is: { ...documentWhere, original_file_name: { contains: filters.search, mode: 'insensitive' } } } },
        { document: { is: { ...documentWhere, document_number: { contains: filters.search, mode: 'insensitive' } } } },
      ];
    }
    if (filters?.createdFrom || filters?.createdTo) where.created_at = { gte: filters.createdFrom, lte: filters.createdTo };
    const [total, allCount, draftCount, activeCount, completedCount, artifactFailedCount, rejectedCount, awaitingMeCount] = await Promise.all([
      prisma.sign_requests.count({ where }),
      prisma.sign_requests.count({ where: baseWhere }),
      prisma.sign_requests.count({ where: { tenant_id: tenantId, document: { owner_id: userId, status: { not: 'archived' } }, status: 'draft' } }),
      prisma.sign_requests.count({ where: { tenant_id: tenantId, document: { owner_id: userId, status: { not: 'archived' } }, status: { in: activeRequestStatuses } } }),
      prisma.sign_requests.count({ where: { tenant_id: tenantId, document: { owner_id: userId, status: { not: 'archived' } }, status: 'completed' } }),
      prisma.sign_requests.count({ where: { tenant_id: tenantId, document: { owner_id: userId, status: { not: 'archived' } }, status: 'artifact_failed' } }),
      prisma.sign_requests.count({ where: { ...baseWhere, status: 'rejected' } }),
      prisma.workflow_tasks.count({ where: { tenant_id: tenantId, status: 'ACTIVE', participant: { user_id: userId } } }),
    ]);
    const totalPages = Math.ceil(total / limit);
    const signRequests = await signRequestsRepository.findMany({
      where,
      include: { document: { select: { id: true, title: true, original_file_name: true, document_number: true, status: true, document_type: { select: { name: true } }, owner: { select: { id: true, full_name: true, email: true } }, workflow_instances: { orderBy: { run_number: "desc" }, take: 1, select: { approvals: { select: { action: true } } } } } }, signers: { select: { id: true, name: true, email: true, status: true, signed_at: true, signing_order: true, is_internal: true, user_id: true }, orderBy: { signing_order: "asc" } } },
      orderBy: { created_at: "desc" }, skip: (page - 1) * limit, take: limit,
    });
    const documentIds = signRequests.map((request) => request.document_id);
    const [runtimeExecutions, draftWorkflows] = await Promise.all([
      loadLatestRuntimeExecutions(documentIds, tenantId),
      prisma.workflows.findMany({
        where: { tenant_id: tenantId, created_for_doc: { in: documentIds }, is_active: true },
        orderBy: { id: 'desc' },
        select: { created_for_doc: true, steps: { orderBy: { step_order: 'asc' }, select: { step_type: true } } },
      }),
    ]);
    const draftWorkflowByDocument = new Map<number, { step_type: WorkflowStepType }[]>();
    for (const workflow of draftWorkflows) {
      if (workflow.created_for_doc && !draftWorkflowByDocument.has(workflow.created_for_doc)) {
        draftWorkflowByDocument.set(workflow.created_for_doc, workflow.steps);
      }
    }
    return { data: signRequests.map((request) => {
      const flowRequest = request as typeof request & {
        signers: SignRequestFlowSigner[];
        document: {
          status: string | null;
          document_type: { name: string } | null;
          workflow_instances: Array<{ approvals: Array<{ action: string | null }> }>;
        };
      };
      const approvals = flowRequest.document.workflow_instances[0]?.approvals || [];
      const execution = runtimeExecutions.get(request.document_id) || null;
      const workflowProfile = buildWorkflowProfile(execution?.steps || draftWorkflowByDocument.get(request.document_id) || []);
      return {
        ...flowRequest,
        document: {
          ...flowRequest.document,
          document_type: flowRequest.document.document_type?.name || null,
        },
        ...buildSignRequestFlowHints(flowRequest.status, flowRequest.signers),
        progress: buildSignRequestProgress(flowRequest.signers, approvals),
        workflow_profile: workflowProfile,
        execution_summary: execution ? {
          instance_id: execution.instance_id,
          run_number: execution.run_number,
          runtime_status: execution.runtime_status,
          current_step: execution.current_step,
          active_actors: execution.active_actors,
          completed_tasks: execution.completed_tasks,
          total_tasks: execution.total_tasks,
        } : null,
        available_actions: buildAvailableActions({
          requestStatus: request.status,
          documentStatus: flowRequest.document.status,
          canManage: true,
          userId,
          execution,
          hasSigning: workflowProfile.has_signing || flowRequest.signers.length > 0,
        }),
      };
    }), summary: {
      total: allCount,
      draft: draftCount,
      active: activeCount,
      completed: completedCount,
      artifact_failed: artifactFailedCount,
      rejected: rejectedCount,
      awaiting_me: awaitingMeCount,
    }, pagination: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 } };
  }
}

export const signRequestQueryService = new SignRequestQueryService();
