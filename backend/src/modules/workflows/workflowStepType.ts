import { WorkflowStepType } from "@prisma/client";

export type LegacyWorkflowStepInput = {
  participant_role?: string | null;
  signature_method?: string | null;
};

export type WorkflowStepTypeResolution =
  | { status: "RESOLVED"; stepType: WorkflowStepType; source: "legacy" | "explicit" }
  | { status: "UNRESOLVED"; reason: string };

const normalize = (value: string | null | undefined) => value?.trim().toLowerCase() || null;

export function resolveWorkflowStepType(input: LegacyWorkflowStepInput & { step_type?: WorkflowStepType | null }): WorkflowStepTypeResolution {
  if (input.step_type) return { status: "RESOLVED", stepType: input.step_type, source: "explicit" };

  const role = normalize(input.participant_role);
  const method = normalize(input.signature_method);

  if (!role || role === "approver") {
    return { status: "RESOLVED", stepType: WorkflowStepType.APPROVAL, source: "legacy" };
  }

  if (role === "signer") {
    if (method === "electronic") {
      return { status: "RESOLVED", stepType: WorkflowStepType.INTERNAL_ELECTRONIC_SIGN, source: "legacy" };
    }
    if (method === "usb_token") {
      return { status: "RESOLVED", stepType: WorkflowStepType.USB_TOKEN_SIGN, source: "legacy" };
    }
    return { status: "UNRESOLVED", reason: "signer_missing_or_unknown_signature_method" };
  }

  if (["external", "external_signer", "external_placeholder"].includes(role)) {
    return { status: "RESOLVED", stepType: WorkflowStepType.EXTERNAL_SIGN, source: "legacy" };
  }

  return { status: "UNRESOLVED", reason: `unknown_participant_role:${role}` };
}

export function requireWorkflowStepType(input: LegacyWorkflowStepInput & { step_type?: WorkflowStepType | null }): WorkflowStepType {
  const result = resolveWorkflowStepType(input);
  if (result.status === "UNRESOLVED") {
    throw new Error(`Workflow step type unresolved: ${result.reason}`);
  }
  return result.stepType;
}

export function legacyFieldsForStepType(stepType: WorkflowStepType) {
  switch (stepType) {
    case WorkflowStepType.APPROVAL: return { participant_role: "approver", signature_method: null };
    case WorkflowStepType.INTERNAL_ELECTRONIC_SIGN: return { participant_role: "signer", signature_method: "electronic" };
    case WorkflowStepType.USB_TOKEN_SIGN: return { participant_role: "signer", signature_method: "usb_token" };
    case WorkflowStepType.EXTERNAL_SIGN: return { participant_role: "external_signer", signature_method: "electronic" };
  }
}
