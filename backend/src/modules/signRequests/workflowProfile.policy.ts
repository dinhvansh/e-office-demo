import { WorkflowStepType } from '@prisma/client';

export type WorkflowProfile = {
  has_approval: boolean;
  has_signing: boolean;
  has_internal_electronic_sign: boolean;
  has_usb_token_sign: boolean;
  has_external_sign: boolean;
  submit_intent: 'APPROVAL_ONLY' | 'SIGN_ONLY' | 'APPROVAL_AND_SIGN';
};

export function buildWorkflowProfile(steps: ReadonlyArray<{ step_type: WorkflowStepType | string }>): WorkflowProfile {
  const hasApproval = steps.some((step) => step.step_type === WorkflowStepType.APPROVAL);
  const hasInternalElectronicSign = steps.some((step) => step.step_type === WorkflowStepType.INTERNAL_ELECTRONIC_SIGN);
  const hasUsbTokenSign = steps.some((step) => step.step_type === WorkflowStepType.USB_TOKEN_SIGN);
  const hasExternalSign = steps.some((step) => step.step_type === WorkflowStepType.EXTERNAL_SIGN);
  const hasSigning = hasInternalElectronicSign || hasUsbTokenSign || hasExternalSign;
  return {
    has_approval: hasApproval,
    has_signing: hasSigning,
    has_internal_electronic_sign: hasInternalElectronicSign,
    has_usb_token_sign: hasUsbTokenSign,
    has_external_sign: hasExternalSign,
    submit_intent: hasApproval && hasSigning
      ? 'APPROVAL_AND_SIGN'
      : hasSigning
        ? 'SIGN_ONLY'
        : 'APPROVAL_ONLY',
  };
}
