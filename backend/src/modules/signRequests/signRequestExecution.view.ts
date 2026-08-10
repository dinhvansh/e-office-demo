import { WorkflowStepType, WorkflowTaskStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';

export type SignRequestAvailableAction =
  | 'VIEW'
  | 'EDIT_DRAFT'
  | 'PLACE_FIELDS'
  | 'SEND'
  | 'DELETE_DRAFT'
  | 'CANCEL'
  | 'ARCHIVE'
  | 'REMIND'
  | 'APPROVE'
  | 'REJECT'
  | 'INTERNAL_SIGN'
  | 'USB_TOKEN_SIGN'
  | 'RETRY_ARTIFACT';

export type RuntimeExecutionView = {
  instance_id: number;
  run_number: number;
  runtime_status: string;
  started_at: Date;
  completed_at: Date | null;
  current_step: {
    id: number;
    order: number;
    name: string;
    step_type: WorkflowStepType;
    status: string;
  } | null;
  active_actors: Array<{ participant_id: number; user_id: number | null; name: string; email: string | null }>;
  completed_tasks: number;
  total_tasks: number;
  steps: Array<{
    id: number;
    order: number;
    name: string;
    description: string | null;
    step_type: WorkflowStepType;
    status: string;
    due_in_days: number | null;
    activated_at: Date | null;
    completed_at: Date | null;
    participants: Array<{
      id: number;
      user_id: number | null;
      name: string;
      email: string | null;
      organization: string | null;
      role_label: string | null;
      task_id: number | null;
      task_status: string | null;
      due_at: Date | null;
      acted_at: Date | null;
      comment?: string | null;
      signing_method: WorkflowStepType | null;
    }>;
  }>;
};

function participantName(participant: {
  external_name: string | null;
  external_email: string | null;
  role_label: string | null;
  user: { full_name: string | null; email: string } | null;
}) {
  return participant.user?.full_name
    || participant.user?.email
    || participant.external_name
    || participant.external_email
    || participant.role_label
    || 'Người xử lý';
}
export async function loadLatestRuntimeExecutions(
  documentIds: number[],
  tenantId: number,
): Promise<Map<number, RuntimeExecutionView>> {
  if (documentIds.length === 0) return new Map();
  const instances = await prisma.workflow_instances.findMany({
    where: { tenant_id: tenantId, document_id: { in: documentIds } },
    orderBy: [{ document_id: 'asc' }, { run_number: 'desc' }],
    include: {
      instance_steps: {
        orderBy: { step_order: 'asc' },
        include: {
          participants: {
            orderBy: { id: 'asc' },
            include: { user: { select: { id: true, full_name: true, email: true } } },
          },
          tasks: { orderBy: { id: 'asc' }, include: { approval_detail: { select: { comment: true } } } },
        },
      },
    },
  });
  const views = new Map<number, RuntimeExecutionView>();
  for (const instance of instances) {
    if (views.has(instance.document_id)) continue;
    const steps = instance.instance_steps.map((step) => ({
      id: step.id,
      order: step.step_order,
      name: step.name,
      description: step.description,
      step_type: step.step_type,
      status: step.status,
      due_in_days: step.due_in_days,
      activated_at: step.activated_at,
      completed_at: step.completed_at,
      participants: step.participants.map((participant) => {
        const task = step.tasks.find((item) => item.workflow_instance_participant_id === participant.id) || null;
        return {
          id: participant.id,
          user_id: participant.user_id,
          name: participantName(participant),
          email: participant.user?.email || participant.external_email,
          organization: participant.external_organization,
          role_label: participant.role_label,
          task_id: task?.id ?? null,
          task_status: task?.status ?? null,
          due_at: task?.due_at ?? null,
          acted_at: task?.completed_at || task?.rejected_at || task?.cancelled_at || null,
          comment: task?.approval_detail?.comment || null,
          signing_method: step.step_type === WorkflowStepType.APPROVAL ? null : step.step_type,
        };
      }),
    }));
    const allParticipants = steps.flatMap((step) => step.participants);
    const activeStep = steps.find((step) => step.status === 'ACTIVE') || null;
    views.set(instance.document_id, {
      instance_id: instance.id,
      run_number: instance.run_number,
      runtime_status: instance.runtime_status || instance.status,
      started_at: instance.started_at,
      completed_at: instance.completed_at,
      current_step: activeStep ? {
        id: activeStep.id,
        order: activeStep.order,
        name: activeStep.name,
        step_type: activeStep.step_type,
        status: activeStep.status,
      } : null,
      active_actors: allParticipants
        .filter((participant) => participant.task_status === WorkflowTaskStatus.ACTIVE)
        .map((participant) => ({
          participant_id: participant.id,
          user_id: participant.user_id,
          name: participant.name,
          email: participant.email,
        })),
      completed_tasks: allParticipants.filter((participant) => participant.task_status === WorkflowTaskStatus.COMPLETED).length,
      total_tasks: allParticipants.filter((participant) => participant.task_id !== null).length,
      steps,
    });
  }
  return views;
}

export function buildAvailableActions(input: {
  requestStatus: string | null | undefined;
  documentStatus?: string | null;
  canManage: boolean;
  userId?: number;
  execution?: RuntimeExecutionView | null;
  hasSigning: boolean;
}): SignRequestAvailableAction[] {
  const actions = new Set<SignRequestAvailableAction>(['VIEW']);
  const status = (input.requestStatus || 'draft').toLowerCase();
  if (input.canManage && ['draft', 'rejected', 'cancelled'].includes(status)) {
    actions.add('EDIT_DRAFT');
    actions.add('SEND');
    actions.add('DELETE_DRAFT');
    if (input.hasSigning) actions.add('PLACE_FIELDS');
  }
  if (input.canManage && ['pending', 'pending_approval', 'pending_signature', 'in_progress'].includes(status)) {
    actions.add('CANCEL');
    actions.add('REMIND');
  }
  if (input.canManage && ['rejected', 'cancelled'].includes(status)) actions.add('ARCHIVE');
  if (input.canManage && status === 'artifact_failed') actions.add('RETRY_ARTIFACT');

  if (input.userId && input.execution) {
    for (const step of input.execution.steps) {
      for (const participant of step.participants) {
        if (participant.user_id !== input.userId || participant.task_status !== WorkflowTaskStatus.ACTIVE) continue;
        if (step.step_type === WorkflowStepType.APPROVAL) {
          actions.add('APPROVE');
          actions.add('REJECT');
        } else if (step.step_type === WorkflowStepType.INTERNAL_ELECTRONIC_SIGN) {
          actions.add('INTERNAL_SIGN');
        } else if (step.step_type === WorkflowStepType.USB_TOKEN_SIGN) {
          actions.add('USB_TOKEN_SIGN');
        }
      }
    }
  }
  return [...actions];
}
