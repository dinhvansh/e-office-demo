import { reviewWorkflow } from './workflowReview';
import { ApiError } from '../../core/errors/api-error';
import { workflowsRepository } from './workflows.repository';
import { prisma } from '../../config/prisma';
import { Prisma, WorkflowAssignmentType, WorkflowCompletionMode, WorkflowStepType } from '@prisma/client';
import { normalizeWorkflowApprovalMode, type WorkflowApprovalMode } from './workflowApprovalMode';
import { normalizeWorkflowAssignment, type WorkflowAssignmentInput } from './workflowStepAssignment';
import { validateCompletionPolicy } from './workflowCompletionPolicy';

type WorkflowStepInput = {
  step_name: string;
  step_type: WorkflowStepType;
  workflow_block_id?: number;
  order_in_block?: number;
  completion_mode?: WorkflowCompletionMode;
  minimum_required?: number | null;
  assignments?: WorkflowAssignmentInput[];
  description?: string;
  due_in_days?: number;
  is_required?: boolean;
  conditions?: unknown;
};

type WorkflowBlockInput = {
  name: string;
  completion_mode?: WorkflowCompletionMode;
  minimum_required?: number | null;
};

type WorkflowLayoutMode = 'SEQUENTIAL' | 'PARALLEL';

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

  async getWorkflow(id: number, tenantId: number, userId?: number, review = false) {
    const workflow = await workflowsRepository.findById(id, tenantId);
    if (!workflow) throw ApiError.notFound('Workflow not found', 'WORKFLOW_NOT_FOUND');
    const steps = await Promise.all(workflow.steps.map(async (step) => ({ ...step, ...(await this.buildStepPreview(step.assignments, tenantId, userId)) })));
    const isDefaultForDocumentType = workflow.document_type?.default_workflow_id === workflow.id;
    return {
      ...workflow,
      steps,
      ...(review ? { review: await reviewWorkflow(workflow, tenantId) } : {}),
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

      for (const sourceBlock of source.blocks) {
        const block = await tx.workflow_blocks.create({ data: {
          tenant_id: tenantId,
          workflow_id: workflow.id,
          block_order: sourceBlock.block_order,
          name: sourceBlock.name,
          completion_mode: sourceBlock.completion_mode,
          minimum_required: sourceBlock.minimum_required,
        } });
        for (const sourceStep of sourceBlock.steps) {
          const step = await tx.workflow_steps.create({ data: {
            tenant_id: tenantId,
            workflow_id: workflow.id,
            workflow_block_id: block.id,
            step_order: sourceStep.step_order,
            order_in_block: sourceStep.order_in_block,
            step_name: sourceStep.step_name,
            description: sourceStep.description,
            due_in_days: sourceStep.due_in_days,
            is_required: sourceStep.is_required,
            conditions: sourceStep.conditions ?? undefined,
            step_type: sourceStep.step_type,
            completion_mode: sourceStep.completion_mode,
            minimum_required: sourceStep.minimum_required,
          } });
          if (sourceStep.assignments.length) {
            await tx.workflow_step_assignments.createMany({ data: sourceStep.assignments.map((assignment) => ({
              tenant_id: tenantId,
              workflow_step_id: step.id,
              assignment_type: assignment.assignment_type,
              user_id: assignment.user_id,
              department_id: assignment.department_id,
              position_id: assignment.position_id,
              role_label: assignment.role_label,
              quantity: assignment.quantity,
            })) });
          }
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
      if (!workflow.blocks.length || workflow.blocks.some((block) => block.steps.length === 0)) throw ApiError.badRequest('Every workflow block requires at least one step', 'WORKFLOW_BLOCK_EMPTY');
      for (const block of workflow.blocks) {
        try { validateCompletionPolicy(block.completion_mode, block.minimum_required, block.steps.length); }
        catch (error) { throw ApiError.badRequest(error instanceof Error ? error.message : 'Invalid block policy', 'WORKFLOW_BLOCK_POLICY_INVALID'); }
        for (const step of block.steps) {
          try { validateCompletionPolicy(step.completion_mode, step.minimum_required, step.assignments.length); }
          catch (error) { throw ApiError.badRequest(error instanceof Error ? error.message : 'Invalid step policy', 'WORKFLOW_STEP_POLICY_INVALID'); }
        }
      }
      const review = await reviewWorkflow(workflow, tenantId);
      const invalid = review.steps.find(step => step.error);
      if (invalid) throw ApiError.badRequest(invalid.error!, 'WORKFLOW_PARTICIPANT_INVALID');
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
    this.validatePolicyShape(data.completion_mode ?? WorkflowCompletionMode.ALL, data.minimum_required);
    await this.validateAssignments(assignments, tenantId);
    const existingSteps = await workflowsRepository.findSteps(workflowId);
    const stepOrder = existingSteps.length ? Math.max(...existingSteps.map((item) => item.step_order)) + 1 : 1;
    const step = await prisma.$transaction(async tx => {
      let step;
      if (data.workflow_block_id) {
        const block = await tx.workflow_blocks.findFirst({ where: { id: data.workflow_block_id, tenant_id: tenantId, workflow_id: workflowId } });
        if (!block) throw ApiError.notFound('Workflow block not found', 'WORKFLOW_BLOCK_NOT_FOUND');
        const orderInBlock = data.order_in_block ?? ((await tx.workflow_steps.aggregate({ where: { workflow_block_id: block.id, tenant_id: tenantId }, _max: { order_in_block: true } }))._max.order_in_block ?? 0) + 1;
        step = await tx.workflow_steps.create({ data: {
          tenant_id: tenantId,
          workflow_id: workflowId,
          workflow_block_id: block.id,
          step_order: stepOrder,
          order_in_block: orderInBlock,
          step_name: data.step_name,
          step_type: data.step_type,
          completion_mode: data.completion_mode ?? WorkflowCompletionMode.ALL,
          minimum_required: data.minimum_required ?? null,
          description: data.description,
          due_in_days: data.due_in_days,
          is_required: data.is_required,
          conditions: toInputJsonValue(data.conditions),
        } });
      } else {
        step = await workflowsRepository.createStep(tx, {
          workflow_id: workflowId,
          tenant_id: tenantId,
          block_order: ((await tx.workflow_blocks.aggregate({ where: { workflow_id: workflowId, tenant_id: tenantId }, _max: { block_order: true } }))._max.block_order ?? 0) + 1,
          step_order: stepOrder,
          step_name: data.step_name,
          step_type: data.step_type,
          description: data.description,
          completion_mode: data.completion_mode,
          minimum_required: data.minimum_required,
          due_in_days: data.due_in_days,
          is_required: data.is_required,
          conditions: toInputJsonValue(data.conditions),
        });
      }
      await this.replaceStepAssignments(tx, step.id, tenantId, assignments);
      return step;
    });
    return workflowsRepository.findStepById(step.id);
  }

  async updateWorkflowStep(stepId: number, data: Partial<WorkflowStepInput>, tenantId: number) {
    const step = await workflowsRepository.findStepById(stepId);
    if (!step) throw ApiError.notFound('Workflow step not found', 'STEP_NOT_FOUND');
    await this.getWorkflow(step.workflow_id, tenantId);
    const stepType = data.step_type ?? step.step_type;
    const completionMode = data.completion_mode ?? step.completion_mode;
    const minimumRequired = data.minimum_required !== undefined ? data.minimum_required : step.minimum_required;
    this.validatePolicyShape(completionMode, minimumRequired);
    const assignments = data.assignments === undefined ? undefined : this.normalizeAssignments(stepType, data.assignments, data.step_name ?? step.step_name);
    if (assignments) await this.validateAssignments(assignments, tenantId);
    else if (stepType !== step.step_type) this.normalizeAssignments(stepType, step.assignments, step.step_name);
    let targetBlockId: number | undefined;
    let targetOrderInBlock: number | undefined;
    if (data.workflow_block_id && data.workflow_block_id !== step.workflow_block_id) {
      const target = await prisma.workflow_blocks.findFirst({ where: { id: data.workflow_block_id, tenant_id: tenantId, workflow_id: step.workflow_id } });
      if (!target) throw ApiError.notFound('Workflow block not found', 'WORKFLOW_BLOCK_NOT_FOUND');
      targetBlockId = target.id;
      targetOrderInBlock = data.order_in_block ?? ((await prisma.workflow_steps.aggregate({ where: { workflow_block_id: target.id, tenant_id: tenantId }, _max: { order_in_block: true } }))._max.order_in_block ?? 0) + 1;
    }
    const updated = await prisma.$transaction(async tx => {
      const updated = await workflowsRepository.updateStep(tx, tenantId, stepId, {
        step_name: data.step_name,
        step_type: stepType,
        due_in_days: data.due_in_days,
        is_required: data.is_required,
        conditions: toInputJsonValue(data.conditions),
        description: data.description,
        completion_mode: completionMode,
        minimum_required: minimumRequired,
        workflow_block_id: targetBlockId,
        order_in_block: targetOrderInBlock ?? data.order_in_block,
      });
      if (assignments) await this.replaceStepAssignments(tx, stepId, tenantId, assignments);
      return updated;
    });
    return workflowsRepository.findStepById(updated.id);
  }

  async createWorkflowBlock(workflowId: number, data: WorkflowBlockInput, tenantId: number) {
    await this.getWorkflow(workflowId, tenantId);
    if ((data.completion_mode ?? WorkflowCompletionMode.ALL) === WorkflowCompletionMode.MINIMUM_N) {
      throw ApiError.badRequest('Add steps before selecting MINIMUM_N', 'WORKFLOW_BLOCK_POLICY_INVALID');
    }
    const max = await prisma.workflow_blocks.aggregate({ where: { workflow_id: workflowId, tenant_id: tenantId }, _max: { block_order: true } });
    return prisma.workflow_blocks.create({ data: {
      tenant_id: tenantId,
      workflow_id: workflowId,
      block_order: (max._max.block_order ?? 0) + 1,
      name: data.name,
      completion_mode: data.completion_mode ?? WorkflowCompletionMode.ALL,
      minimum_required: data.minimum_required ?? null,
    } });
  }

  async applyWorkflowLayoutMode(workflowId: number, mode: WorkflowLayoutMode, tenantId: number) {
    await this.getWorkflow(workflowId, tenantId);

    return prisma.$transaction(async (tx) => {
      const [blocks, steps] = await Promise.all([
        tx.workflow_blocks.findMany({
          where: { workflow_id: workflowId, tenant_id: tenantId },
          orderBy: [{ block_order: 'asc' }, { id: 'asc' }],
          select: { id: true, block_order: true },
        }),
        tx.workflow_steps.findMany({
          where: { workflow_id: workflowId, tenant_id: tenantId },
          orderBy: [{ step_order: 'asc' }, { id: 'asc' }],
          select: { id: true, step_name: true },
        }),
      ]);

      if (steps.length === 0) {
        throw ApiError.badRequest(
          'Add at least one workflow step before selecting a layout mode',
          'WORKFLOW_LAYOUT_EMPTY',
        );
      }

      const temporaryOrder = (blocks[blocks.length - 1]?.block_order ?? 0) + 1_000;
      const replacementBlocks: { id: number; order: number }[] = [];

      if (mode === 'PARALLEL') {
        const parallelBlock = await tx.workflow_blocks.create({
          data: {
            tenant_id: tenantId,
            workflow_id: workflowId,
            block_order: temporaryOrder,
            name: 'Xử lý song song',
            completion_mode: WorkflowCompletionMode.ALL,
            minimum_required: null,
          },
          select: { id: true },
        });
        replacementBlocks.push({ id: parallelBlock.id, order: 1 });

        for (const [index, step] of steps.entries()) {
          await tx.workflow_steps.updateMany({
            where: { id: step.id, workflow_id: workflowId, tenant_id: tenantId },
            data: {
              workflow_block_id: parallelBlock.id,
              order_in_block: index + 1,
            },
          });
        }
      } else {
        for (const [index, step] of steps.entries()) {
          const sequentialBlock = await tx.workflow_blocks.create({
            data: {
              tenant_id: tenantId,
              workflow_id: workflowId,
              block_order: temporaryOrder + index,
              name: step.step_name,
              completion_mode: WorkflowCompletionMode.ALL,
              minimum_required: null,
            },
            select: { id: true },
          });
          replacementBlocks.push({ id: sequentialBlock.id, order: index + 1 });
          await tx.workflow_steps.updateMany({
            where: { id: step.id, workflow_id: workflowId, tenant_id: tenantId },
            data: {
              workflow_block_id: sequentialBlock.id,
              order_in_block: 1,
            },
          });
        }
      }

      if (blocks.length > 0) {
        await tx.workflow_blocks.deleteMany({
          where: {
            workflow_id: workflowId,
            tenant_id: tenantId,
            id: { in: blocks.map((block) => block.id) },
          },
        });
      }

      for (const block of replacementBlocks) {
        await tx.workflow_blocks.updateMany({
          where: { id: block.id, workflow_id: workflowId, tenant_id: tenantId },
          data: { block_order: block.order },
        });
      }

      return tx.workflows.findFirstOrThrow({
        where: { id: workflowId, tenant_id: tenantId },
        include: {
          steps: {
            orderBy: { step_order: 'asc' },
            include: { assignments: true },
          },
          blocks: {
            orderBy: { block_order: 'asc' },
            include: {
              steps: {
                orderBy: { order_in_block: 'asc' },
                include: { assignments: true },
              },
            },
          },
        },
      });
    });
  }

  async updateWorkflowBlock(blockId: number, data: Partial<WorkflowBlockInput>, tenantId: number) {
    const block = await prisma.workflow_blocks.findFirst({ where: { id: blockId, tenant_id: tenantId }, include: { steps: { select: { id: true } } } });
    if (!block) throw ApiError.notFound('Workflow block not found', 'WORKFLOW_BLOCK_NOT_FOUND');
    const mode = data.completion_mode ?? block.completion_mode;
    const minimum = data.minimum_required !== undefined ? data.minimum_required : block.minimum_required;
    try { validateCompletionPolicy(mode, minimum, block.steps.length); }
    catch (error) { throw ApiError.badRequest(error instanceof Error ? error.message : 'Invalid block policy', 'WORKFLOW_BLOCK_POLICY_INVALID'); }
    await prisma.workflow_blocks.updateMany({ where: { id: blockId, tenant_id: tenantId }, data: { name: data.name, completion_mode: mode, minimum_required: minimum } });
    return prisma.workflow_blocks.findFirstOrThrow({ where: { id: blockId, tenant_id: tenantId }, include: { steps: { orderBy: { order_in_block: 'asc' }, include: { assignments: true } } } });
  }

  async deleteWorkflowBlock(blockId: number, tenantId: number) {
    const block = await prisma.workflow_blocks.findFirst({ where: { id: blockId, tenant_id: tenantId }, include: { workflow: { select: { id: true } } } });
    if (!block) throw ApiError.notFound('Workflow block not found', 'WORKFLOW_BLOCK_NOT_FOUND');
    if (await prisma.workflow_instances.count({ where: { workflow_id: block.workflow.id, tenant_id: tenantId } })) {
      throw ApiError.conflict('Workflow block is already used by a runtime', 'WORKFLOW_IN_USE');
    }
    await prisma.workflow_blocks.delete({ where: { id: blockId } });
    return block;
  }

  async reorderWorkflowBlocks(workflowId: number, blockOrders: { id: number; block_order: number }[], tenantId: number) {
    await this.getWorkflow(workflowId, tenantId);
    const existing = await prisma.workflow_blocks.findMany({
      where: { workflow_id: workflowId, tenant_id: tenantId },
      select: { id: true },
    });
    const existingIds = new Set(existing.map((block) => block.id));
    const requestedIds = new Set(blockOrders.map((block) => block.id));
    const requestedOrders = new Set(blockOrders.map((block) => block.block_order));
    const hasContiguousOrders = Array.from({ length: existing.length }, (_, index) => index + 1).every((order) => requestedOrders.has(order));
    if (!hasContiguousOrders || requestedIds.size !== existing.length || requestedOrders.size !== existing.length || blockOrders.length !== existing.length || blockOrders.some((block) => !existingIds.has(block.id))) {
      throw ApiError.badRequest('Block reorder must contain every workflow block exactly once', 'INVALID_BLOCK_ORDER');
    }
    return prisma.$transaction(async (tx) => {
      for (const block of blockOrders) {
        await tx.workflow_blocks.updateMany({
          where: { id: block.id, workflow_id: workflowId, tenant_id: tenantId },
          data: { block_order: block.block_order + 1_000_000 },
        });
      }
      for (const block of blockOrders) {
        await tx.workflow_blocks.updateMany({
          where: { id: block.id, workflow_id: workflowId, tenant_id: tenantId },
          data: { block_order: block.block_order },
        });
      }
      const ordered = await tx.workflow_blocks.findMany({
        where: { workflow_id: workflowId, tenant_id: tenantId },
        orderBy: { block_order: 'asc' },
        include: { steps: { orderBy: [{ order_in_block: 'asc' }, { id: 'asc' }] } },
      });
      const flatSteps = ordered.flatMap((block) => block.steps);
      for (let index = 0; index < flatSteps.length; index += 1) {
        await tx.workflow_steps.updateMany({
          where: { id: flatSteps[index].id, workflow_id: workflowId, tenant_id: tenantId },
          data: { step_order: index + 1 + 1_000_000 },
        });
      }
      for (let index = 0; index < flatSteps.length; index += 1) {
        await tx.workflow_steps.updateMany({
          where: { id: flatSteps[index].id, workflow_id: workflowId, tenant_id: tenantId },
          data: { step_order: index + 1 },
        });
      }
      return tx.workflow_blocks.findMany({
        where: { workflow_id: workflowId, tenant_id: tenantId },
        orderBy: { block_order: 'asc' },
        include: { steps: { orderBy: [{ order_in_block: 'asc' }, { id: 'asc' }], include: { assignments: true } } },
      });
    });
  }

  async reorderWorkflowBlockSteps(workflowId: number, blockId: number, stepOrders: { id: number; order_in_block: number }[], tenantId: number) {
    await this.getWorkflow(workflowId, tenantId);
    const block = await prisma.workflow_blocks.findFirst({
      where: { id: blockId, workflow_id: workflowId, tenant_id: tenantId },
      include: { steps: { select: { id: true } } },
    });
    if (!block) throw ApiError.notFound('Workflow block not found', 'WORKFLOW_BLOCK_NOT_FOUND');
    const existingIds = new Set(block.steps.map((step) => step.id));
    const requestedIds = new Set(stepOrders.map((step) => step.id));
    const requestedOrders = new Set(stepOrders.map((step) => step.order_in_block));
    const hasContiguousOrders = Array.from({ length: block.steps.length }, (_, index) => index + 1).every((order) => requestedOrders.has(order));
    if (!hasContiguousOrders || requestedIds.size !== block.steps.length || requestedOrders.size !== block.steps.length || stepOrders.length !== block.steps.length || stepOrders.some((step) => !existingIds.has(step.id))) {
      throw ApiError.badRequest('Step reorder must contain every block step exactly once', 'INVALID_BLOCK_STEP_ORDER');
    }
    return prisma.$transaction(async (tx) => {
      for (const step of stepOrders) {
        await tx.workflow_steps.updateMany({
          where: { id: step.id, workflow_id: workflowId, workflow_block_id: blockId, tenant_id: tenantId },
          data: { order_in_block: step.order_in_block + 1_000_000 },
        });
      }
      for (const step of stepOrders) {
        await tx.workflow_steps.updateMany({
          where: { id: step.id, workflow_id: workflowId, workflow_block_id: blockId, tenant_id: tenantId },
          data: { order_in_block: step.order_in_block },
        });
      }
      const blocks = await tx.workflow_blocks.findMany({
        where: { workflow_id: workflowId, tenant_id: tenantId },
        orderBy: { block_order: 'asc' },
        include: { steps: { orderBy: [{ order_in_block: 'asc' }, { id: 'asc' }] } },
      });
      const flatSteps = blocks.flatMap((item) => item.steps);
      for (let index = 0; index < flatSteps.length; index += 1) {
        await tx.workflow_steps.updateMany({ where: { id: flatSteps[index].id, workflow_id: workflowId, tenant_id: tenantId }, data: { step_order: index + 1 + 1_000_000 } });
      }
      for (let index = 0; index < flatSteps.length; index += 1) {
        await tx.workflow_steps.updateMany({ where: { id: flatSteps[index].id, workflow_id: workflowId, tenant_id: tenantId }, data: { step_order: index + 1 } });
      }
      return tx.workflow_steps.findMany({
        where: { workflow_block_id: blockId, workflow_id: workflowId, tenant_id: tenantId },
        orderBy: [{ order_in_block: 'asc' }, { id: 'asc' }],
        include: { assignments: true },
      });
    });
  }

  async deleteWorkflowStep(stepId: number, tenantId: number) {
    const step = await workflowsRepository.findStepById(stepId);
    if (!step) throw ApiError.notFound('Workflow step not found', 'STEP_NOT_FOUND');
    await this.getWorkflow(step.workflow_id, tenantId);
    const blockId = step.workflow_block_id;
    await workflowsRepository.deleteStep(stepId);
    if (!await prisma.workflow_steps.count({ where: { workflow_block_id: blockId, tenant_id: tenantId } })) {
      await prisma.workflow_blocks.deleteMany({ where: { id: blockId, tenant_id: tenantId } });
    }
    return step;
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
    if (stepType === WorkflowStepType.EXTERNAL_SIGN
      ? assignments.length !== 1 || assignments[0].assignment_type !== WorkflowAssignmentType.EXTERNAL_PLACEHOLDER
      : assignments.some(item => item.assignment_type === WorkflowAssignmentType.EXTERNAL_PLACEHOLDER)) {
      throw ApiError.badRequest('Assignment does not match the workflow step type', 'WORKFLOW_ASSIGNMENT_INVALID');
    }
    try { return assignments.map(normalizeWorkflowAssignment); } catch (error) { throw ApiError.badRequest(error instanceof Error ? error.message : 'Invalid workflow assignment', 'WORKFLOW_ASSIGNMENT_INVALID'); }
  }

  private validatePolicyShape(mode: WorkflowCompletionMode, minimumRequired?: number | null) {
    if (mode === WorkflowCompletionMode.MINIMUM_N) {
      if (!Number.isInteger(minimumRequired) || (minimumRequired ?? 0) < 1) throw ApiError.badRequest('MINIMUM_N requires a positive minimum_required', 'WORKFLOW_STEP_POLICY_INVALID');
      return;
    }
    if (minimumRequired != null) throw ApiError.badRequest('minimum_required is only valid for MINIMUM_N', 'WORKFLOW_STEP_POLICY_INVALID');
  }

  private async replaceStepAssignments(tx: Prisma.TransactionClient, stepId: number, tenantId: number, assignments: WorkflowAssignmentInput[]) {
    await tx.workflow_step_assignments.deleteMany({ where: { workflow_step_id: stepId, tenant_id: tenantId } });
    await tx.workflow_step_assignments.createMany({ data: assignments.map(assignment => ({ tenant_id: tenantId, workflow_step_id: stepId, ...assignment })) });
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
