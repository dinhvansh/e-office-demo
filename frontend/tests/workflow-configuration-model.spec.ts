import { expect, test } from "@playwright/test";
import {
  emptyAssignment, validBlockPolicy, validStep, type Step, type WorkflowBlock,
} from "../features/workflows/model/configuration";

const step: Step = {
  step_name: "Duyệt đề nghị",
  step_type: "APPROVAL",
  assignments: [{ assignment_type: "MANAGER" }, { assignment_type: "USER", user_id: 8 }],
};
const block: WorkflowBlock = {
  id: 7, name: "Kiểm tra", block_order: 1, completion_mode: "MINIMUM_N",
  steps: [step, { ...step, step_name: "Đối chiếu" }, { ...step, step_name: "Xác nhận" }],
};

test("each internal step needs a participant and external signing starts with one placeholder", () => {
  for (const step_type of ["APPROVAL", "INTERNAL_ELECTRONIC_SIGN", "USB_TOKEN_SIGN"] as const) {
    const assignment = emptyAssignment(step_type);
    expect(assignment).toEqual({ assignment_type: "USER" });
    expect(validStep({ ...step, step_type, assignments: [assignment] })).toBe(false);
    expect(validStep({ ...step, step_type, assignments: [{ ...assignment, user_id: 8 }] })).toBe(true);
  }
  const external = emptyAssignment("EXTERNAL_SIGN");
  expect(external).toEqual({ assignment_type: "EXTERNAL_PLACEHOLDER", quantity: 1 });
  expect(validStep({ ...step, step_type: "EXTERNAL_SIGN", assignments: [external] })).toBe(true);
  expect(validStep({ ...step, assignments: [] })).toBe(false);
  expect(validStep({ ...step, step_name: "  " })).toBe(false);
});

test("MINIMUM_N counts assignments for a step and steps for a block", () => {
  for (const minimum_required of [undefined, null, -1, 0, 1.5, 1, 2, 3, 4]) {
    expect(validStep({ ...step, completion_mode: "MINIMUM_N", minimum_required }))
      .toBe(minimum_required === 1 || minimum_required === 2);
    expect(validBlockPolicy({ ...block, minimum_required }))
      .toBe(minimum_required === 1 || minimum_required === 2 || minimum_required === 3);
  }
  expect(validBlockPolicy({ ...block, steps: [], minimum_required: 1 })).toBe(false);
});

test("ALL and ANY do not require a numeric threshold", () => {
  for (const completion_mode of ["ALL", "ANY"] as const) {
    expect(validStep({ ...step, completion_mode })).toBe(true);
    expect(validBlockPolicy({ ...block, completion_mode })).toBe(true);
  }
});

test("every assignment must match the step and have its own target", () => {
  expect(validStep({ ...step, due_in_days: 0 })).toBe(false);
  expect(validStep({ ...step, assignments: [{ assignment_type: "USER", user_id: -1 }] })).toBe(false);
  expect(validStep({ ...step, assignments: [...step.assignments, { assignment_type: "POSITION" }] })).toBe(false);
  expect(validStep({ ...step, assignments: [{ assignment_type: "DEPARTMENT", user_id: 4 }] })).toBe(false);
  expect(validStep({ ...step, assignments: [emptyAssignment("EXTERNAL_SIGN")] })).toBe(false);
  expect(validStep({ ...step, step_type: "EXTERNAL_SIGN" })).toBe(false);
  expect(validStep({ ...step, assignments: [{ assignment_type: "POSITION", position_id: 2 }] })).toBe(true);
});
