import { WorkflowStepType, type Prisma } from "@prisma/client";
import { prisma, type DbClient } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { documentsRepository } from "./documents.repository";
import { signRequestsRepository } from "../signRequests/signRequests.repository";
import { signersRepository } from "../signers/signers.repository";
import type { CreateDocumentInput } from "./documents.service";
import { workflowStateService } from "../workflows/workflowState.service";
import { normalizeSignerEmail, signerIdentityKey } from "../signRequests/signerIdentity.policy";
import { requireWorkflowStepType } from "../workflows/workflowStepType";
import { createBlockStep } from "../workflows/workflowBlockPersistence";

type CustomizedStepInput = {
  step_name?: string;
  step_type: WorkflowStepType;
  assignments: Array<{ assignment_type: "USER" | "MANAGER" | "DEPARTMENT" | "POSITION" | "EXTERNAL_PLACEHOLDER"; user_id?: number | null; department_id?: number | null; position_id?: number | null; role_label?: string | null; quantity?: number | null }>;
  due_in_days: number;
  order?: number;
};

type AdhocStepInput = {
  assignments: CustomizedStepInput["assignments"];
  due_in_days: number;
};

type PrepareDraftPackageInput = {
  documentId: number;
  tenantId: number;
  ownerId: number;
  documentTitle?: string | null;
  documentFileName: string;
  message?: string;
  workflowId?: number;
  preparedWorkflowId?: number;
  signers?: CreateDocumentInput["signers"];
  customizedSteps?: CustomizedStepInput[];
  adhocSteps?: AdhocStepInput[];
  documentType?: {
    default_workflow_id?: number | null;
  } | null;
};

class DocumentWorkflowOrchestratorService {
  async refreshDraftWorkflowSignersWithClient(signRequestId: number, workflowId: number, tenantId: number, ownerId: number, db: DbClient) {
    const signRequest = await db.sign_requests.findFirst({ where: { id: signRequestId, tenant_id: tenantId, status: "draft" }, select: { id: true } });
    if (!signRequest) throw ApiError.conflict("Pre-submit assignments require a Draft sign request", "SIGN_REQUEST_NOT_DRAFT");
    const workflow = await db.workflows.findFirst({ where: { id: workflowId, tenant_id: tenantId, is_active: true }, include: { steps: { orderBy: { step_order: "asc" }, include: { assignments: true } } } });
    if (!workflow) throw ApiError.notFound("Resolved Workflow not found", "RESOLVED_WORKFLOW_INVALID");
    await db.signers.deleteMany({ where: { sign_request_id: signRequestId, status: "draft" } });
    await this.seedWorkflowSigners(signRequestId, workflow.steps, tenantId, ownerId, db);
  }

  async prepareDraftPackage(input: PrepareDraftPackageInput) {
    return prisma.$transaction((tx) => this.prepareDraftPackageWithClient(input, tx));
  }

  async prepareDraftPackageWithClient(input: PrepareDraftPackageInput, tx: Prisma.TransactionClient) {
      const signRequest = await tx.sign_requests.create({
        data: {
          document_id: input.documentId,
          tenant_id: input.tenantId,
          title: input.documentTitle || `Sign Request for ${input.documentFileName}`,
          message: input.message?.trim() || null,
          workflow_type: "sequential",
          status: "draft",
          auto_created: true,
        },
      });
      await tx.documents.update({ where: { id: input.documentId }, data: { sign_request_id: signRequest.id } });

      const workflow = await this.resolveWorkflowSnapshot(input, tx);
      if (!workflow || workflow.steps.length === 0) {
        throw ApiError.badRequest(
          "A Runtime V2 workflow with at least one step is required",
          "WORKFLOW_REQUIRED"
        );
      }

      const workflowSignerCount = await this.seedWorkflowSigners(
        signRequest.id, workflow.steps, input.tenantId, input.ownerId, tx,
      );
      await this.seedManualSigners(signRequest.id, input.signers || [], input.tenantId, workflowSignerCount, tx);

      const hasSigningStep = workflow.steps.some(
        (step) => requireWorkflowStepType(step) !== WorkflowStepType.APPROVAL,
      );
      if (hasSigningStep) {
        const signerCount = await tx.signers.count({
          where: { sign_request_id: signRequest.id, role: "signer" },
        });
        if (signerCount === 0) {
          throw ApiError.badRequest(
            "At least one valid internal or external signer is required",
            "SIGNER_REQUIRED"
          );
        }
      }
      return { signRequest, workflow };
  }

  async beginRuntimeFlow(signRequestId: number, tenantId: number, userId: number) {
    await this.validateDraftRequirements(signRequestId, tenantId);
    const signRequest = await signRequestsRepository.findById(signRequestId, tenantId);
    if (!signRequest) {
      throw ApiError.notFound("Sign request not found", "SIGN_REQUEST_NOT_FOUND");
    }

    const documentWorkflow = signRequest.document_id
      ? await prisma.workflows.findFirst({
          where: {
            tenant_id: tenantId,
            created_for_doc: signRequest.document_id,
            is_active: true,
          },
          include: {
            steps: {
              orderBy: { step_order: "asc" },
              include: { assignments: true },
            },
          },
          orderBy: { id: "desc" },
        })
      : null;

    if (!documentWorkflow || documentWorkflow.steps.length === 0) {
      throw ApiError.badRequest("A Runtime V2 workflow is required", "WORKFLOW_REQUIRED");
    }

    await this.moveToApprovalPhase(signRequestId, tenantId, userId, signRequest.document_id, documentWorkflow.id);
    const firstType = requireWorkflowStepType(documentWorkflow.steps[0]);
    return { phase: firstType === WorkflowStepType.APPROVAL ? ("approval" as const) : ("signing" as const) };
  }

  async validateDraftRequirements(signRequestId: number, tenantId: number) {
    const signRequest = await signRequestsRepository.findById(signRequestId, tenantId);
    if (!signRequest) {
      throw ApiError.notFound("Sign request not found", "SIGN_REQUEST_NOT_FOUND");
    }

    const documentType = signRequest.document?.document_type_id
      ? await prisma.document_types.findFirst({
          where: { id: signRequest.document.document_type_id, tenant_id: tenantId, is_active: true },
          select: { id: true },
        })
      : null;

    if (!documentType) {
      throw ApiError.badRequest(
        "An active document type is required",
        "DOCUMENT_TYPE_REQUIRED"
      );
    }

    const documentWorkflow = await prisma.workflows.findFirst({
      where: {
        tenant_id: tenantId,
        created_for_doc: signRequest.document_id,
        is_active: true,
      },
      include: { steps: { orderBy: { step_order: "asc" }, include: { assignments: true } } },
      orderBy: { id: "desc" },
    });

    if (!documentWorkflow || documentWorkflow.steps.length === 0) {
      throw ApiError.badRequest(
        "A Runtime V2 workflow with at least one step is required",
        "WORKFLOW_REQUIRED"
      );
    }

    for (const step of documentWorkflow.steps) {
      const conditions = step.conditions && typeof step.conditions === "object" && !Array.isArray(step.conditions) ? step.conditions as Record<string, unknown> : null;
      const policy = conditions?._form_assignment_policy as { minimum_assignees?: unknown; maximum_assignees?: unknown; allowed_assignment_types?: unknown } | undefined;
      if (!policy) continue;
      if (!conditions?._form_assignment_selected_at || !conditions?._form_assignment_selected_by) throw ApiError.badRequest("Pre-submit assignees must be explicitly confirmed", "PRE_SUBMIT_ASSIGNMENT_REQUIRED");
      const minimum = Number(policy.minimum_assignees); const maximum = Number(policy.maximum_assignees); const allowed = Array.isArray(policy.allowed_assignment_types) ? policy.allowed_assignment_types.map(String) : [];
      if (!Number.isInteger(minimum) || !Number.isInteger(maximum) || step.assignments.length < minimum || step.assignments.length > maximum || step.assignments.some((assignment) => !allowed.includes(assignment.assignment_type))) throw ApiError.badRequest("Pre-submit assignments no longer satisfy the pinned policy", "PRE_SUBMIT_ASSIGNMENT_INVALID");
    }

    const hasSigningStep = documentWorkflow.steps.some(
      (step) => requireWorkflowStepType(step) !== WorkflowStepType.APPROVAL,
    );
    if (hasSigningStep) {
      const internalSignerUserIds = signRequest.signers
        .filter((signer) => signer.is_internal && signer.user_id)
        .map((signer) => signer.user_id as number);
      const activeInternalUsers = internalSignerUserIds.length
        ? await prisma.users.findMany({
            where: { id: { in: internalSignerUserIds }, tenant_id: tenantId, status: "active" },
            select: { id: true },
          })
        : [];
      const activeInternalUserIds = new Set(activeInternalUsers.map((user) => user.id));
      const hasValidSigner = signRequest.signers.some((signer) => {
        if (signer.role && signer.role !== "signer") return false;
        if (signer.is_internal) {
          return !!signer.user_id && activeInternalUserIds.has(signer.user_id);
        }
        return !!signer.email?.trim() && !!signer.name?.trim();
      });

      if (!hasValidSigner) {
        throw ApiError.badRequest(
          "At least one valid internal or external signer is required",
          "SIGNER_REQUIRED"
        );
      }
    }

    return { documentType, documentWorkflow };
  }

  async activateSigningPhase(signRequestId: number, tenantId: number) {
    const signRequest = await signRequestsRepository.findById(signRequestId, tenantId);
    if (!signRequest) {
      throw ApiError.notFound("Sign request not found", "SIGN_REQUEST_NOT_FOUND");
    }

    const orderedSigners = (await signersRepository.findBySignRequest(signRequestId))
      .filter((signer) => !["signed", "completed", "rejected"].includes(signer.status || ""))
      .sort((a, b) => (a.signing_order || 0) - (b.signing_order || 0));

    if (orderedSigners.length === 0) {
      await this.completeSignRequestWithoutSigners(signRequest);
      return { completedWithoutSigners: true };
    }

    const firstOrder = orderedSigners[0].signing_order || 0;
    for (let index = 0; index < orderedSigners.length; index += 1) {
      await signersRepository.update(orderedSigners[index].id, {
        status: (orderedSigners[index].signing_order || 0) === firstOrder ? "pending" : "waiting_signing",
      });
    }

    await signRequestsRepository.updateStatus(signRequestId, tenantId, "pending");

    if (signRequest.document_id) {
      await documentsRepository.update(signRequest.document_id, {
        status: "pending_signature",
      });
    }

    return { completedWithoutSigners: false };
  }

  private async moveToApprovalPhase(
    signRequestId: number,
    tenantId: number,
    userId: number,
    documentId: number | null,
    workflowId: number
  ) {
    if (!documentId) {
      throw ApiError.badRequest("Approval flow requires a linked document", "DOCUMENT_REQUIRED");
    }

    const { approvalsService } = await import("../approvals/approvals.service");
    // Runtime creation owns the atomic transition of the document, linked sign
    // request, draft signers, workflow instance, and approval rows.
    await approvalsService.submitForApproval(documentId, workflowId, tenantId, userId);
  }

  private async completeSignRequestWithoutSigners(signRequest: NonNullable<Awaited<ReturnType<typeof signRequestsRepository.findById>>>) {
    if (!signRequest.document_id) throw ApiError.badRequest("Document is required", "DOCUMENT_REQUIRED");
    await prisma.$transaction(async (tx) => {
      await workflowStateService.transitionSigningPair(tx, {
        tenantId: signRequest.tenant_id,
        documentId: signRequest.document_id!,
        signRequestId: signRequest.id,
        documentStatus: "generating_artifact",
        signRequestStatus: "generating_artifact",
      });
      await tx.outbox_events.createMany({ data: [{
        tenant_id: signRequest.tenant_id,
        aggregate_type: "sign_request",
        aggregate_id: String(signRequest.id),
        event_type: "SIGNED_ARTIFACT_REQUESTED",
        payload: { sign_request_id: signRequest.id, document_id: signRequest.document_id, approval_only: true },
        deduplication_key: `signed-artifact:${signRequest.id}`,
      }], skipDuplicates: true });
    });
  }

  private async resolveWorkflowSnapshot(input: PrepareDraftPackageInput, db: DbClient) {
    if (input.preparedWorkflowId) {
      const prepared = await db.workflows.findFirst({
        where: { id: input.preparedWorkflowId, tenant_id: input.tenantId, created_for_doc: input.documentId, is_active: true },
        include: { steps: { orderBy: { step_order: "asc" }, include: { assignments: true } } },
      });
      if (!prepared) throw ApiError.badRequest("Prepared resolved Workflow is invalid", "RESOLVED_WORKFLOW_INVALID");
      return prepared;
    }
    if (input.customizedSteps && input.customizedSteps.length > 0) {
      const sourceWorkflowId = input.workflowId || input.documentType?.default_workflow_id;
      if (!sourceWorkflowId) {
        throw ApiError.badRequest(
          "Customized workflow requires a source workflow template",
          "WORKFLOW_TEMPLATE_REQUIRED"
        );
      }

      return this.createCustomizedWorkflow(
        sourceWorkflowId,
        input.customizedSteps,
        input.documentId,
        input.tenantId,
        input.ownerId, db
      );
    }

    if (input.adhocSteps && input.adhocSteps.length > 0) {
      return this.createAdhocWorkflow(input.adhocSteps, input.documentId, input.tenantId, input.ownerId, db);
    }

    const snapshotWorkflowId = input.workflowId || input.documentType?.default_workflow_id;
    if (!snapshotWorkflowId) return null;

    return this.cloneWorkflowForDocument(
      snapshotWorkflowId,
      input.documentId,
      input.tenantId,
      input.ownerId, db
    );
  }

  private async seedWorkflowSigners(
    signRequestId: number,
    steps: Array<{
      step_order: number;
      step_type: WorkflowStepType;
      assignments: Array<{ assignment_type: string; user_id: number | null; department_id: number | null; position_id: number | null }>;
    }>,
    tenantId: number,
    ownerId: number,
    db: DbClient,
  ) {
    const signerSteps = steps.filter((step) => {
      const type = requireWorkflowStepType(step);
      return type === WorkflowStepType.INTERNAL_ELECTRONIC_SIGN || type === WorkflowStepType.USB_TOKEN_SIGN;
    });

    for (const step of signerSteps) {
      const resolvedSigners = await this.resolveSignerCandidatesFromStep(step, tenantId, ownerId, db);
      for (const resolvedSigner of resolvedSigners) {
        const signerData: Prisma.signersCreateInput = {
          sign_request: { connect: { id: signRequestId } },
          email: resolvedSigner.email,
          name: resolvedSigner.name,
          role: "signer",
          signing_order: step.step_order,
          status: "draft",
          is_internal: !!resolvedSigner.userId,
          // This is the runtime snapshot. A later template edit cannot change a
          // task that is already running.
          signing_method: requireWorkflowStepType(step) === WorkflowStepType.USB_TOKEN_SIGN ? "usb_token" : "electronic",
        };

        if (resolvedSigner.userId) {
          signerData.user = { connect: { id: resolvedSigner.userId } };
        }

        await db.signers.create({ data: signerData });
      }
    }

    return signerSteps.length;
  }

  private async seedManualSigners(
    signRequestId: number,
    signers: NonNullable<CreateDocumentInput["signers"]>,
    tenantId: number,
    workflowSignerCount: number,
    db: DbClient,
  ) {
    if (!signers.length) return;

    const signerEmails = signers.map((signer) => signer.email);
    const internalUsers = await db.users.findMany({
      where: {
        tenant_id: tenantId,
        email: { in: signerEmails },
        status: "active",
      },
      select: { id: true, email: true },
    });
    const internalUserMap = new Map(internalUsers.map((user) => [normalizeSignerEmail(user.email), user.id]));

    const currentSigners = await db.signers.findMany({ where: { sign_request_id: signRequestId } });
    const existingSignerKeys = new Set(
      currentSigners.map((signer) => signerIdentityKey({ user_id: signer.user_id, email: signer.email, is_internal: signer.is_internal }))
    );
    const maxExistingOrder = currentSigners.reduce(
      (maxOrder, signer) => Math.max(maxOrder, signer.signing_order || 0),
      workflowSignerCount
    );

    for (const signer of signers) {
      const internalUserId = internalUserMap.get(normalizeSignerEmail(signer.email)) || null;
      const signerKey = signerIdentityKey({ user_id: internalUserId, email: signer.email, is_internal: !!internalUserId });
      // A workflow signer is authoritative. Never add the same identity again
      // just because a stale UI/API client also submitted it as a manual signer.
      if (existingSignerKeys.has(signerKey)) continue;
      await db.signers.create({ data: {
        sign_request: { connect: { id: signRequestId } },
        email: signer.email,
        name: signer.name,
        role: "signer",
        signing_order: maxExistingOrder + (signer.order || 1),
        status: "draft",
        is_internal: !!internalUserId,
        ...(internalUserId ? { user: { connect: { id: internalUserId } } } : {}),
      }});
      existingSignerKeys.add(signerKey);
    }
  }

  private async resolveSignerCandidatesFromStep(
    step: {
      assignments: Array<{ assignment_type: string; user_id: number | null; department_id: number | null; position_id: number | null }>;
    },
    tenantId: number,
    ownerId: number,
    db: DbClient,
  ) {
    const candidates: Array<{ id: number; email: string; full_name: string | null }> = [];
    for (const assignment of step.assignments) {
      if (assignment.assignment_type === 'USER' && assignment.user_id) {
        const user = await db.users.findFirst({ where: { id: assignment.user_id, tenant_id: tenantId, status: 'active' }, select: { id: true, email: true, full_name: true } });
        if (user) candidates.push(user);
      }
      if (assignment.assignment_type === 'DEPARTMENT' && assignment.department_id) {
        const department = await db.departments.findFirst({ where: { id: assignment.department_id, tenant_id: tenantId }, include: { manager: { select: { id: true, email: true, full_name: true, status: true } } } });
        if (department?.manager?.status === 'active') candidates.push(department.manager);
      }
      if (assignment.assignment_type === 'POSITION' && assignment.position_id) {
        candidates.push(...await db.users.findMany({ where: { tenant_id: tenantId, position_id: assignment.position_id, status: 'active' }, select: { id: true, email: true, full_name: true } }));
      }
      if (assignment.assignment_type === 'MANAGER') {
        const owner = await db.users.findFirst({ where: { id: ownerId, tenant_id: tenantId }, include: { manager: { select: { id: true, email: true, full_name: true, status: true } } } });
        if (owner?.manager?.status === 'active') candidates.push(owner.manager);
      }
    }

    const deduped = new Map<number, { id: number; email: string; full_name: string | null }>();
    for (const candidate of candidates) {
      deduped.set(candidate.id, candidate);
    }

    return [...deduped.values()].map((candidate) => ({
      email: candidate.email,
      name: candidate.full_name || candidate.email,
      userId: candidate.id,
    }));
  }

  private async createAdhocWorkflow(
    steps: AdhocStepInput[],
    documentId: number,
    tenantId: number,
    userId: number,
    db: DbClient,
  ) {
    if (!steps || steps.length === 0) {
      throw ApiError.badRequest("Phai co it nhat 1 buoc phe duyet", "AD_HOC_STEPS_REQUIRED");
    }

    if (steps.length > 10) {
      throw ApiError.badRequest("Toi da 10 buoc", "TOO_MANY_STEPS");
    }

    for (const step of steps) {
      if (!step.assignments.length) throw ApiError.badRequest("Workflow assignment is required", "WORKFLOW_ASSIGNMENT_REQUIRED");
      for (const assignment of step.assignments) {
        if (assignment.assignment_type === "USER" && (!assignment.user_id || !await db.users.findFirst({ where: { id: assignment.user_id, tenant_id: tenantId, status: "active" } }))) throw ApiError.badRequest("Nguoi phe duyet khong hop le", "INVALID_APPROVER");
      }

      if (step.due_in_days < 1 || step.due_in_days > 365) {
        throw ApiError.badRequest("Thoi han phai tu 1-365 ngay", "INVALID_DUE_DAYS");
      }
    }

    const workflow = await db.workflows.create({
      data: {
        tenant_id: tenantId,
        name: `Ad-hoc workflow for Document #${documentId}`,
        description: "User-created workflow",
        is_template: false,
        created_for_doc: documentId,
        created_by: userId,
        is_active: true,
      },
    });

    for (let i = 0; i < steps.length; i += 1) {
      const createdStep = await createBlockStep(db, {
        tenantId,
        workflowId: workflow.id,
        blockOrder: i + 1,
        blockName: `Buoc ${i + 1}`,
        stepOrder: i + 1,
        stepName: `Buoc ${i + 1}`,
        stepType: WorkflowStepType.APPROVAL,
        dueInDays: steps[i].due_in_days,
        isRequired: true,
      });
      await db.workflow_step_assignments.createMany({ data: steps[i].assignments.map((assignment) => ({ tenant_id: tenantId, workflow_step_id: createdStep.id, ...assignment, role_label: assignment.role_label || createdStep.step_name })) });
    }

    return db.workflows.findUnique({
      where: { id: workflow.id },
      include: {
        steps: {
          orderBy: { step_order: "asc" },
          include: { assignments: true },
        },
      },
    });
  }

  private async createCustomizedWorkflow(
    templateId: number,
    customSteps: CustomizedStepInput[],
    documentId: number,
    tenantId: number,
    userId: number,
    db: DbClient,
  ) {
    const template = await db.workflows.findFirst({
      where: {
        id: templateId,
        tenant_id: tenantId,
        is_template: true,
      },
    });

    if (!template) {
      throw ApiError.notFound("Workflow template khong ton tai", "TEMPLATE_NOT_FOUND");
    }

    if (!customSteps || customSteps.length === 0) {
      throw ApiError.badRequest("Phai co it nhat 1 buoc", "CUSTOM_STEPS_REQUIRED");
    }

    const normalizedSteps = [...customSteps]
      .map((step, index) => ({
        ...step,
        order: typeof step.order === "number" && step.order > 0 ? step.order : index + 1,
      }))
      .sort((a, b) => {
        if ((a.order || 0) === (b.order || 0)) return 0;
        return (a.order || 0) - (b.order || 0);
      });

    for (const step of normalizedSteps) {
      if (!step.assignments.length) {
        throw ApiError.badRequest("Moi buoc phai co nguoi phu trach hop le", "INVALID_STEP_APPROVER");
      }
    }

    const workflow = await db.workflows.create({
      data: {
        tenant_id: tenantId,
        name: `${template.name} (Tuy chinh cho #${documentId})`,
        description: `Customized from: ${template.name}`,
        is_template: false,
        created_for_doc: documentId,
        based_on_template: templateId,
        approval_mode: template.approval_mode,
        created_by: userId,
        is_active: true,
      },
    });

    for (let i = 0; i < normalizedSteps.length; i += 1) {
      const stepType = requireWorkflowStepType(normalizedSteps[i]);
      const stepName = normalizedSteps[i].step_name || `Buoc ${i + 1}`;
      const createdStep = await createBlockStep(db, {
        tenantId,
        workflowId: workflow.id,
        blockOrder: i + 1,
        blockName: stepName,
        stepOrder: i + 1,
        stepName,
        stepType,
        dueInDays: normalizedSteps[i].due_in_days,
        isRequired: true,
      });
      await db.workflow_step_assignments.createMany({ data: normalizedSteps[i].assignments.map((assignment) => ({ tenant_id: tenantId, workflow_step_id: createdStep.id, ...assignment, role_label: assignment.role_label || createdStep.step_name })) });
    }

    return db.workflows.findUnique({
      where: { id: workflow.id },
      include: {
        steps: {
          orderBy: { step_order: "asc" },
          include: { assignments: true },
        },
      },
    });
  }

  private async cloneWorkflowForDocument(
    templateId: number,
    documentId: number,
    tenantId: number,
    userId: number,
    db: DbClient,
  ) {
    const template = await db.workflows.findFirst({
      where: {
        id: templateId,
        tenant_id: tenantId,
        is_active: true,
      },
      include: {
        steps: {
          orderBy: { step_order: "asc" },
          include: { assignments: true },
        },
      },
    });

    if (!template) {
      throw ApiError.notFound("Workflow not found", "WORKFLOW_NOT_FOUND");
    }

    const workflow = await db.workflows.create({
      data: {
        tenant_id: tenantId,
        name: `${template.name} (Document #${documentId})`,
        description: template.description,
        document_type_id: template.document_type_id,
        is_template: false,
        created_for_doc: documentId,
        based_on_template: template.is_template ? template.id : template.based_on_template || template.id,
        approval_mode: template.approval_mode,
        created_by: userId,
        is_active: true,
      },
    });

    const clonedBlocks = new Map<number, number>();
    for (const step of template.steps) {
      let blockId = clonedBlocks.get(step.workflow_block_id);
      if (!blockId) {
        const sourceBlock = await db.workflow_blocks.findFirstOrThrow({ where: { id: step.workflow_block_id, tenant_id: tenantId } });
        const block = await db.workflow_blocks.create({ data: {
          tenant_id: tenantId,
          workflow_id: workflow.id,
          block_order: sourceBlock.block_order,
          name: sourceBlock.name,
          completion_mode: sourceBlock.completion_mode,
          minimum_required: sourceBlock.minimum_required,
        } });
        blockId = block.id;
        clonedBlocks.set(step.workflow_block_id, blockId);
      }
      const createdStep = await db.workflow_steps.create({ data: {
        tenant_id: tenantId,
        workflow_id: workflow.id,
        workflow_block_id: blockId,
        step_order: step.step_order,
        order_in_block: step.order_in_block,
        step_name: step.step_name,
        step_type: step.step_type,
        completion_mode: step.completion_mode,
        minimum_required: step.minimum_required,
        due_in_days: step.due_in_days,
        is_required: step.is_required,
        conditions: step.conditions as Prisma.InputJsonValue,
      } });
      if (step.assignments.length === 0) throw ApiError.badRequest("Workflow step has no V2 assignment", "WORKFLOW_ASSIGNMENT_REQUIRED");
      await db.workflow_step_assignments.createMany({
        data: step.assignments.map((assignment) => ({
          tenant_id: tenantId,
          workflow_step_id: createdStep.id,
          assignment_type: assignment.assignment_type,
          user_id: assignment.user_id,
          department_id: assignment.department_id,
          position_id: assignment.position_id,
          role_label: assignment.role_label,
          quantity: assignment.quantity,
        })),
      });
    }

    return db.workflows.findUnique({
      where: { id: workflow.id },
      include: {
        steps: {
          orderBy: { step_order: "asc" },
          include: { assignments: true },
        },
      },
    });
  }
}

export const documentWorkflowOrchestratorService = new DocumentWorkflowOrchestratorService();
