import assert from "node:assert/strict";
import test from "node:test";
import { RecordFixture } from "./helpers/applicationRecordFixture";
import { compileManifest } from "../src/modules/applications/manifest";
import {
  archiveRecord, createRecord, getRecord, importMaster, listRecords, recordHistory, recordReport, setMasterActive,
  updateRecord, type RecordContext,
} from "../src/modules/applications/record.service";

function setup() {
  const { manifest } = compileManifest({
    schemaVersion: "1.0", policyRef: "owner", code: "BUY", name: "Purchase",
    entities: [
      { key: "request", fields: [
        { key: "title", label: "Title", type: "TEXT", required: true, unique: true, indexed: true },
        { key: "budget", label: "Value", type: "MONEY", currency: "VND", indexed: true },
        { key: "bank", label: "Account", type: "TEXT", sensitive: true },
        { key: "area", label: "Area", type: "CHOICE", choices: ["east", "west"], indexed: true },
        { key: "items", label: "Items", type: "ARRAY", children: [
          { key: "label", label: "Label", type: "TEXT" },
        ] },
        { key: "supplier", label: "Supplier", type: "REFERENCE", referenceEntity: "supplier" },
      ] },
      { key: "supplier", master: true, fields: [
        { key: "code", label: "Code", type: "TEXT", required: true, unique: true, indexed: true },
        { key: "parent", label: "Parent", type: "REFERENCE", referenceEntity: "supplier" },
      ] },
    ],
    forms: [],
  });
  const repository = new RecordFixture();
  const user: RecordContext = {
    tenantId: 1, appId: "app", environment: "TEST", userId: 7, role: "USER", releaseId: "one", manifest, repository,
  };
  repository.register(user);
  return { repository, user, steward: { ...user, userId: 8, role: "STEWARD" } };
}

test("record lifecycle pins versions, keeps metadata-only history and blocks stale writers", async () => {
  const { user, repository } = setup();
  const initial = await createRecord(user, "request", { title: "Travel", budget: "125.00" });
  assert.equal(initial.state, "DRAFT");
  assert.equal(initial.field_keys.includes("bank"), false);
  assert.equal(repository.writes.get(initial.id)!.indexes.find(i => i.field_key === "budget")!.decimal_value, "125");
  const next = { ...user, manifest: structuredClone(user.manifest), releaseId: "two" };
  next.manifest.entities[0].fields.push({ key: "optional", label: "Note", type: "TEXT" });
  repository.register(next);
  const pinned = await getRecord(next, "request", initial.id);
  assert.equal(pinned.field_keys.includes("optional"), false);
  assert.deepEqual(pinned.fields?.find(field => field.key === "area")?.choices, ["east", "west"]);
  const children = pinned.fields?.find(field => field.key === "items")?.children ?? [];
  assert.deepEqual(children.map(field => field.key), ["label"]);
  assert.equal(JSON.stringify(pinned.fields).includes("bank"), false);
  await assert.rejects(updateRecord(next, "request", initial.id, 1, { optional: "invalid" }), { code: "APPLICATION_FIELD_FORBIDDEN" });
  const edits = await Promise.allSettled(["A", "B"].map(title => updateRecord(next, "request", initial.id, 1, { title })));
  assert.equal(edits.filter(edit => edit.status === "fulfilled").length, 1);
  const updated = await getRecord(next, "request", initial.id);
  assert.equal(updated.row_version, 2);
  assert.equal(updated.release_id, "one");
  assert.equal(updated.values.budget, "125");
  await assert.rejects(archiveRecord(next, "request", initial.id, 1), { code: "APP_RECORD_VERSION_CONFLICT" });
  const history = await recordHistory(next, "request", initial.id);
  assert.deepEqual(history.items.map(item => item.kind), ["updated", "created"]);
  assert.equal(JSON.stringify(history).includes("Travel"), false);
  assert.equal((await archiveRecord(next, "request", initial.id, 2)).state, "ARCHIVED");
  await assert.rejects(getRecord(user, "request", initial.id), { code: "APP_RECORD_NOT_FOUND" });
  assert.equal((await listRecords(user, "request")).total, 0);
});

test("master hierarchy rejects a cycle, foreign links, duplicate codes and deleting a referenced row", async () => {
  const { user, steward, repository } = setup();
  const root = await createRecord(steward, "supplier", { code: "V001" });
  const child = await createRecord(steward, "supplier", { code: "V002", parent: root.id });
  const denied = { code: "APP_ACCESS_DENIED" };
  await assert.rejects(importMaster(user, "supplier", [{ code: "NEW" }]), denied);
  await assert.rejects(recordHistory(user, "supplier", root.id), denied);
  await assert.rejects(setMasterActive(user, "supplier", root.id, 1, false), denied);
  await assert.rejects(updateRecord(steward, "supplier", root.id, 1, { code: "NEW" }), { code: "APP_MASTER_CODE_IMMUTABLE" });
  await assert.rejects(updateRecord(steward, "supplier", root.id, 1, { parent: child.id }), { code: "APP_REFERENCE_INVALID" });
  await assert.rejects(setMasterActive(steward, "supplier", root.id, 1, false), { code: "APP_RECORD_IN_USE" });
  await assert.rejects(repository.transaction(() => importMaster(steward, "supplier", [{ code: "V003" }, { code: " v002 " }])),
    { code: "APP_VALUE_CONFLICT" });
  assert.equal(repository.events.size, 2);
  assert.equal((await listRecords(user, "supplier")).total, 2);
  for (const changed of [{ tenantId: 11 }, { appId: "other" }, { environment: "PROD" }]) {
    await assert.rejects(createRecord({ ...user, ...changed }, "request", { title: "Foreign", supplier: root.id }),
      { code: "APP_REFERENCE_INVALID" });
  }
  const record = await createRecord(user, "request", { title: "Paper", supplier: child.id });
  await assert.rejects(setMasterActive(steward, "supplier", child.id, 1, false), { code: "APP_RECORD_IN_USE" });
  await archiveRecord(user, "request", record.id, 1);
  await setMasterActive(steward, "supplier", child.id, 1, false);
  assert.equal((await listRecords(user, "supplier")).total, 1);
  assert.equal((await listRecords(steward, "supplier", { includeInactive: true })).total, 2);
  await assert.rejects(createRecord(user, "request", { title: "Inactive", supplier: child.id }), { code: "APP_REFERENCE_INVALID" });
  await assert.rejects(createRecord(steward, "supplier", { code: "v002" }), { code: "APP_VALUE_CONFLICT" });
  await setMasterActive(steward, "supplier", child.id, 2, true);
  assert.deepEqual((await recordHistory(steward, "supplier", child.id)).items.map(row => row.kind), ["active", "inactive", "created"]);
});

test("selection, totals, signed cursors, field masking and reports are restricted to the current audience", async () => {
  const { user, repository } = setup();
  const other = { ...user, userId: 99 };
  for (const [title, budget, area] of [["first", "2", "east"], ["second", "2", "east"], ["third", "10.5", "west"]]) {
    await createRecord(user, "request", { title, budget, area });
  }
  const foreign = await createRecord(other, "request", { title: "first", budget: "10000", area: "west" });
  await assert.rejects(getRecord(user, "request", foreign.id), { code: "APP_RECORD_NOT_FOUND" });
  await assert.rejects(recordHistory(user, "request", foreign.id), { code: "APP_RECORD_NOT_FOUND" });
  await assert.rejects(listRecords({ ...user, role: "OWNER" }, "request"), { code: "APP_ACCESS_DENIED" });
  const options = { sort: "budget", limit: 1 };
  const first = await listRecords(user, "request", options);
  assert.equal(first.total, 3);
  const second = await listRecords(user, "request", { ...options, cursor: first.nextCursor! });
  const third = await listRecords(user, "request", { ...options, cursor: second.nextCursor! });
  assert.equal(new Set([first, second, third].map(page => page.items[0].id)).size, 3);
  assert.equal(third.items[0].values.budget, "10.5");
  assert.equal(third.nextCursor, null);
  await assert.rejects(listRecords(other, "request", { ...options, cursor: first.nextCursor! }), { code: "APP_CURSOR_INVALID" });
  assert.equal((await listRecords(user, "request", { filter: "budget", value: "2.00" })).total, 2);
  const id = first.items[0].id;
  repository.writes.get(id)!.row.input_json.bank = "never disclose";
  assert.equal((await getRecord(user, "request", id)).values.bank, undefined);
  await assert.rejects(recordReport(user, "request", { group: "bank" }), { code: "APP_QUERY_FIELD_UNAVAILABLE" });
  assert.deepEqual((await recordReport(user, "request")).groups, [{ count: 3, value: null }]);
  assert.deepEqual((await recordReport(user, "request", { group: "area", sum: "budget" })).groups,
    [{ value: "east", count: 2, total: "4" }, { value: "west", count: 1, total: "10.5" }]);
  await updateRecord(user, "request", id, 1, { budget: "3" });
  await assert.rejects(listRecords(user, "request", { ...options, cursor: first.nextCursor! }), { code: "APP_CURSOR_STALE" });
});

test("defensive projection keeps extra audit properties private and fails closed on a mis-scoped adapter", async () => {
  const { user, repository } = setup();
  const row = await createRecord(user, "request", { title: "Private" });
  const original = repository.writes.get(row.id)!.row;
  Object.assign(repository.events.get(row.id)![0].metadata, { bank: "secret" });
  assert.equal(JSON.stringify(await recordHistory(user, "request", row.id)).includes("secret"), false);
  repository.find = async () => ({ ...original, tenant_id: user.tenantId + 1 });
  await assert.rejects(getRecord(user, "request", row.id), { code: "APP_RECORD_NOT_FOUND" });
  repository.page = async () => ({ rows: [{ ...original, owner_id: user.userId + 1 }], total: 1 });
  await assert.rejects(listRecords(user, "request"), { code: "APP_RECORD_NOT_FOUND" });
});
