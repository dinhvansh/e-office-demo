import { ApiError } from "../../core/errors/api-error";

export const workflowApprovalModes = ["sequential"] as const;
export type WorkflowApprovalMode = "sequential" | "parallel";

export function normalizeWorkflowApprovalMode(value?: string | null): WorkflowApprovalMode {
  const mode = value ?? "sequential";
  if (!workflowApprovalModes.includes(mode as "sequential")) {
    throw ApiError.badRequest("Invalid workflow approval mode", "WORKFLOW_APPROVAL_MODE_INVALID");
  }
  return mode as WorkflowApprovalMode;
}
