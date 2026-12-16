import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/config/prisma";
import { getMyRecord, listMyRecords, myRecordFilters } from "../src/modules/dynamicForms/myRecords.service";
import { formInstanceService } from "../src/modules/dynamicForms/formInstance.service";

test("record filters never accept a caller-supplied owner or tenant", () => {
  for (const query of [{ owner_id: 1 }, { tenantId: 4 }, { view: "unknown" }, { page: -1 }]) {
    assert.equal(myRecordFilters.safeParse(query).success, false);
  }
});

test("owner projection, paging, revision state and foreign access", {
  skip: process.env.RUN_POSTGRES_INTEGRATION !== "1",
}, async () => {
  const key = "rec" + Date.now();
  const tenant = await prisma.tenants.create({ data: { name: key, domain: key + ".test", status: "active" } });
  const tenant_id = tenant.id;
  try {
    const owner = await prisma.users.create({ data: { tenant_id, email: key + "@example.test", password_hash: "fixture", status: "active" } });
    const other = await prisma.users.create({ data: { tenant_id, email: key + "b@example.test", password_hash: "fixture", status: "active" } });
    const type = await prisma.document_types.create({ data: { tenant_id, code: key, name: "Payment" } });
    const document_type_id = type.id;
    const form = await prisma.form_definitions.create({ data: { tenant_id, document_type_id, code: key, name: key } });
    const schema = await prisma.form_definition_versions.create({ data: {
      tenant_id, form_definition_id: form.id, version_no: 1, definition_json: {}, definition_hash: "a".repeat(64), compiled_schema_json: {},
    } });
    const release = await prisma.document_type_releases.create({ data: {
      tenant_id, document_type_id, form_schema_version_id: schema.id, version_no: 1, creation_mode: "FORM_ONLY",
    } });
    const data = { tenant_id, document_type_id, document_type_release_id: release.id, form_schema_version_id: schema.id,
      data_hash: "a".repeat(64), owner_id: owner.id, user_input_json: { hidden: "private" } };
    await prisma.form_instances.createMany({ data: Array.from({ length: 11 }, () => data) });
    const closed = await prisma.form_instances.create({ data: { ...data, status: "CANCELLED", cancelled_at: new Date() } });
    const foreign = await prisma.form_instances.create({ data: { ...data, owner_id: other.id } });
    const page = await listMyRecords(tenant_id, owner.id, myRecordFilters.parse({ page: "2", view: "drafts", q: "pay" }));
    assert.equal(page.items.length, 1);
    assert.equal(page.total, 11);
    assert.equal(page.totalPages, 2);
    assert.equal(JSON.stringify(page).includes("private"), false);
    const history = await listMyRecords(tenant_id, owner.id, myRecordFilters.parse({ view: "closed" }));
    assert.deepEqual(history.items.map(item => item.id), [closed.id]);
    const detail = await getMyRecord(tenant_id, owner.id, closed.id);
    assert.equal(detail.status, "CANCELLED");
    assert.equal("user_input_json" in detail, false);
    await assert.rejects(getMyRecord(tenant_id, owner.id, foreign.id), /Record not found/);
    await assert.rejects(getMyRecord(tenant_id + 1, owner.id, closed.id), /Record not found/);
    await assert.rejects(formInstanceService.get(tenant_id, foreign.id, owner.id), /access denied/);
    await assert.rejects(formInstanceService.saveUserInput({ tenantId: tenant_id, actorId: owner.id, instanceId: closed.id,
      expectedLockVersion: 1, userInput: {} }), /Only Draft/);
  } finally {
    await prisma.form_instances.deleteMany({ where: { tenant_id } });
    await prisma.document_type_releases.deleteMany({ where: { tenant_id } });
    await prisma.form_definition_versions.deleteMany({ where: { tenant_id } });
    await prisma.form_definitions.deleteMany({ where: { tenant_id } });
    await prisma.document_types.deleteMany({ where: { tenant_id } });
    await prisma.users.deleteMany({ where: { tenant_id } });
    await prisma.tenants.delete({ where: { id: tenant_id } });
  }
});
