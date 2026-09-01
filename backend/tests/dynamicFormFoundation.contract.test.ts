import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { canonicalFormSnapshot, canonicalizeJson } from "../src/modules/dynamicForms/canonicalJson";

const backendRoot = path.resolve(__dirname, "..", "..");
const schema = fs.readFileSync(path.join(backendRoot, "prisma/schema.prisma"), "utf8");
const migration = fs.readFileSync(
  path.join(backendRoot, "prisma/migrations/20260826120000_dynamic_form_phase1a_foundation/migration.sql"),
  "utf8",
);

test("Phase 1A migration is additive and leaves protected Runtime/version tables untouched", () => {
  assert.doesNotMatch(migration, /\bDROP\s+(?:TABLE|COLUMN|TYPE|INDEX|CONSTRAINT)\b/i);
  assert.doesNotMatch(migration, /ALTER TABLE "(?:workflow_|document_versions|documents|sign_requests)/i);
  for (const table of [
    "document_type_configurations",
    "document_type_releases",
    "form_definitions",
    "form_definition_versions",
    "document_templates",
    "document_template_versions",
    "form_instances",
    "dynamic_form_audit_events",
  ]) {
    assert.match(migration, new RegExp(`CREATE TABLE "${table}"`));
  }
});

test("Reference-data migration is additive, tenant-aware and preserves inactive master-data history", () => {
  const referenceMigration = fs.readFileSync(path.join(backendRoot, "prisma/migrations/20260827090000_integration_reference_data/migration.sql"), "utf8");
  assert.doesNotMatch(referenceMigration, /\bDROP\s+(?:TABLE|COLUMN|TYPE|INDEX|CONSTRAINT)\b/i);
  assert.match(referenceMigration, /CREATE TABLE "integration_reference_data"/);
  assert.match(referenceMigration, /integration_reference_data_connection_tenant_fkey/);
  assert.match(referenceMigration, /UNIQUE INDEX "integration_reference_data_source_key"/);
  assert.match(schema, /model integration_reference_data[\s\S]*active\s+Boolean\s+@default\(true\)/);
});

test("Phase 1A enforces tenant ownership, one published release and immutable published dependencies", () => {
  assert.match(migration, /document_type_releases_one_published_key[\s\S]*WHERE "status" = 'PUBLISHED'/);
  assert.match(migration, /document_type_releases_document_type_id_tenant_id_fkey/);
  assert.match(migration, /form_instances_document_type_release_id_tenant_id_fkey/);
  assert.match(migration, /document_type_releases_dependency_guard/);
  assert.match(migration, /form_instances_dependency_guard/);
  assert.match(migration, /document_type_releases_published_immutable/);
  assert.match(migration, /form_definition_versions_published_immutable/);
  assert.match(migration, /document_template_versions_published_immutable/);
  assert.match(schema, /model document_type_configurations[\s\S]*lock_version\s+Int\s+@default\(1\)/);
  assert.match(schema, /model form_instances[\s\S]*@@unique\(\[document_id, tenant_id\]\)/);
});

test("canonical JSON is deterministic and separates all four data zones", () => {
  const left = canonicalizeJson({ z: [3, { b: true, a: "x" }], a: 1 });
  const right = canonicalizeJson({ a: 1, z: [3, { a: "x", b: true }] });
  assert.equal(left.serialized, right.serialized);
  assert.equal(left.hash, right.hash);

  const snapshot = canonicalFormSnapshot({
    userInput: { payment: { amount: 10 } },
    computed: { payment: { total: 10 } },
    references: { vendor: { id: "V1" } },
    systemContext: { creator_id: 7 },
  });
  assert.deepEqual(Object.keys(snapshot.canonical as object), ["computed", "references", "system_context", "user_input"]);
  assert.match(snapshot.hash, /^[a-f0-9]{64}$/);
});

test("canonical JSON rejects unsafe, unsupported and oversized data", () => {
  const unsafe = Object.create(null) as Record<string, unknown>;
  unsafe.__proto__ = { polluted: true };
  assert.throws(() => canonicalizeJson(unsafe), (error: unknown) => (error as { code?: string }).code === "FORM_DATA_FORBIDDEN_KEY");
  assert.throws(() => canonicalizeJson({ value: Number.NaN }), (error: unknown) => (error as { code?: string }).code === "FORM_DATA_INVALID_NUMBER");
  assert.throws(() => canonicalizeJson({ payload: "x".repeat(1_048_577) }), (error: unknown) => (error as { code?: string }).code === "FORM_DATA_TOO_LARGE");
});
