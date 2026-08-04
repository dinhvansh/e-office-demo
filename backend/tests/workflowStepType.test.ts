import assert from "node:assert/strict";
import test from "node:test";
import { WorkflowStepType } from "@prisma/client";
import { legacyFieldsForStepType, requireWorkflowStepType, resolveWorkflowStepType } from "../src/modules/workflows/workflowStepType";

test("legacy approval and missing role map to APPROVAL", () => {
  assert.equal(requireWorkflowStepType({ participant_role: "approver" }), WorkflowStepType.APPROVAL);
  assert.equal(requireWorkflowStepType({}), WorkflowStepType.APPROVAL);
});

test("legacy electronic and USB signer mappings are explicit", () => {
  assert.equal(
    requireWorkflowStepType({ participant_role: "signer", signature_method: "electronic" }),
    WorkflowStepType.INTERNAL_ELECTRONIC_SIGN,
  );
  assert.equal(
    requireWorkflowStepType({ participant_role: "signer", signature_method: "usb_token" }),
    WorkflowStepType.USB_TOKEN_SIGN,
  );
});

test("external mapping requires an explicit external role", () => {
  assert.equal(
    requireWorkflowStepType({ participant_role: "external_placeholder" }),
    WorkflowStepType.EXTERNAL_SIGN,
  );
  assert.equal(resolveWorkflowStepType({ participant_role: "signer" }).status, "UNRESOLVED");
  assert.equal(resolveWorkflowStepType({ participant_role: "signer", signature_method: "unknown" }).status, "UNRESOLVED");
});

test("explicit V2 type wins over legacy fields", () => {
  const result = resolveWorkflowStepType({
    step_type: WorkflowStepType.USB_TOKEN_SIGN,
    participant_role: "approver",
  });
  assert.deepEqual(result, { status: "RESOLVED", stepType: WorkflowStepType.USB_TOKEN_SIGN, source: "explicit" });
});

test("V2 step types have one centralized temporary legacy projection", () => {
  assert.deepEqual(legacyFieldsForStepType(WorkflowStepType.APPROVAL), { participant_role: "approver", signature_method: null });
  assert.deepEqual(legacyFieldsForStepType(WorkflowStepType.INTERNAL_ELECTRONIC_SIGN), { participant_role: "signer", signature_method: "electronic" });
  assert.deepEqual(legacyFieldsForStepType(WorkflowStepType.USB_TOKEN_SIGN), { participant_role: "signer", signature_method: "usb_token" });
  assert.deepEqual(legacyFieldsForStepType(WorkflowStepType.EXTERNAL_SIGN), { participant_role: "external_signer", signature_method: "electronic" });
});
