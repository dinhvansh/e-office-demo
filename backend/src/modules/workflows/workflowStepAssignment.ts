import { WorkflowAssignmentType } from '@prisma/client';

export const workflowAssignmentTypes = [
  'USER',
  'MANAGER',
  'DEPARTMENT',
  'POSITION',
  'EXTERNAL_PLACEHOLDER',
] as const;

export type WorkflowAssignmentInput = {
  assignment_type: WorkflowAssignmentType;
  user_id?: number | null;
  department_id?: number | null;
  position_id?: number | null;
  role_label?: string | null;
  quantity?: number | null;
};

export function normalizeWorkflowAssignment(input: WorkflowAssignmentInput): WorkflowAssignmentInput {
  const assignment = {
    ...input,
    user_id: input.user_id ?? null,
    department_id: input.department_id ?? null,
    position_id: input.position_id ?? null,
    role_label: input.role_label ?? null,
    quantity: input.quantity ?? null,
  };

  switch (assignment.assignment_type) {
    case WorkflowAssignmentType.USER:
      if (!assignment.user_id) throw new Error('USER assignment requires user_id');
      return { ...assignment, department_id: null, position_id: null };
    case WorkflowAssignmentType.DEPARTMENT:
      if (!assignment.department_id) throw new Error('DEPARTMENT assignment requires department_id');
      return { ...assignment, user_id: null, position_id: null };
    case WorkflowAssignmentType.POSITION:
      if (!assignment.position_id) throw new Error('POSITION assignment requires position_id');
      return { ...assignment, user_id: null, department_id: null };
    case WorkflowAssignmentType.MANAGER:
      return { ...assignment, user_id: null, department_id: null, position_id: null };
    case WorkflowAssignmentType.EXTERNAL_PLACEHOLDER:
      return { ...assignment, user_id: null, department_id: null, position_id: null, quantity: assignment.quantity ?? 1 };
  }
}
