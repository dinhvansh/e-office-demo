import assert from "node:assert/strict";
import test from "node:test";
import { changeMember, consumerManifest, makeDraft, publishDraft, restoreDraft, reviewDraft, type State } from "../src/modules/applications/lifecycle";
import { previewRecord } from "../src/modules/applications/record.validation";

const owner = { userId: 1, role: "OWNER" as const };
const reviewer = { userId: 2, role: "REVIEWER" as const };
const publisher = { userId: 3, role: "PUBLISHER" as const };
const member = { user_id: 2, role: reviewer.role };
const definition = {
  code: "TRIPS", name: "Travel", policyRef: "owner", schemaVersion: "1.0",
  entities: [{ key: "trip", fields: [{ key: "title", type: "TEXT", label: "Title", required: true },
    { key: "salary", type: "MONEY", label: "Salary", currency: "VND", sensitive: true }] }],
  forms: [{ entity: "trip", sections: [{ title: "Summary", fields: ["title", "salary"] }] }],
};
function start(): State {
  return { scope: { tenantId: 1, appId: "alpha", environment: "TEST", code: "TRIPS" },
    ownerId: 1, active: null, draft: null, revision: 0 };
}
function reviewed() {
  const state = start();
  state.draft = makeDraft(state, owner, 0, definition);
  state.revision = state.draft.lock_version;
  state.draft = reviewDraft(state, reviewer, state.draft);
  return state;
}
test("reviewed snapshot requires three identities, live review membership and a current lock", () => {
  const state = reviewed();
  const request = state.draft!;
  assert.throws(() => publishDraft(state, publisher, request, null), { code: "APP_REVIEW_REQUIRED" });
  assert.throws(() => publishDraft(state, publisher, request, { ...member, role: "USER" }), { code: "APP_REVIEW_REQUIRED" });
  assert.throws(() => changeMember(state, owner, owner.userId, "PUBLISHER"), { code: "APP_PROTECTED_OWNER" });
  assert.throws(() => changeMember(state, reviewer, 9, "USER"), { code: "APP_ACCESS_DENIED" });
  state.draft = changeMember(state, owner, reviewer.userId, "NONE");
  assert.throws(() => publishDraft(state, publisher, request, member), { code: "APP_REVIEW_REQUIRED" });
  state.draft = reviewDraft(state, reviewer, request);
  state.draft = makeDraft(state, owner, request.lock_version, definition);
  assert.throws(() => publishDraft(state, publisher, request, member), { code: "APP_STALE_DRAFT" });
  assert.equal(state.draft.reviewer_id, null);
});
test("rollback creates a new draft without rewriting earlier records or exposing hidden fields", () => {
  const state = reviewed();
  const first = { ...publishDraft(state, publisher, state.draft!, member), id: "one" };
  const original = structuredClone(first);
  state.active = first;
  state.draft = null;
  const changed = structuredClone(first.manifest);
  changed.entities[0].fields.push({ key: "note", label: "Note", type: "TEXT" });
  changed.forms[0].sections[0].fields.push("note");
  state.draft = makeDraft(state, owner, 0, changed);
  state.revision = state.draft.lock_version;
  state.draft = reviewDraft(state, reviewer, state.draft);
  state.active = { ...publishDraft(state, publisher, state.draft, member), id: "two" };
  state.draft = null;
  assert.throws(() => restoreDraft(state, owner, 0, "one", first), { code: "APP_STALE_RELEASE" });
  const other = start();
  other.scope.environment = "PROD";
  const foreign = makeDraft(other, owner, 0, definition);
  assert.throws(() => restoreDraft(state, owner, 0, "two", { ...first, hash: foreign.hash }),
    { code: "APP_STALE_RELEASE" });
  assert.throws(() => restoreDraft(state, owner, 0, "two", { ...first, manifest: { ...first.manifest, name: "Edited" } }),
    { code: "APP_STALE_RELEASE" });
  const restored = restoreDraft(state, owner, 0, "two", first);
  assert.equal(restored.reviewer_id, null);
  assert.equal(restored.lock_version, 3);
  assert.equal(state.active.version, 2);
  assert.deepEqual(first, original);
  assert.deepEqual(consumerManifest(restored.manifest).forms[0].sections[0].fields, ["title"]);
  assert.equal(JSON.stringify(consumerManifest(restored.manifest)).includes("salary"), false);
  assert.deepEqual(previewRecord(first.manifest, "trip", { title: "Hanoi" }), { values: { title: "Hanoi" } });
});
test("unsafe type changes can be inspected but cannot pass review", () => {
  const state = reviewed();
  const first = { ...publishDraft(state, publisher, state.draft!, member), id: "one" };
  state.active = first;
  state.draft = null;
  const changed = structuredClone(first.manifest);
  changed.entities[0].fields[0].type = "INTEGER";
  state.draft = makeDraft(state, owner, 0, changed);
  assert.throws(() => reviewDraft(state, reviewer, state.draft!), { code: "APP_MIGRATION_REQUIRED" });
});
