import { searchMetadata, workspaceQuery } from "../src/modules/documents/metadataSearch";
import { notificationsService } from "../src/modules/notifications/notifications.service";
import { resolveNotificationTarget } from "../src/modules/notifications/notificationTarget";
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
    const draft = page.items[0];
    const cancel = (instanceId: number, expectedLockVersion: number) => formInstanceService.cancel({
      tenantId: tenant_id, actorId: owner.id, instanceId, expectedLockVersion, draftOnly: true,
    });
    const pending = await prisma.form_instances.create({ data: { ...data, status: "GENERATION_PENDING" } });
    await assert.rejects(cancel(draft.id, draft.lock_version + 1), /cannot be cancelled/);
    const mixed = await Promise.allSettled([
      cancel(draft.id, draft.lock_version), cancel(foreign.id, foreign.lock_version), cancel(pending.id, pending.lock_version),
    ]);
    assert.deepEqual(mixed.map(item => item.status), ["fulfilled", "rejected", "rejected"]);
    assert.equal((await getMyRecord(tenant_id, other.id, foreign.id)).status, "DRAFT");
    assert.equal((await getMyRecord(tenant_id, owner.id, pending.id)).status, "GENERATION_PENDING");
    assert.equal((await getMyRecord(tenant_id, owner.id, draft.id)).status, "CANCELLED");
    assert.equal(await prisma.dynamic_form_audit_events.count({ where: { tenant_id, event: "form_instance.cancelled" } }), 1);
  } finally {
    await prisma.dynamic_form_audit_events.deleteMany({ where: { tenant_id } });
    await prisma.form_instances.deleteMany({ where: { tenant_id } });
    await prisma.document_type_releases.deleteMany({ where: { tenant_id } });
    await prisma.form_definition_versions.deleteMany({ where: { tenant_id } });
    await prisma.form_definitions.deleteMany({ where: { tenant_id } });
    await prisma.document_types.deleteMany({ where: { tenant_id } });
    await prisma.users.deleteMany({ where: { tenant_id } });
    await prisma.tenants.delete({ where: { id: tenant_id } });
  }
});

test("workspace rejects scope overrides and unsupported notification destinations", async () => {
  assert.equal(workspaceQuery.safeParse({ projection: "workspace", search: "x", tenantId: 3 }).success, false);
  for (const path of ["//other", "/documents/1/flow?next=x", "/requests/drafts/-1", "/admin", "/approvals/1/extra"]) {
    assert.equal(await resolveNotificationTarget(path, 1, 1), null);
  }
});

test("workspace hides private metadata and rechecks notification ownership and revoked access", {
  skip: process.env.RUN_POSTGRES_INTEGRATION !== "1",
}, async () => {
  const key = "ws" + Date.now();
  const { id: tenant_id } = await prisma.tenants.create({ data: { name: key, domain: key + ".test", status: "active" } });
  try {
    const user = await prisma.users.create({ data: { tenant_id, email: key + "@example.test", password_hash: "fixture", status: "active" } });
    const other = await prisma.users.create({ data: { tenant_id, email: key + "b@example.test", password_hash: "fixture", status: "active", role: "super_admin" } });
    const base = { tenant_id, file_path: "private/file", visibility_scope: "creator_only", title: "Invoice", summary: "secret" };
    const own = await prisma.documents.create({ data: { ...base, owner_id: user.id, document_number: "AA_1" } });
    const hidden = await prisma.documents.create({ data: { ...base, owner_id: other.id, title: "Invoice hidden" } });
    assert.deepEqual(await searchMetadata(tenant_id, user.id, "invoice"), [{ id: own.id, title: "Invoice", document_number: "AA_1" }]);
    for (const term of ["hidden", "secret", "%", "file"]) assert.deepEqual(await searchMetadata(tenant_id, user.id, term), []);
    assert.deepEqual(await searchMetadata(tenant_id + 1, user.id, "invoice"), []);
    const note = await prisma.notifications.create({ data: { tenant_id, user_id: other.id, title: "Update", type: "document_shared", link: "/documents/" + hidden.id } });
    const open = () => notificationsService.markAsRead(note.id, other.id, tenant_id, true);
    await assert.rejects(notificationsService.markAsRead(note.id, user.id, tenant_id, true), /not found/);
    await assert.rejects(notificationsService.markAsRead(note.id, other.id, tenant_id + 1, true), /not found/);
    assert.deepEqual(await open(), { success: true, destination: "/documents/" + hidden.id + "/flow", unavailable: false });
    const first = await prisma.notifications.findFirstOrThrow({ where: { tenant_id, id: note.id } });
    assert.ok(first.read_at);
    await prisma.users.updateMany({ where: { tenant_id, id: other.id }, data: { role: user.role } });
    assert.deepEqual(await open(), { success: true, destination: null, unavailable: true });
    assert.deepEqual((await prisma.notifications.findFirstOrThrow({ where: { tenant_id, id: note.id } })).read_at, first.read_at);

    const link = "/approvals?filter=pending";
    const workflow = await prisma.workflows.create({ data: { tenant_id, name: key } });
    const workflow_id = workflow.id;
    const block = await prisma.workflow_blocks.create({ data: { tenant_id, workflow_id, name: key, block_order: 1 } });
    const step = await prisma.workflow_steps.create({ data: {
      tenant_id, workflow_id, workflow_block_id: block.id, step_order: 1, step_name: key, step_type: "APPROVAL",
    } });
    const document_id = own.id;
    await prisma.documents.update({ where: { id: document_id }, data: { status: "pending_approval" } });
    const instance = await prisma.workflow_instances.create({ data: { tenant_id, workflow_id, document_id } });
    const approval = await prisma.document_approvals.create({ data: {
      document_id, workflow_id, workflow_step_id: step.id, workflow_instance_id: instance.id, approver_user_id: user.id,
    } });
    assert.equal(await resolveNotificationTarget(link, tenant_id, user.id), link);
    assert.equal(await resolveNotificationTarget(link, tenant_id, other.id), null);
    assert.equal(await resolveNotificationTarget(link, tenant_id + 1, user.id), null);
    await prisma.document_approvals.update({ where: { id: approval.id }, data: { action: "approved" } });
    assert.equal(await resolveNotificationTarget(link, tenant_id, user.id), null);
  } finally {
    await prisma.document_approvals.deleteMany({ where: { document: { tenant_id } } });
    await prisma.workflow_instances.deleteMany({ where: { tenant_id } });
    await prisma.workflow_steps.deleteMany({ where: { tenant_id } });
    await prisma.workflow_blocks.deleteMany({ where: { tenant_id } });
    await prisma.workflows.deleteMany({ where: { tenant_id } });
    await prisma.notifications.deleteMany({ where: { tenant_id } });
    await prisma.documents.deleteMany({ where: { tenant_id } });
    await prisma.users.deleteMany({ where: { tenant_id } });
    await prisma.tenants.delete({ where: { id: tenant_id } });
  }
});
