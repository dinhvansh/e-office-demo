import { prisma } from '../../config/prisma';
import type { Prisma } from '@prisma/client';
import type { WorkflowApprovalMode } from './workflowApprovalMode';
import type { WorkflowStepType } from '@prisma/client';
import { WorkflowCompletionMode } from '@prisma/client';
import { createBlockStep } from './workflowBlockPersistence';

export class WorkflowsRepository {
  // Workflows
  async findAll(tenantId: number) {
    return prisma.workflows.findMany({
      // Template navigation must never expose per-document runtime snapshots.
      where: { tenant_id: tenantId, is_template: true, created_for_doc: null },
      include: {
        document_type: true,
        steps: {
          orderBy: { step_order: 'asc' },
          include: { assignments: true, block: true },
        },
        blocks: { orderBy: { block_order: 'asc' }, include: { steps: { orderBy: { order_in_block: 'asc' }, include: { assignments: true } } } },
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
          include: { assignments: true, block: true },
        },
        blocks: { orderBy: { block_order: 'asc' }, include: { steps: { orderBy: { order_in_block: 'asc' }, include: { assignments: true } } } },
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
          include: { assignments: true, block: true },
        },
        blocks: { orderBy: { block_order: 'asc' }, include: { steps: { orderBy: { order_in_block: 'asc' }, include: { assignments: true } } } },
      },
    });
  }

  async create(data: {
    tenant_id: number;
    name: string;
    description?: string;
    document_type_id?: number | null;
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
    document_type_id?: number | null;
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

  async createStep(tx: Prisma.TransactionClient, data: {
    workflow_id: number;
    tenant_id: number;
    block_order: number;
    step_order: number;
    step_name: string;
    step_type: WorkflowStepType;
    description?: string;
    completion_mode?: WorkflowCompletionMode;
    minimum_required?: number | null;
    due_in_days?: number;
    is_required?: boolean;
    conditions?: Prisma.InputJsonValue;
  }) {
    return createBlockStep(tx, {
      tenantId: data.tenant_id,
      workflowId: data.workflow_id,
      blockOrder: data.block_order,
      blockName: data.step_name,
      blockCompletionMode: WorkflowCompletionMode.ALL,
      stepOrder: data.step_order,
      stepName: data.step_name,
      stepType: data.step_type,
      stepCompletionMode: data.completion_mode,
      stepMinimumRequired: data.minimum_required,
      description: data.description,
      dueInDays: data.due_in_days,
      isRequired: data.is_required,
      conditions: data.conditions,
    });
  }

  async updateStep(tx: Prisma.TransactionClient, tenantId: number, stepId: number, data: {
    step_order?: number;
    step_name?: string;
    step_type?: WorkflowStepType | null;
    due_in_days?: number;
    is_required?: boolean;
    conditions?: Prisma.InputJsonValue;
    description?: string;
    completion_mode?: WorkflowCompletionMode;
    minimum_required?: number | null;
    workflow_block_id?: number;
    order_in_block?: number;
  }) {
    return tx.workflow_steps.update({
      where: { id: stepId, tenant_id: tenantId },
      data: {
        ...data,
      },
    });
  }

  async deleteStep(stepId: number) {
    return prisma.workflow_steps.delete({
      where: { id: stepId },
    });
  }

  async reorderSteps(workflowId: number, stepOrders: { id: number; step_order: number }[]) {
    // Move the affected rows out of the unique (workflow_id, step_order) range
    // before assigning final positions. Direct swaps can otherwise collide midway.
    return prisma.$transaction(async (tx) => {
      const ids = stepOrders.map(({ id }) => id);
      await tx.workflow_steps.updateMany({
        where: { workflow_id: workflowId, id: { in: ids } },
        data: { step_order: { increment: 1_000_000 } },
      });
      for (const { id, step_order } of stepOrders) {
        await tx.workflow_steps.update({ where: { id }, data: { step_order } });
      }
      return tx.workflow_steps.findMany({
        where: { workflow_id: workflowId, id: { in: ids } },
        include: { assignments: true },
        orderBy: { step_order: 'asc' },
      });
    });
  }
}

export const workflowsRepository = new WorkflowsRepository();
