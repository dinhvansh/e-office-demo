import assert from "node:assert/strict";
import test from "node:test";
import { draftConfigSchema } from "../src/modules/signRequests/signRequests.controller";

test("draft workflow accepts the Runtime V2 external signer placeholder", () => {
  const parsed = draftConfigSchema.parse({
    message: "Please sign",
    signers: [{ id: 41, email: "partner@example.test", name: "External partner" }],
    workflow_steps: [
      {
        step_name: "Internal approval",
        step_type: "APPROVAL",
        assignments: [{ assignment_type: "USER", user_id: 7 }],
        order: 1,
      },
      {
        step_name: "External signature",
        step_type: "EXTERNAL_SIGN",
        assignments: [{ assignment_type: "EXTERNAL_PLACEHOLDER", role_label: "Customer", quantity: 1 }],
        order: 2,
      },
    ],
  });

  assert.equal(parsed.workflow_steps?.[1].assignments[0].assignment_type, "EXTERNAL_PLACEHOLDER");
  assert.equal(parsed.signers[0].id, 41);
});

test("draft workflow rejects an external placeholder on an internal step", () => {
  const result = draftConfigSchema.safeParse({
    signers: [],
    workflow_steps: [{
      step_name: "Internal approval",
      step_type: "APPROVAL",
      assignments: [{ assignment_type: "EXTERNAL_PLACEHOLDER" }],
      order: 1,
    }],
  });

  assert.equal(result.success, false);
});
