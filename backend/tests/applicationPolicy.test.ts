import test from "node:test";
import assert from "node:assert/strict";
import { requireAction, roles, verifyCandidate } from "../src/modules/applications/policy";

test("application membership is single-purpose and unknown roles never confer access", () => {
  for (const role of [...roles, "admin", "super_admin", "tenant_owner", ""]) {
    for (const [action, allowed] of [
      ["edit", ["OWNER", "BUILDER"]], ["manage", ["OWNER"]], ["review", ["REVIEWER"]],
      ["publish", ["PUBLISHER"]], ["records", ["USER", "STEWARD"]], ["steward", ["STEWARD"]],
      ["inspect", ["OWNER", "BUILDER", "REVIEWER", "PUBLISHER"]],
    ] as const) {
      if ((allowed as readonly string[]).includes(role)) requireAction(role, action);
      else assert.throws(() => requireAction(role, action), { code: "APP_ACCESS_DENIED" });
    }
  }
});

test("a review pins the exact draft revision and dependencies and cannot be self-approved", () => {
  const request = { hash: "a", lock_version: 3 };
  const draft = { ...request, author_id: 1, reviewer_id: 2, reviewed_hash: "a", reviewed_version: 3 };
  verifyCandidate(draft, request, 3, "a", true);
  assert.throws(() => verifyCandidate({ ...draft, reviewer_id: 1 }, request, 3, "a", true),
    { code: "APP_SEPARATION_REQUIRED" });
  for (const actor of [1, 2]) assert.throws(() => verifyCandidate(draft, request, actor, "a", true), { code: "APP_SEPARATION_REQUIRED" });
  assert.throws(() => verifyCandidate(draft, request, 1, "a", false), { code: "APP_SEPARATION_REQUIRED" });
  for (const patch of [{ reviewer_id: null }, { reviewed_hash: "b" }, { reviewed_version: 2 }]) {
    assert.throws(() => verifyCandidate({ ...draft, ...patch }, request, 3, "a", true), { code: "APP_REVIEW_REQUIRED" });
  }
  assert.throws(() => verifyCandidate(draft, request, 3, "b", true), { code: "APP_STALE_DRAFT" });
  assert.throws(() => verifyCandidate(draft, { ...request, lock_version: 2 }, 3, "a", true), { code: "APP_STALE_DRAFT" });
});
