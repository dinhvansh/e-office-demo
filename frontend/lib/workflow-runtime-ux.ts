export type WorkflowRuntimeStepType =
  | 'APPROVAL'
  | 'INTERNAL_ELECTRONIC_SIGN'
  | 'USB_TOKEN_SIGN'
  | 'EXTERNAL_SIGN';

type LegacyWorkflowStep = {
  step_type?: WorkflowRuntimeStepType | null;
  participant_role?: 'approver' | 'signer' | null;
  signature_method?: 'electronic' | 'usb_token' | null;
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

export function resolveWorkflowStepType(step: LegacyWorkflowStep): WorkflowRuntimeStepType {
  if (step.step_type) return step.step_type;
  if (step.participant_role !== 'signer') return 'APPROVAL';
  return step.signature_method === 'usb_token' ? 'USB_TOKEN_SIGN' : 'INTERNAL_ELECTRONIC_SIGN';
}

export function getWorkflowStepTypeLabel(step: LegacyWorkflowStep, short = false): string {
  const metadata = WORKFLOW_STEP_UX[resolveWorkflowStepType(step)];
  return short ? metadata.shortLabel : metadata.label;
}

export function getWorkflowAssignmentLabel(step: LegacyWorkflowStep & {
  assignee_type?: string | null;
  approver_type?: string | null;
}): string {
  if (resolveWorkflowStepType(step) === 'EXTERNAL_SIGN') {
    return 'Người ký bên ngoài · nhập khi tạo trình ký';
  }

  switch (step.assignee_type || step.approver_type) {
    case 'specific_user':
    case 'user':
      return 'Người dùng cụ thể';
    case 'department_manager':
    case 'department':
      return 'Trưởng phòng ban';
    case 'position_in_department':
    case 'position':
      return 'Chức danh trong phòng ban';
    case 'direct_manager':
    case 'manager':
      return 'Quản lý trực tiếp';
    case 'role':
      return 'Vai trò legacy · cần cấu hình lại';
    default:
      return 'Chưa xác định người xử lý';
  }
}

export function getWorkflowTypeSummary(steps: LegacyWorkflowStep[]): string {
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
