import assert from "node:assert/strict";
import test from "node:test";
import { canonicalizeJson } from "../src/modules/dynamicForms/canonicalJson";
import { prepareDecision, resolveCandidate, type Binding } from "../src/modules/applications/candidate";

const scope = { tenantId: 4, appId: "app-1", environment: "DEV", code: "EXPENSE" };
const manifest = {
  schemaVersion: "1.0", name: "Expense", code: scope.code, policyRef: "owner",
  entities: [{ key: "trip", fields: [{ key: "city", type: "TEXT", label: "Destination" }] }],
  forms: [{ entity: "trip", sections: [{ title: "Trip", fields: ["city"] }] }],
  workflowRef: "release:12", documentTemplateRef: "release:12", integrationRef: "release:12",
};
const metadata = { tenant_id: 4, document_type_id: 6, version_no: 3, base_workflow: { id: 51 },
  template: { id: 2 }, integration_mapping: { id: 7 } };
const binding: Binding = { ...metadata, id: 12, status: "PUBLISHED", dependency_manifest_json: metadata,
  release_hash: canonicalizeJson(metadata).hash, base_workflow_id: 51, template_version_id: 2, integration_mapping_version_id: 7 };

test("candidate resolution pins published component identities and preserves the original document snapshot", () => {
  const original = structuredClone(binding);
  const selected = resolveCandidate(scope, manifest, null, binding);
  assert.equal(selected.pins.length, 3);
  assert.deepEqual(binding, original);
  for (const patch of [{ tenant_id: 9 }, { version_no: 4 }, { document_type_id: 7 }, { base_workflow_id: null },
    { id: 13 }, { status: "RETIRED" as const }, { release_hash: "f".repeat(64) }, { integration_mapping_version_id: null },
    { template_version_id: 3 }, { dependency_manifest_json: { ...metadata, template: { id: 22 } } }]) {
    assert.throws(() => resolveCandidate(scope, manifest, null, { ...binding, ...patch }), { code: "APP_DEPENDENCY_UNAVAILABLE" });
  }
  assert.throws(() => resolveCandidate(scope, manifest, null), { code: "APP_DEPENDENCY_UNAVAILABLE" });
  assert.throws(() => resolveCandidate(scope, { ...manifest, code: "OTHER" }, null, binding), { code: "APP_CODE_MISMATCH" });
});

test("review digests do not travel across apps, environments or changed dependencies", () => {
  const candidate = resolveCandidate(scope, manifest, null, binding);
  const request = { hash: candidate.hash, lock_version: 4 };
  const draft = { ...request, author_id: 1, reviewer_id: 2, reviewed_version: 4, reviewed_hash: candidate.hash, manifest };
  const publish = (current: typeof candidate) => prepareDecision({ userId: 3, role: "PUBLISHER" }, draft, request, current, "publish");
  assert.equal(publish(candidate).hash, candidate.hash);
  for (const next of [{ ...scope, appId: "other" }, { ...scope, environment: "PROD" }]) {
    assert.throws(() => publish(resolveCandidate(next, manifest, null, binding)), { code: "APP_STALE_DRAFT" });
  }
  const changed = { ...metadata, template: { id: 77 } };
  assert.throws(() => publish(resolveCandidate(scope, manifest, null, { ...binding, template_version_id: 77,
    dependency_manifest_json: changed, release_hash: canonicalizeJson(changed).hash })), { code: "APP_STALE_DRAFT" });
});
