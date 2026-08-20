import { WorkflowCompletionMode, WorkflowStepType, type Prisma } from '@prisma/client';
import type { DbClient } from '../../config/prisma';

export type CreateBlockStepInput = {
  tenantId: number;
  workflowId: number;
  blockOrder: number;
  blockName: string;
  blockCompletionMode?: WorkflowCompletionMode;
  blockMinimumRequired?: number | null;
  orderInBlock?: number;
  stepOrder: number;
  stepName: string;
  stepType: WorkflowStepType;
  stepCompletionMode?: WorkflowCompletionMode;
  stepMinimumRequired?: number | null;
  description?: string | null;
  dueInDays?: number;
  isRequired?: boolean;
  conditions?: Prisma.InputJsonValue;
};

/** Compatibility write path: creates the block and its first step atomically in the caller transaction. */
export async function createBlockStep(db: DbClient, input: CreateBlockStepInput) {
  const block = await db.workflow_blocks.create({
    data: {
      tenant_id: input.tenantId,
      workflow_id: input.workflowId,
      block_order: input.blockOrder,
      name: input.blockName,
      completion_mode: input.blockCompletionMode ?? WorkflowCompletionMode.ALL,
      minimum_required: input.blockMinimumRequired ?? null,
    },
  });
  return db.workflow_steps.create({
    data: {
      tenant_id: input.tenantId,
      workflow_id: input.workflowId,
      workflow_block_id: block.id,
      step_order: input.stepOrder,
      order_in_block: input.orderInBlock ?? 1,
      step_name: input.stepName,
      step_type: input.stepType,
      completion_mode: input.stepCompletionMode ?? WorkflowCompletionMode.ALL,
      minimum_required: input.stepMinimumRequired ?? null,
      description: input.description,
      due_in_days: input.dueInDays,
      is_required: input.isRequired,
      conditions: input.conditions,
    },
  });
}
