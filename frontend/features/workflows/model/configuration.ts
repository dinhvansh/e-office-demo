import type { WorkflowAssignment, WorkflowRuntimeStepType } from "@/lib/workflow-runtime-ux";

export type Step = {
  id?: number;
  step_name: string;
  step_order?: number;
  step_type: WorkflowRuntimeStepType;
  assignments: WorkflowAssignment[];
  due_in_days?: number;
  description?: string | null;
  is_required?: boolean;
  approver_name?: string;
  approver_email?: string;
  workflow_block_id?: number;
  order_in_block?: number;
  completion_mode?: CompletionMode;
  minimum_required?: number | null;
};
export type CompletionMode = "ALL" | "ANY" | "MINIMUM_N";
export type FlowLayoutMode = "SEQUENTIAL" | "PARALLEL" | "HYBRID";
export type WorkflowBlock = {
  id: number;
  block_order: number;
  name: string;
  completion_mode: CompletionMode;
  minimum_required?: number | null;
  steps: Step[];
};
export type Flow = {
  id: number;
  name: string;
  description?: string | null;
  document_type_id?: number | null;
  document_type?: { id?: number; name: string; code?: string | null } | null;
  allow_workflow_override?: boolean;
  is_active: boolean;
  steps: Step[];
  blocks?: WorkflowBlock[];
  created_at?: string;
  updated_at?: string;
};
export type WizardStep = 1 | 2 | 3;
export type DocumentType = {
  id: number;
  name: string;
  default_workflow_id?: number | null;
  allow_workflow_override?: boolean;
};
export type WorkflowMetadata = {
  name: string;
  description: string;
  document_type_id?: number | null;
  allow_workflow_override: boolean;
};
export type WorkflowUser = {
  id: number;
  email: string;
  full_name?: string | null;
  avatar_url?: string | null;
  position?: { id: number; name: string; code?: string | null } | null;
};
export type WorkflowDepartment = {
  id: number;
  name: string;
  manager?: { full_name?: string | null; email?: string | null } | null;
};
export type WorkflowPosition = { id: number; name: string };

export function emptyAssignment(type: WorkflowRuntimeStepType): WorkflowAssignment {
  return type === "EXTERNAL_SIGN"
    ? { assignment_type: "EXTERNAL_PLACEHOLDER", quantity: 1 }
    : { assignment_type: "USER" };
}
export function validStep(step: Step) {
  const a = step.assignments[0];
  return Boolean(
    step.step_name.trim() &&
    a &&
    (a.assignment_type === "MANAGER" ||
      a.assignment_type === "EXTERNAL_PLACEHOLDER" ||
      a.user_id ||
      a.department_id ||
      a.position_id) &&
    (step.completion_mode !== "MINIMUM_N" ||
      (Number.isInteger(step.minimum_required) &&
        Number(step.minimum_required) >= 1 &&
        Number(step.minimum_required) <= step.assignments.length)),
  );
}
export function validBlockPolicy(block: WorkflowBlock) {
  return block.completion_mode !== "MINIMUM_N" || (
    Number.isInteger(block.minimum_required) &&
    Number(block.minimum_required) >= 1 &&
    Number(block.minimum_required) <= block.steps.length
  );
}
