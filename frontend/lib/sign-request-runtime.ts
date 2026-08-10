export type WorkflowRuntimeStepType = 'APPROVAL' | 'INTERNAL_ELECTRONIC_SIGN' | 'USB_TOKEN_SIGN' | 'EXTERNAL_SIGN';

export type WorkflowProfile = {
  has_approval: boolean;
  has_signing: boolean;
  has_internal_electronic_sign: boolean;
  has_usb_token_sign: boolean;
  has_external_sign: boolean;
  submit_intent: 'APPROVAL_ONLY' | 'SIGN_ONLY' | 'APPROVAL_AND_SIGN';
};

export type SignRequestAvailableAction =
  | 'VIEW' | 'EDIT_DRAFT' | 'PLACE_FIELDS' | 'SEND' | 'DELETE_DRAFT'
  | 'CANCEL' | 'ARCHIVE' | 'REMIND' | 'APPROVE' | 'REJECT'
  | 'INTERNAL_SIGN' | 'USB_TOKEN_SIGN' | 'RETRY_ARTIFACT';

export type RuntimeExecutionSummary = {
  instance_id: number;
  run_number: number;
  runtime_status: string;
  current_step: { id: number; order: number; name: string; step_type: WorkflowRuntimeStepType; status: string } | null;
  active_actors: Array<{ participant_id: number; user_id: number | null; name: string; email: string | null }>;
  completed_tasks: number;
  total_tasks: number;
};

export type RuntimeExecutionView = RuntimeExecutionSummary & {
  started_at: string;
  completed_at: string | null;
  steps: Array<{
    id: number;
    order: number;
    name: string;
    description: string | null;
    step_type: WorkflowRuntimeStepType;
    status: string;
    due_in_days: number | null;
    activated_at: string | null;
    completed_at: string | null;
    participants: Array<{
      id: number;
      user_id: number | null;
      name: string;
      email: string | null;
      organization: string | null;
      role_label: string | null;
      task_id: number | null;
      task_status: string | null;
      due_at: string | null;
      acted_at: string | null;
      comment?: string | null;
      signing_method: WorkflowRuntimeStepType | null;
    }>;
  }>;
};

export function buildWorkflowProfile(steps: ReadonlyArray<{ step_type: WorkflowRuntimeStepType }>): WorkflowProfile {
  const hasApproval = steps.some((step) => step.step_type === 'APPROVAL');
  const hasInternalElectronicSign = steps.some((step) => step.step_type === 'INTERNAL_ELECTRONIC_SIGN');
  const hasUsbTokenSign = steps.some((step) => step.step_type === 'USB_TOKEN_SIGN');
  const hasExternalSign = steps.some((step) => step.step_type === 'EXTERNAL_SIGN');
  const hasSigning = hasInternalElectronicSign || hasUsbTokenSign || hasExternalSign;
  return {
    has_approval: hasApproval,
    has_signing: hasSigning,
    has_internal_electronic_sign: hasInternalElectronicSign,
    has_usb_token_sign: hasUsbTokenSign,
    has_external_sign: hasExternalSign,
    submit_intent: hasApproval && hasSigning ? 'APPROVAL_AND_SIGN' : hasSigning ? 'SIGN_ONLY' : 'APPROVAL_ONLY',
  };
}

export const submitIntentLabel: Record<WorkflowProfile['submit_intent'], string> = {
  APPROVAL_ONLY: 'Gửi phê duyệt',
  SIGN_ONLY: 'Gửi ký',
  APPROVAL_AND_SIGN: 'Gửi phê duyệt và ký',
};

export const runtimeStepLabel: Record<WorkflowRuntimeStepType, string> = {
  APPROVAL: 'Phê duyệt',
  INTERNAL_ELECTRONIC_SIGN: 'Ký điện tử',
  USB_TOKEN_SIGN: 'Ký số USB Token',
  EXTERNAL_SIGN: 'Ký ngoài hệ thống',
};
