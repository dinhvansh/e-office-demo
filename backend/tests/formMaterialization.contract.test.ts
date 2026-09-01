import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

test("Form materialization uses one transaction-aware Core boundary and prepares only a draft package", async () => {
  const source = await readFile(path.join(process.cwd(), "src/modules/dynamicForms/formMaterialization.service.ts"), "utf8");
  assert.match(source, /prisma\.\$transaction/);
  assert.match(source, /generateNumberForDocumentWithClient/);
  assert.match(source, /documentAclSnapshotService\.snapshot/);
  assert.match(source, /prepareDraftPackageWithClient/);
  assert.doesNotMatch(source, /beginRuntimeFlow|submitForApproval/);
});

test("Materialization preserves signing source version zero by never creating document_versions", async () => {
  const source = await readFile(path.join(process.cwd(), "src/modules/dynamicForms/formMaterialization.service.ts"), "utf8");
  assert.doesNotMatch(source, /document_versions\.(?:create|upsert)|document_versions:\s*\{/);
  assert.match(source, /status:\s*"draft"/);
  assert.match(source, /purpose:\s*"OFFICIAL",\s*status:\s*"READY"/);
});

test("Existing upload wrapper retains its backward-compatible compensation boundary", async () => {
  const source = await readFile(path.join(process.cwd(), "src/modules/documents/documents.service.ts"), "utf8");
  assert.match(source, /await this\.deleteDocument\(document\.id, tenantId, ownerId\)/);
  assert.match(source, /prepareDraftPackage\(/);
});
