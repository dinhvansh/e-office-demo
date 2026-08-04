import assert from "node:assert/strict";
import test from "node:test";
import { WorkflowStepType } from "@prisma/client";
import { persistenceFieldsForStepType, requireWorkflowStepType } from "../src/modules/workflows/workflowStepType";

test("Runtime V2 requires an explicit step type", () => {
  assert.equal(requireWorkflowStepType({ step_type: WorkflowStepType.USB_TOKEN_SIGN }), WorkflowStepType.USB_TOKEN_SIGN);
  assert.throws(() => requireWorkflowStepType({}), /step_type is required/);
});

test("step types have one centralized persistence projection", () => {
  assert.deepEqual(persistenceFieldsForStepType(WorkflowStepType.APPROVAL), { participant_role: "approver", signature_method: null });
  assert.deepEqual(persistenceFieldsForStepType(WorkflowStepType.INTERNAL_ELECTRONIC_SIGN), { participant_role: "signer", signature_method: "electronic" });
  assert.deepEqual(persistenceFieldsForStepType(WorkflowStepType.USB_TOKEN_SIGN), { participant_role: "signer", signature_method: "usb_token" });
  assert.deepEqual(persistenceFieldsForStepType(WorkflowStepType.EXTERNAL_SIGN), { participant_role: "external_signer", signature_method: "electronic" });
});
