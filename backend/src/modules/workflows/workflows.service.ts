import { ApiError } from '../../core/errors/api-error';
import { workflowsRepository } from './workflows.repository';
import { prisma } from '../../config/prisma';
import { Prisma, WorkflowAssignmentType, WorkflowStepType } from '@prisma/client';
import { normalizeWorkflowApprovalMode, type WorkflowApprovalMode } from './workflowApprovalMode';
import { normalizeWorkflowAssignment, type WorkflowAssignmentInput } from './workflowStepAssignment';

type WorkflowStepInput = {
  step_name: string;
  step_type: WorkflowStepType;
  assignments?: WorkflowAssignmentInput[];
  due_in_days?: number;
  is_required?: boolean;
  conditions?: unknown;
};

type WorkflowPolicyInput = {
  document_type_id?: number | null;
  allow_workflow_override?: boolean;
};

function toInputJsonValue(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map((item) => toInputJsonValue(item) ?? Prisma.JsonNull) as Prisma.InputJsonArray;
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toInputJsonValue(item) ?? Prisma.JsonNull])) as Prisma.InputJsonObject;
  throw ApiError.badRequest('Workflow conditions must be JSON-compatible', 'WORKFLOW_CONDITIONS_INVALID');
}

class WorkflowsService {
  async listWorkflows(tenantId: number) {
    return workflowsRepository.findAll(tenantId);
  }

  async getWorkflow(id: number, tenantId: number, userId?: number) {
    const workflow = await workflowsRepository.findById(id, tenantId);
    if (!workflow) throw ApiError.notFound('Workflow not found', 'WORKFLOW_NOT_FOUND');
    const steps = await Promise.all(workflow.steps.map(async (step) => ({ ...step, ...(await this.buildStepPreview(step.assignments, tenantId, userId)) })));
    const isDefaultForDocumentType = workflow.document_type?.default_workflow_id === workflow.id;
    return {
      ...workflow,
      steps,
      allow_workflow_override: isDefaultForDocumentType
        ? workflow.document_type?.allow_workflow_override ?? false
        : false,
      is_default_for_document_type: isDefaultForDocumentType,
    };
  }

  async getWorkflowByDocumentType(documentTypeId: number, tenantId: number) {
    return workflowsRepository.findByDocumentType(documentTypeId, tenantId);
  }

  async createWorkflow(data: { name: string; description?: string; approval_mode?: WorkflowApprovalMode } & WorkflowPolicyInput, tenantId: number, userId: number) {
    const existing = await prisma.workflows.findFirst({ where: { tenant_id: tenantId, name: data.name } });
    if (existing) throw ApiError.badRequest('Workflow with this name already exists', 'WORKFLOW_NAME_EXISTS');
    if (data.allow_workflow_override && !data.document_type_id) {
      throw ApiError.badRequest('Document type is required when workflow customization is allowed', 'WORKFLOW_DOCUMENT_TYPE_REQUIRED');
    }
    const approvalMode = normalizeWorkflowApprovalMode(data.approval_mode);
    if (!data.document_type_id) {
      return workflowsRepository.create({ name: data.name, description: data.description, approval_mode: approvalMode, tenant_id: tenantId, created_by: userId, is_active: false });
    }

    return prisma.$transaction(async (tx) => {
      const documentType = await tx.document_types.findFirst({ where: { id: data.document_type_id!, tenant_id: tenantId } });
      if (!documentType) throw ApiError.notFound('Document type not found', 'DOCUMENT_TYPE_NOT_FOUND');
      const workflow = await tx.workflows.create({
        data: {
          tenant_id: tenantId,
          name: data.name,
          description: data.description,
          document_type_id: documentType.id,
          approval_mode: approvalMode,
          created_by: userId,
          is_active: false,
        },
      });
      await tx.document_types.updateMany({
        where: { id: documentType.id, tenant_id: tenantId },
        data: { default_workflow_id: workflow.id, allow_workflow_override: data.allow_workflow_override ?? false },
      });
      return tx.workflows.findFirstOrThrow({
        where: { id: workflow.id, tenant_id: tenantId },
        include: { document_type: true, steps: true },
      });
    });
  }

  async cloneWorkflow(sourceWorkflowId: number, name: string, tenantId: number, userId: number) {
    const source = await workflowsRepository.findById(sourceWorkflowId, tenantId);
    if (!source) throw ApiError.notFound('Workflow not found', 'WORKFLOW_NOT_FOUND');
    if (await prisma.workflows.findFirst({ where: { tenant_id: tenantId, name } })) {
      throw ApiError.badRequest('Workflow with this name already exists', 'WORKFLOW_NAME_EXISTS');
    }

    return prisma.$transaction(async (tx) => {
      const workflow = await tx.workflows.create({
        data: {
          tenant_id: tenantId,
          name,
          description: source.description,
          document_type_id: source.document_type_id,
          // A clone is a reusable definition, never a runtime instance or history copy.
          is_template: true,
          based_on_template: source.is_template ? source.id : source.based_on_template,
          approval_mode: normalizeWorkflowApprovalMode(source.approval_mode),
          created_by: userId,
          is_active: false,
        },
      });

      for (const sourceStep of source.steps) {
        const step = await tx.workflow_steps.create({
          data: {
            workflow_id: workflow.id,
            step_order: sourceStep.step_order,
            step_name: sourceStep.step_name,
            description: sourceStep.description,
            due_in_days: sourceStep.due_in_days,
            is_required: sourceStep.is_required,
            conditions: sourceStep.conditions ?? undefined,
            step_type: sourceStep.step_type,
          },
        });
        if (sourceStep.assignments.length) {
          await tx.workflow_step_assignments.createMany({
            data: sourceStep.assignments.map((assignment) => ({
              tenant_id: tenantId,
              workflow_step_id: step.id,
              assignment_type: assignment.assignment_type,
              user_id: assignment.user_id,
              department_id: assignment.department_id,
              position_id: assignment.position_id,
              role_label: assignment.role_label,
              quantity: assignment.quantity,
            })),
          });
        }
      }

      return tx.workflows.findUniqueOrThrow({
        where: { id: workflow.id },
        include: { document_type: true, steps: { include: { assignments: true }, orderBy: { step_order: 'asc' } } },
      });
    });
  }

  async updateWorkflow(id: number, data: { name?: string; description?: string; is_active?: boolean; approval_mode?: WorkflowApprovalMode } & WorkflowPolicyInput, tenantId: number) {
    const workflow = await this.getWorkflow(id, tenantId);
    if (data.is_active) {
      if (!workflow.steps.length) throw ApiError.badRequest('Workflow must have at least one step before activation', 'WORKFLOW_NO_STEPS');
      if (workflow.steps.some((step) => !step.step_type || step.assignments.length === 0)) throw ApiError.badRequest('Every workflow step requires a V2 type and assignment before activation', 'WORKFLOW_STEP_INVALID');
    }
    if (data.name && data.name !== workflow.name) {
      const existing = await prisma.workflows.findFirst({ where: { tenant_id: tenantId, name: data.name, id: { not: id } } });
      if (existing) throw ApiError.badRequest('Workflow with this name already exists', 'WORKFLOW_NAME_EXISTS');
    }
    const approvalMode = data.approval_mode !== undefined ? normalizeWorkflowApprovalMode(data.approval_mode) : undefined;
    const policyChanged = data.document_type_id !== undefined || data.allow_workflow_override !== undefined;
    if (!policyChanged) {
      return workflowsRepository.update(id, {
        name: data.name,
        description: data.description,
        is_active: data.is_active,
        ...(approvalMode !== undefined ? { approval_mode: approvalMode } : {}),
      });
    }

    const nextDocumentTypeId = data.document_type_id !== undefined
      ? data.document_type_id
      : workflow.document_type_id;
    if (data.allow_workflow_override && !nextDocumentTypeId) {
      throw ApiError.badRequest('Document type is required when workflow customization is allowed', 'WORKFLOW_DOCUMENT_TYPE_REQUIRED');
    }

    return prisma.$transaction(async (tx) => {
      const nextDocumentType = nextDocumentTypeId
        ? await tx.document_types.findFirst({ where: { id: nextDocumentTypeId, tenant_id: tenantId } })
        : null;
      if (nextDocumentTypeId && !nextDocumentType) {
        throw ApiError.notFound('Document type not found', 'DOCUMENT_TYPE_NOT_FOUND');
      }

      await tx.workflows.updateMany({
        where: { id, tenant_id: tenantId },
        data: {
          name: data.name,
          description: data.description,
          document_type_id: nextDocumentTypeId,
          is_active: data.is_active,
          ...(approvalMode !== undefined ? { approval_mode: approvalMode } : {}),
        },
      });

      if (workflow.document_type_id && workflow.document_type_id !== nextDocumentTypeId) {
        await tx.document_types.updateMany({
          where: { id: workflow.document_type_id, tenant_id: tenantId, default_workflow_id: id },
          data: { default_workflow_id: null, allow_workflow_override: false },
        });
      }

      if (nextDocumentType) {
        const allowWorkflowOverride = data.allow_workflow_override
          ?? (nextDocumentType.default_workflow_id === id ? nextDocumentType.allow_workflow_override : false);
        await tx.document_types.updateMany({
          where: { id: nextDocumentType.id, tenant_id: tenantId },
          data: { default_workflow_id: id, allow_workflow_override: allowWorkflowOverride },
        });
      }

      return tx.workflows.findFirstOrThrow({
        where: { id, tenant_id: tenantId },
        include: { document_type: true, steps: true },
      });
    });
  }

  async deleteWorkflow(id: number, tenantId: number) {
    await this.getWorkflow(id, tenantId);
    if (await prisma.workflow_instances.count({ where: { workflow_id: id, tenant_id: tenantId } })) throw ApiError.badRequest('Cannot delete workflow that is in use', 'WORKFLOW_IN_USE');
    return workflowsRepository.delete(id);
  }

  async getWorkflowSteps(workflowId: number, tenantId: number) {
    await this.getWorkflow(workflowId, tenantId);
    return workflowsRepository.findSteps(workflowId);
  }

  async createWorkflowStep(workflowId: number, data: WorkflowStepInput, tenantId: number) {
    await this.getWorkflow(workflowId, tenantId);
    const assignments = this.normalizeAssignments(data.step_type, data.assignments, data.step_name);
    await this.validateAssignments(assignments, tenantId);
    const existingSteps = await workflowsRepository.findSteps(workflowId);
    const step = await workflowsRepository.createStep({
      workflow_id: workflowId,
      step_order: existingSteps.length ? Math.max(...existingSteps.map((item) => item.step_order)) + 1 : 1,
      step_name: data.step_name,
      step_type: data.step_type,
      due_in_days: data.due_in_days,
      is_required: data.is_required,
      conditions: toInputJsonValue(data.conditions),
    });
    await this.replaceStepAssignments(step.id, tenantId, assignments);
    return workflowsRepository.findStepById(step.id);
  }

  async updateWorkflowStep(stepId: number, data: Partial<WorkflowStepInput>, tenantId: number) {
    const step = await workflowsRepository.findStepById(stepId);
    if (!step) throw ApiError.notFound('Workflow step not found', 'STEP_NOT_FOUND');
    await this.getWorkflow(step.workflow_id, tenantId);
    const stepType = data.step_type ?? step.step_type;
    const assignments = data.assignments === undefined ? undefined : this.normalizeAssignments(stepType, data.assignments, data.step_name ?? step.step_name);
    if (assignments) await this.validateAssignments(assignments, tenantId);
    const updated = await workflowsRepository.updateStep(stepId, {
      step_name: data.step_name,
      step_type: stepType,
      due_in_days: data.due_in_days,
      is_required: data.is_required,
      conditions: toInputJsonValue(data.conditions),
    });
    if (assignments) await this.replaceStepAssignments(stepId, tenantId, assignments);
    return workflowsRepository.findStepById(updated.id);
  }

  async deleteWorkflowStep(stepId: number, tenantId: number) {
    const step = await workflowsRepository.findStepById(stepId);
    if (!step) throw ApiError.notFound('Workflow step not found', 'STEP_NOT_FOUND');
    await this.getWorkflow(step.workflow_id, tenantId);
    return workflowsRepository.deleteStep(stepId);
  }

  async reorderWorkflowSteps(workflowId: number, stepOrders: { id: number; step_order: number }[], tenantId: number) {
    await this.getWorkflow(workflowId, tenantId);
    const ids = new Set((await workflowsRepository.findSteps(workflowId)).map((step) => step.id));
    if (stepOrders.some((step) => !ids.has(step.id))) throw ApiError.badRequest('Invalid step IDs', 'INVALID_STEP_IDS');
    return workflowsRepository.reorderSteps(workflowId, stepOrders);
  }

  async getAvailableApprovers(tenantId: number) {
    const [users, departments, positions] = await Promise.all([
      prisma.users.findMany({ where: { tenant_id: tenantId, status: 'active' }, select: { id: true, full_name: true, email: true, department_id: true, position_id: true } }),
      prisma.departments.findMany({ where: { tenant_id: tenantId }, select: { id: true, name: true, code: true, manager_id: true } }),
      prisma.positions.findMany({ where: { tenant_id: tenantId, is_active: true }, select: { id: true, name: true, code: true } }),
    ]);
    return { users, departments, positions };
  }

  private normalizeAssignments(stepType: WorkflowStepType, assignments: WorkflowAssignmentInput[] | undefined, stepName: string) {
    if (stepType === WorkflowStepType.EXTERNAL_SIGN && !assignments?.length) return [{ assignment_type: WorkflowAssignmentType.EXTERNAL_PLACEHOLDER, role_label: stepName, quantity: 1 }];
    if (!assignments?.length) throw ApiError.badRequest('Workflow assignment is required', 'WORKFLOW_ASSIGNMENT_REQUIRED');
    try { return assignments.map(normalizeWorkflowAssignment); } catch (error) { throw ApiError.badRequest(error instanceof Error ? error.message : 'Invalid workflow assignment', 'WORKFLOW_ASSIGNMENT_INVALID'); }
  }

  private async replaceStepAssignments(stepId: number, tenantId: number, assignments: WorkflowAssignmentInput[]) {
    await prisma.$transaction(async (tx) => {
      await tx.workflow_step_assignments.deleteMany({ where: { workflow_step_id: stepId, tenant_id: tenantId } });
      await tx.workflow_step_assignments.createMany({ data: assignments.map((assignment) => ({ tenant_id: tenantId, workflow_step_id: stepId, ...assignment })) });
    });
  }

  private async validateAssignments(assignments: WorkflowAssignmentInput[], tenantId: number) {
    for (const assignment of assignments) {
      if (assignment.user_id && !await prisma.users.findFirst({ where: { id: assignment.user_id, tenant_id: tenantId, status: 'active' } })) throw ApiError.badRequest('Assigned user not found', 'ASSIGNEE_USER_INVALID');
      if (assignment.department_id && !await prisma.departments.findFirst({ where: { id: assignment.department_id, tenant_id: tenantId } })) throw ApiError.badRequest('Assigned department not found', 'ASSIGNEE_DEPARTMENT_INVALID');
      if (assignment.position_id && !await prisma.positions.findFirst({ where: { id: assignment.position_id, tenant_id: tenantId, is_active: true } })) throw ApiError.badRequest('Assigned position not found', 'ASSIGNEE_POSITION_INVALID');
    }
  }

  private async buildStepPreview(assignments: { assignment_type: WorkflowAssignmentType; user_id: number | null; department_id: number | null; position_id: number | null; role_label: string | null }[], tenantId: number, userId?: number) {
    const assignment = assignments[0];
    if (!assignment) return {};
    if (assignment.assignment_type === WorkflowAssignmentType.USER && assignment.user_id) {
      const user = await prisma.users.findFirst({ where: { id: assignment.user_id, tenant_id: tenantId }, select: { email: true, full_name: true } });
      return { approver_name: user?.full_name || user?.email || '', approver_email: user?.email || '' };
    }
    if (assignment.assignment_type === WorkflowAssignmentType.DEPARTMENT && assignment.department_id) {
      const department = await prisma.departments.findFirst({ where: { id: assignment.department_id, tenant_id: tenantId }, include: { manager: { select: { email: true, full_name: true } } } });
      return { approver_name: department?.manager?.full_name || department?.manager?.email || department?.name || '', approver_email: department?.manager?.email || '' };
    }
    if (assignment.assignment_type === WorkflowAssignmentType.MANAGER) return { approver_name: userId ? 'Direct manager' : 'Direct manager', approver_email: '' };
    if (assignment.assignment_type === WorkflowAssignmentType.POSITION && assignment.position_id) {
      const position = await prisma.positions.findFirst({ where: { id: assignment.position_id, tenant_id: tenantId }, select: { name: true } });
      return { approver_name: position?.name || '', approver_email: '' };
    }
    return { approver_name: assignment.role_label || 'External signer', approver_email: '' };
  }
}

export const workflowsService = new WorkflowsService();
