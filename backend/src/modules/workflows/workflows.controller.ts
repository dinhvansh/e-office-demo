import { Request, Response } from 'express';
import { z } from 'zod';
import { ok } from '../../core/utils/response';
import { workflowsService } from './workflows.service';
import { workflowAssignmentTypes } from './workflowStepAssignment';
import { type WorkflowApprovalMode } from './workflowApprovalMode';

const createWorkflowSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  document_type_id: z.coerce.number().int().positive().nullable().optional(),
  allow_workflow_override: z.boolean().optional(),
  approval_mode: z.literal('sequential').optional(),
});

const cloneWorkflowSchema = z.object({
  name: z.string().min(1),
});

const updateWorkflowSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  document_type_id: z.coerce.number().int().positive().nullable().optional(),
  allow_workflow_override: z.boolean().optional(),
  is_active: z.boolean().optional(),
  approval_mode: z.literal('sequential').optional(),
});

const completionModeSchema = z.enum(['ALL', 'ANY', 'MINIMUM_N']);

const createBlockSchema = z.object({
  name: z.string().trim().min(1).max(120),
  completion_mode: completionModeSchema.optional(),
  minimum_required: z.coerce.number().int().positive().nullable().optional(),
});

const updateBlockSchema = createBlockSchema.partial();

const createStepSchema = z.object({
  step_name: z.string().min(1),
  step_type: z.enum(['APPROVAL', 'INTERNAL_ELECTRONIC_SIGN', 'USB_TOKEN_SIGN', 'EXTERNAL_SIGN']),
  workflow_block_id: z.coerce.number().int().positive().optional(),
  order_in_block: z.coerce.number().int().positive().optional(),
  completion_mode: completionModeSchema.optional(),
  minimum_required: z.coerce.number().int().positive().nullable().optional(),
  assignments: z.array(z.object({
    assignment_type: z.enum(workflowAssignmentTypes),
    user_id: z.coerce.number().int().positive().nullable().optional(),
    department_id: z.coerce.number().int().positive().nullable().optional(),
    position_id: z.coerce.number().int().positive().nullable().optional(),
    role_label: z.string().min(1).nullable().optional(),
    quantity: z.coerce.number().int().positive().nullable().optional(),
  })).min(1).optional(),
  due_in_days: z.coerce.number().int().positive().optional(),
  is_required: z.boolean().optional(),
  conditions: z.any().optional(),
});

const updateStepSchema = z.object({
  step_name: z.string().min(1).optional(),
  step_type: z.enum(['APPROVAL', 'INTERNAL_ELECTRONIC_SIGN', 'USB_TOKEN_SIGN', 'EXTERNAL_SIGN']).optional(),
  workflow_block_id: z.coerce.number().int().positive().optional(),
  order_in_block: z.coerce.number().int().positive().optional(),
  completion_mode: completionModeSchema.optional(),
  minimum_required: z.coerce.number().int().positive().nullable().optional(),
  assignments: z.array(z.object({
    assignment_type: z.enum(workflowAssignmentTypes),
    user_id: z.coerce.number().int().positive().nullable().optional(),
    department_id: z.coerce.number().int().positive().nullable().optional(),
    position_id: z.coerce.number().int().positive().nullable().optional(),
    role_label: z.string().min(1).nullable().optional(),
    quantity: z.coerce.number().int().positive().nullable().optional(),
  })).min(1).optional(),
  due_in_days: z.coerce.number().int().positive().optional(),
  is_required: z.boolean().optional(),
  conditions: z.any().optional(),
});

const reorderStepsSchema = z.object({
  steps: z.array(
    z.object({
      id: z.number().int().positive(),
      step_order: z.number().int().positive(),
    })
  ),
});

const reorderBlocksSchema = z.object({
  blocks: z.array(z.object({
    id: z.number().int().positive(),
    block_order: z.number().int().positive(),
  })).min(1),
});

const reorderBlockStepsSchema = z.object({
  steps: z.array(z.object({
    id: z.number().int().positive(),
    order_in_block: z.number().int().positive(),
  })).min(1),
});

const applyLayoutModeSchema = z.object({
  mode: z.enum(['SEQUENTIAL', 'PARALLEL']),
});

const idSchema = z.coerce.number().int().positive();

export class WorkflowsController {
  // Workflows
  list = async (req: Request, res: Response): Promise<void> => {
    const workflows = await workflowsService.listWorkflows(req.auth!.tenantId);
    res.json(ok({ workflows }));
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    const id = idSchema.parse(req.params.id);
    const workflow = await workflowsService.getWorkflow(
      id, 
      req.auth!.tenantId,
      req.auth!.userId // Pass userId for manager preview
    );
    res.json(ok({ workflow }));
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const body = createWorkflowSchema.parse(req.body) as { name: string; description?: string; document_type_id?: number | null; allow_workflow_override?: boolean; approval_mode?: WorkflowApprovalMode };
    const workflow = await workflowsService.createWorkflow(
      body,
      req.auth!.tenantId,
      req.auth!.userId
    );
    res.status(201).json(ok({ workflow }));
  };

  clone = async (req: Request, res: Response): Promise<void> => {
    const id = idSchema.parse(req.params.id);
    const body = cloneWorkflowSchema.parse(req.body);
    const workflow = await workflowsService.cloneWorkflow(id, body.name, req.auth!.tenantId, req.auth!.userId);
    res.status(201).json(ok({ workflow }));
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const id = idSchema.parse(req.params.id);
    const body = updateWorkflowSchema.parse(req.body);
    const workflow = await workflowsService.updateWorkflow(id, body, req.auth!.tenantId);
    res.json(ok({ workflow }));
  };

  delete = async (req: Request, res: Response): Promise<void> => {
    const id = idSchema.parse(req.params.id);
    await workflowsService.deleteWorkflow(id, req.auth!.tenantId);
    res.json(ok({ deleted: true }));
  };

  createBlock = async (req: Request, res: Response): Promise<void> => {
    const workflowId = idSchema.parse(req.params.id);
    const body = createBlockSchema.parse(req.body) as { name: string; completion_mode?: 'ALL' | 'ANY' | 'MINIMUM_N'; minimum_required?: number | null };
    const block = await workflowsService.createWorkflowBlock(workflowId, body, req.auth!.tenantId);
    res.status(201).json(ok({ block }));
  };

  applyLayoutMode = async (req: Request, res: Response): Promise<void> => {
    const workflowId = idSchema.parse(req.params.id);
    const { mode } = applyLayoutModeSchema.parse(req.body);
    const workflow = await workflowsService.applyWorkflowLayoutMode(
      workflowId,
      mode,
      req.auth!.tenantId,
    );
    res.json(ok({ workflow }));
  };

  updateBlock = async (req: Request, res: Response): Promise<void> => {
    const blockId = idSchema.parse(req.params.blockId);
    const block = await workflowsService.updateWorkflowBlock(blockId, updateBlockSchema.parse(req.body), req.auth!.tenantId);
    res.json(ok({ block }));
  };

  deleteBlock = async (req: Request, res: Response): Promise<void> => {
    const blockId = idSchema.parse(req.params.blockId);
    await workflowsService.deleteWorkflowBlock(blockId, req.auth!.tenantId);
    res.json(ok({ deleted: true }));
  };

  reorderBlocks = async (req: Request, res: Response): Promise<void> => {
    const workflowId = idSchema.parse(req.params.id);
    const body = reorderBlocksSchema.parse(req.body);
    const blocks = await workflowsService.reorderWorkflowBlocks(
      workflowId,
      body.blocks as { id: number; block_order: number }[],
      req.auth!.tenantId,
    );
    res.json(ok({ blocks }));
  };

  reorderBlockSteps = async (req: Request, res: Response): Promise<void> => {
    const workflowId = idSchema.parse(req.params.id);
    const blockId = idSchema.parse(req.params.blockId);
    const body = reorderBlockStepsSchema.parse(req.body);
    const steps = await workflowsService.reorderWorkflowBlockSteps(
      workflowId,
      blockId,
      body.steps as { id: number; order_in_block: number }[],
      req.auth!.tenantId,
    );
    res.json(ok({ steps }));
  };

  // Workflow Steps
  getSteps = async (req: Request, res: Response): Promise<void> => {
    const workflowId = idSchema.parse(req.params.id);
    const steps = await workflowsService.getWorkflowSteps(workflowId, req.auth!.tenantId);
    res.json(ok({ steps }));
  };

  createStep = async (req: Request, res: Response): Promise<void> => {
    const workflowId = idSchema.parse(req.params.id);
    const body = createStepSchema.parse(req.body) as unknown as {
      step_name: string;
      step_type: 'APPROVAL' | 'INTERNAL_ELECTRONIC_SIGN' | 'USB_TOKEN_SIGN' | 'EXTERNAL_SIGN';
      workflow_block_id?: number;
      order_in_block?: number;
      completion_mode?: 'ALL' | 'ANY' | 'MINIMUM_N';
      minimum_required?: number | null;
      assignments?: Array<{ assignment_type: 'USER' | 'MANAGER' | 'DEPARTMENT' | 'POSITION' | 'EXTERNAL_PLACEHOLDER'; user_id?: number | null; department_id?: number | null; position_id?: number | null; role_label?: string | null; quantity?: number | null }>;
      due_in_days?: number;
      is_required?: boolean;
      conditions?: unknown;
    };
    const step = await workflowsService.createWorkflowStep(
      workflowId,
      body,
      req.auth!.tenantId
    );
    res.status(201).json(ok({ step }));
  };

  updateStep = async (req: Request, res: Response): Promise<void> => {
    const stepId = idSchema.parse(req.params.stepId);
    const body = updateStepSchema.parse(req.body) as unknown as Parameters<typeof workflowsService.updateWorkflowStep>[1];
    const step = await workflowsService.updateWorkflowStep(stepId, body, req.auth!.tenantId);
    res.json(ok({ step }));
  };

  deleteStep = async (req: Request, res: Response): Promise<void> => {
    const stepId = idSchema.parse(req.params.stepId);
    await workflowsService.deleteWorkflowStep(stepId, req.auth!.tenantId);
    res.json(ok({ deleted: true }));
  };

  reorderSteps = async (req: Request, res: Response): Promise<void> => {
    const workflowId = idSchema.parse(req.params.id);
    const body = reorderStepsSchema.parse(req.body);
    const steps = await workflowsService.reorderWorkflowSteps(
      workflowId,
      body.steps as { id: number; step_order: number }[],
      req.auth!.tenantId
    );
    res.json(ok({ steps }));
  };

  // Helpers
  getAvailableApprovers = async (req: Request, res: Response): Promise<void> => {
    const approvers = await workflowsService.getAvailableApprovers(req.auth!.tenantId);
    res.json(ok(approvers));
  };
}

export const workflowsController = new WorkflowsController();
