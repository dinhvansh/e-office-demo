import { WorkflowStepType } from '@prisma/client';

export function requireWorkflowStepType(input: { step_type?: WorkflowStepType | null }): WorkflowStepType {
  if (!input.step_type) throw new Error('Workflow Runtime V2 step_type is required');
  return input.step_type;
}
