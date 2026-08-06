export type WorkflowRuntimeStepType =
  | 'APPROVAL'
  | 'INTERNAL_ELECTRONIC_SIGN'
  | 'USB_TOKEN_SIGN'
  | 'EXTERNAL_SIGN';

export type WorkflowAssignment = {
  assignment_type: 'USER' | 'MANAGER' | 'DEPARTMENT' | 'POSITION' | 'EXTERNAL_PLACEHOLDER';
  user_id?: number | null;
  department_id?: number | null;
  position_id?: number | null;
  role_label?: string | null;
  quantity?: number | null;
};

type RuntimeWorkflowStep = {
  step_type?: WorkflowRuntimeStepType | null;
  assignments?: WorkflowAssignment[] | null;
};

export const WORKFLOW_STEP_UX: Record<WorkflowRuntimeStepType, {
  label: string;
  shortLabel: string;
  badgeClassName: string;
  nodeClassName: string;
}> = {
  APPROVAL: {
    label: 'Phê duyệt',
    shortLabel: 'Phê duyệt',
    badgeClassName: 'border-amber-200 bg-amber-50 text-amber-800',
    nodeClassName: 'border-amber-200 bg-amber-50/70',
  },
  INTERNAL_ELECTRONIC_SIGN: {
    label: 'Ký điện tử nội bộ',
    shortLabel: 'Ký điện tử',
    badgeClassName: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    nodeClassName: 'border-emerald-200 bg-emerald-50/70',
  },
  USB_TOKEN_SIGN: {
    label: 'Ký số bằng USB Token',
    shortLabel: 'Ký số USB Token',
    badgeClassName: 'border-blue-200 bg-blue-50 text-blue-800',
    nodeClassName: 'border-blue-200 bg-blue-50/70',
  },
  EXTERNAL_SIGN: {
    label: 'Ký ngoài hệ thống',
    shortLabel: 'Ký ngoài',
    badgeClassName: 'border-violet-200 bg-violet-50 text-violet-800',
    nodeClassName: 'border-violet-200 bg-violet-50/70',
  },
};

export function resolveWorkflowStepType(step: RuntimeWorkflowStep): WorkflowRuntimeStepType {
  if (!step.step_type) throw new Error('Workflow Runtime V2 step_type is required');
  return step.step_type;
}

export function getWorkflowStepTypeLabel(step: RuntimeWorkflowStep, short = false): string {
  const metadata = WORKFLOW_STEP_UX[resolveWorkflowStepType(step)];
  return short ? metadata.shortLabel : metadata.label;
}

export function getWorkflowAssignmentLabel(step: RuntimeWorkflowStep): string {
  if (resolveWorkflowStepType(step) === 'EXTERNAL_SIGN') {
    return 'Người ký bên ngoài · nhập khi tạo trình ký';
  }

  switch (step.assignments?.[0]?.assignment_type) {
    case 'USER':
      return 'Người dùng cụ thể';
    case 'DEPARTMENT':
      return 'Trưởng phòng ban';
    case 'POSITION':
      return 'Chức danh trong phòng ban';
    case 'MANAGER':
      return 'Quản lý trực tiếp';
    default:
      return 'Chưa xác định người xử lý';
  }
}

export function getWorkflowTypeSummary(steps: RuntimeWorkflowStep[]): string {
  const labels = steps
    .map((step) => getWorkflowStepTypeLabel(step, true))
    .filter((label, index, values) => values.indexOf(label) === index);
  return labels.join(' → ');
}

export function getWorkflowDisplayStatus(workflow: { is_active: boolean; steps?: unknown[] | null }) {
  if (!workflow.steps?.length) {
    return {
      key: 'needs_setup' as const,
      label: 'Cần cấu hình',
      className: 'border-amber-200 bg-amber-50 text-amber-800',
    };
  }

  return workflow.is_active
    ? { key: 'active' as const, label: 'Đang hoạt động', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' }
    : { key: 'paused' as const, label: 'Tạm dừng', className: 'border-slate-200 bg-slate-100 text-slate-700' };
}
