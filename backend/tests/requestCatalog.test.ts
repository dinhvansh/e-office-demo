import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/config/prisma";
import { documentTypesService } from "../src/modules/documentTypes/documentTypes.service";
import { listRequestCatalog } from "../src/modules/dynamicForms/requestCatalog.service";

test("catalog intersects actor policy with the tenant's published current releases", async t => {
  const allowed = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  t.mock.method(documentTypesService, "getDocumentTypes", async (...args: unknown[]) => {
    assert.deepEqual(args, [4, { is_active: true }, 13, "create"]);
    return allowed.map(id => ({
      id, name: "Type " + id, code: "T" + id, is_active: true, numbering_rules: ["internal"],
      default_workflow: id === 2 ? { is_active: true, steps: [{}] } : null,
    }));
  });
  const configs = prisma.document_type_configurations as unknown as { findMany: unknown };
  const original = configs.findMany;
  t.after(() => { configs.findMany = original; });
  configs.findMany = async ({ where }: { where: unknown }) => {
    assert.deepEqual(where, { tenant_id: 4, document_type_id: { in: allowed } });
    return [...allowed, 10].map(id => ({
      document_type_id: id,
      current_release: id === 9 ? null : {
        tenant_id: id === 7 ? 6 : 4, document_type_id: id === 8 ? 2 : id, version_no: 3,
        status: id === 4 ? "DRAFT" : id === 5 ? "RETIRED" : id === 6 ? "ARCHIVED" : "PUBLISHED",
        creation_mode: id === 1 ? "FORM_ONLY" : id === 2 ? "UPLOAD_OR_FORM" : "UPLOAD_ONLY",
      },
    }));
  };
  const result = await listRequestCatalog(4, 13);
  assert.deepEqual(result.map(row => [row.id, row.upload_target]), [[1, null], [2, "sign_request"], [3, "document_upload"]]);
  assert.ok(result.every(row => row.release_version === 3 && !("numbering_rules" in row)));
});
