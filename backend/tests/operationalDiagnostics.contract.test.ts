import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const backendRoot = path.resolve(__dirname, "..", "..");
const source = fs.readFileSync(path.join(backendRoot, "src/modules/dynamicForms/operationalDiagnostics.service.ts"), "utf8");
const routes = fs.readFileSync(path.join(backendRoot, "src/modules/dynamicForms/integrationAdmin.routes.ts"), "utf8");

test("Operational diagnostics are tenant-scoped and expose no ERP reference values", () => {
  assert.match(source, /tenant_id:\s*tenantId/g);
  assert.match(source, /d\.tenant_id = \$\{tenantId\}/);
  assert.doesNotMatch(source, /reference_value/);
  assert.doesNotMatch(source, /last_error_sanitized/);
  assert.match(source, /completed_document_without_sync_count/);
  assert.match(source, /external_document_created_without_pdf_count/);
  assert.match(source, /unknown_commit_count/);
  assert.match(source, /stale_processing_lease_count/);
});

test("Operational diagnostics require classified ERP-reference operator access", () => {
  assert.match(routes, /get\("\/diagnostics", requirePermission\("integration_reference", "read_all"\)/);
});
