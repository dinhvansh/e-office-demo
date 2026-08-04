import { WorkflowStepType } from "@prisma/client";

export function requireWorkflowStepType(input: { step_type?: WorkflowStepType | null }): WorkflowStepType {
  if (!input.step_type) {
    throw new Error("Workflow Runtime V2 step_type is required");
  }
  return input.step_type;
}

// These columns remain a storage projection until their physical removal.
// Runtime behavior must only branch on step_type.
export function persistenceFieldsForStepType(stepType: WorkflowStepType) {
  switch (stepType) {
    case WorkflowStepType.APPROVAL: return { participant_role: "approver", signature_method: null };
    case WorkflowStepType.INTERNAL_ELECTRONIC_SIGN: return { participant_role: "signer", signature_method: "electronic" };
    case WorkflowStepType.USB_TOKEN_SIGN: return { participant_role: "signer", signature_method: "usb_token" };
    case WorkflowStepType.EXTERNAL_SIGN: return { participant_role: "external_signer", signature_method: "electronic" };
  }
}
