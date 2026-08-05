import type { MessageShape } from "../../types";
import { workflow as vi } from "../vi/workflow";

export const workflow = {
  "workflow.preview.loading": "Loading workflow...",
  "workflow.preview.title": "Processing flow",
  "workflow.preview.steps": "{count} steps",
  "workflow.preview.missingApprover": "Processor information is unavailable",
  "workflow.preview.approverType.user": "User",
  "workflow.preview.approverType.role": "Role",
  "workflow.preview.approverType.department": "Department",
  "workflow.preview.approverType.manager": "Manager",
  "workflow.preview.dueInDays": "{count} days",
  "workflow.flow.column": "Flow configuration",
  "workflow.flow.stepCount": "{count} processing steps",
  "workflow.flow.empty": "No processing steps configured",
  "workflow.flow.view": "View flow",
  "workflow.flow.viewFor": "View flow for {name}",
  "workflow.flow.dialogTitle": "Processing flow: {name}",
  "workflow.flow.stepFallback": "Step {index}",
  "workflow.flow.documentType": "Type: {name}",
} satisfies MessageShape<typeof vi>;
