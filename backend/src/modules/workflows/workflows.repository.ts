import { prisma } from '../../config/prisma';
import type { Prisma } from '@prisma/client';
import type { WorkflowApprovalMode } from './workflowApprovalMode';
import { requireWorkflowStepType } from './workflowStepType';
import type { WorkflowStepType } from '@prisma/client';

export class WorkflowsRepository {
  // Workflows
  async findAll(tenantId: number) {
    return prisma.workflows.findMany({
      where: { tenant_id: tenantId },
      include: {
        document_type: true,
        steps: {
          orderBy: { step_order: 'asc' },
          include: { assignments: true },
        },
        _count: {
          select: {
            instances: true,
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });
  }

  async findById(id: number, tenantId: number) {
    return prisma.workflows.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        document_type: true,
        steps: {
          orderBy: { step_order: 'asc' },
          include: { assignments: true },
        },
      },
    });
  }

  async findByDocumentType(documentTypeId: number, tenantId: number) {
    return prisma.workflows.findFirst({
      where: {
        document_type_id: documentTypeId,
        tenant_id: tenantId,
        is_active: true,
      },
      include: {
        steps: {
          orderBy: { step_order: 'asc' },
          include: { assignments: true },
        },
      },
    });
  }

  async create(data: {
    tenant_id: number;
    name: string;
    description?: string;
    document_type_id?: number;
    created_by?: number;
    approval_mode?: WorkflowApprovalMode;
    is_active?: boolean;
  }) {
    return prisma.workflows.create({
      data,
      include: {
        document_type: true,
        steps: true,
      },
    });
  }

  async update(id: number, data: {
    name?: string;
    description?: string;
    document_type_id?: number;
    is_active?: boolean;
    approval_mode?: WorkflowApprovalMode;
  }) {
    return prisma.workflows.update({
      where: { id },
      data,
      include: {
        document_type: true,
        steps: true,
      },
    });
  }

  async delete(id: number) {
    return prisma.workflows.delete({
      where: { id },
    });
  }

  // Workflow Steps
  async findSteps(workflowId: number) {
    return prisma.workflow_steps.findMany({
      where: { workflow_id: workflowId },
      orderBy: { step_order: 'asc' },
      include: { assignments: true },
    });
  }

  async findStepById(stepId: number) {
    return prisma.workflow_steps.findUnique({
      where: { id: stepId },
      include: { assignments: true },
    });
  }

  async createStep(data: {
    workflow_id: number;
    step_order: number;
    step_name: string;
    approver_type: string;
    approver_id?: number;
    assignee_type?: string | null;
    assignee_user_id?: number | null;
    assignee_department_id?: number | null;
    assignee_position_id?: number | null;
    completion_mode?: string;
    min_required?: number | null;
    participant_role?: string;
    signature_method?: string;
    step_type?: WorkflowStepType | null;
    due_in_days?: number;
    is_required?: boolean;
    conditions?: Prisma.InputJsonValue;
  }) {
    return prisma.workflow_steps.create({
      data: {
        ...data,
        step_type: data.step_type ?? requireWorkflowStepType(data),
      },
    });
  }

  async updateStep(stepId: number, data: {
    step_order?: number;
    step_name?: string;
    approver_type?: string;
    approver_id?: number;
    assignee_type?: string | null;
    assignee_user_id?: number | null;
    assignee_department_id?: number | null;
    assignee_position_id?: number | null;
    completion_mode?: string;
    min_required?: number | null;
    participant_role?: string;
    signature_method?: string;
    step_type?: WorkflowStepType | null;
    due_in_days?: number;
    is_required?: boolean;
    conditions?: Prisma.InputJsonValue;
  }) {
    return prisma.workflow_steps.update({
      where: { id: stepId },
      data: {
        ...data,
        ...(data.step_type !== undefined ? { step_type: data.step_type } : {}),
      },
    });
  }

  async deleteStep(stepId: number) {
    return prisma.workflow_steps.delete({
      where: { id: stepId },
    });
  }

  async reorderSteps(workflowId: number, stepOrders: { id: number; step_order: number }[]) {
    // Use transaction to update all steps atomically
    return prisma.$transaction(
      stepOrders.map(({ id, step_order }) =>
        prisma.workflow_steps.update({
          where: { id },
          data: { step_order },
        })
      )
    );
  }
}

export const workflowsRepository = new WorkflowsRepository();
