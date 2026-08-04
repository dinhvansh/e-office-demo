import type { MessageShape } from "../../types";
import { workflow as vi } from "../vi/workflow";

export const workflow = {
  "workflow.preview.loading": "Loading workflow...",
  "workflow.preview.title": "Approval workflow",
  "workflow.preview.steps": "{count} steps",
  "workflow.preview.missingApprover": "Approver information is unavailable",
  "workflow.preview.approverType.user": "User",
  "workflow.preview.approverType.role": "Role",
  "workflow.preview.approverType.department": "Department",
  "workflow.preview.approverType.manager": "Manager",
  "workflow.preview.dueInDays": "{count} days",
  "workflow.flow.column": "Approval flow",
  "workflow.flow.stepCount": "{count} approval steps",
  "workflow.flow.empty": "No approval steps configured",
  "workflow.flow.view": "View flow",
  "workflow.flow.viewFor": "View flow for {name}",
  "workflow.flow.dialogTitle": "Approval flow: {name}",
  "workflow.flow.stepFallback": "Step {index}",
  "workflow.flow.documentType": "Type: {name}",
} satisfies MessageShape<typeof vi>;
