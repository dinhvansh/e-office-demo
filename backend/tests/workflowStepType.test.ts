import assert from "node:assert/strict";
import test from "node:test";
import { WorkflowStepType } from "@prisma/client";
import { requireWorkflowStepType } from "../src/modules/workflows/workflowStepType";

test("Runtime V2 requires an explicit step type", () => {
  assert.equal(requireWorkflowStepType({ step_type: WorkflowStepType.USB_TOKEN_SIGN }), WorkflowStepType.USB_TOKEN_SIGN);
  assert.throws(() => requireWorkflowStepType({}), /step_type is required/);
});

test("Runtime V2 accepts every explicit supported step type", () => {
  for (const stepType of Object.values(WorkflowStepType)) {
    assert.equal(requireWorkflowStepType({ step_type: stepType }), stepType);
  }
});
