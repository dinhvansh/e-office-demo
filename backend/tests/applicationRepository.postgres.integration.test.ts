import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { Prisma, PrismaClient } from "@prisma/client";
import { compileManifest } from "../src/modules/applications/manifest";
import { PostgresRecords } from "../src/modules/applications/record.postgres";
import { recordScope } from "../src/modules/applications/record.query";
import {
  archiveRecord, createRecord, getRecord, importMaster, listRecords, recordHistory, recordReport, setMasterActive,
  updateRecord, type RecordContext,
} from "../src/modules/applications/record.service";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";
const { manifest, hash } = compileManifest({
  schemaVersion: "1.0", policyRef: "owner", code: "ORDERS", name: "Orders", forms: [],
  entities: [
    { key: "orders", fields: [
      { key: "title", label: "Title", type: "TEXT", required: true, indexed: true, unique: true },
      { key: "amount", label: "Amount", type: "DECIMAL", indexed: true },
      { key: "due", label: "Due", type: "DATE", indexed: true },
      { key: "instant", label: "Time", type: "DATETIME", indexed: true },
      { key: "units", label: "Units", type: "INTEGER", indexed: true },
      { key: "paid", label: "Paid", type: "BOOLEAN", indexed: true },
      { key: "vendor", label: "Vendor", type: "REFERENCE", referenceEntity: "vendors" },
    ] },
    { key: "vendors", master: true, fields: [
      { key: "code", label: "Code", type: "TEXT", indexed: true, required: true, unique: true },
      { key: "parent", label: "Parent", type: "REFERENCE", referenceEntity: "vendors" },
    ] },
  ],
});

async function fixture(tx: Prisma.TransactionClient) {
  const appId = randomUUID();
  const releaseId = randomUUID();
  const { id: tenantId } = await tx.tenants.create({ data: { name: appId }, select: { id: true } });
  const ids: number[] = [];
  for (let i = 0; i < 3; i++) {
    const { id } = await tx.users.create({
      data: { tenant_id: tenantId, email: appId + i + "@example.invalid", password_hash: "disabled" },
      select: { id: true },
    });
    ids.push(id);
  }
  const [userId, reviewer, publisher] = ids;
  await tx.$executeRaw`INSERT INTO platform_applications (id, tenant_id, code, name, owner_id)
    VALUES (${appId}::uuid, ${tenantId}, 'ORDERS', 'Orders', ${userId})`;
  await tx.$executeRaw`INSERT INTO platform_app_environments (tenant_id, app_id, environment)
    VALUES (${tenantId}, ${appId}::uuid, 'TEST')`;
  await tx.$executeRaw`INSERT INTO platform_app_releases
    (id, tenant_id, app_id, environment, version, hash, manifest, pins, author_id, reviewer_id, published_by)
    VALUES (${releaseId}::uuid, ${tenantId}, ${appId}::uuid, 'TEST', 1, ${hash}, ${JSON.stringify(manifest)}::jsonb,
      '[]'::jsonb, ${userId}, ${reviewer}, ${publisher})`;
  const repository = new PostgresRecords(tx);
  const user: RecordContext = { tenantId, appId, releaseId, environment: "TEST", role: "USER", userId, repository, manifest };
  return { user, repository, other: { ...user, userId: reviewer }, steward: { ...user, userId: publisher, role: "STEWARD" } };
}

function integration(name: string, run: (tx: Prisma.TransactionClient, data: Awaited<ReturnType<typeof fixture>>) => Promise<void>) {
  test(name, { skip: !enabled }, async () => {
    const db = new PrismaClient();
    const rollback = new Error("Rollback synthetic fixture");
    try {
      await assert.rejects(db.$transaction(async tx => {
        await run(tx, await fixture(tx));
        throw rollback;
      }, { timeout: 30000 }), error => error === rollback);
    } finally {
      await db.$disconnect();
    }
  });
}

integration("typed projections retain nulls, scoped counts, signed keysets and exact totals", async (_tx, { user, other }) => {
  assert.deepEqual((await recordReport(user, "orders", { sum: "amount" })).groups, [{ value: null, count: 0, total: "0" }]);
  const due = "2026-12-18";
  const instant = "2026-12-18T11:12:13.100Z";
  const title = "O'Brien";
  const a = await createRecord(user, "orders", { title, amount: "2", due, instant, units: 5, paid: false });
  const b = await createRecord(user, "orders", { title: "B", amount: "2", due, units: 5, paid: false });
  const c = await createRecord(user, "orders", { title: "C", amount: "10000000000000000.000001", paid: true });
  const d = await createRecord(user, "orders", { title: "D" });
  const e = await createRecord(user, "orders", { title: "E" });
  await createRecord(other, "orders", { title, amount: "2", paid: true });
  const sorted = [...[a.id, b.id].sort(), c.id, ...[d.id, e.id].sort()];
  for (const direction of ["asc", "desc"] as const) {
    for (const sort of [undefined, "amount"]) {
      const expected = sort ? [...sorted] : [...sorted].sort();
      if (direction === "desc") expected.reverse();
      let cursor: string | undefined;
      for (const id of expected) {
        const page = await listRecords(user, "orders", { limit: 1, sort, direction, cursor });
        assert.equal(page.total, 5);
        assert.deepEqual(page.items.map(item => item.id), [id]);
        assert.equal(!!page.nextCursor, id !== expected.at(-1));
        cursor = page.nextCursor ?? undefined;
      }
    }
  }
  for (const [filter, value, count] of [
    ["amount", "2.000", 2], ["due", due, 2], ["instant", instant, 1], ["units", "5", 2],
    ["paid", "false", 2], ["title", title, 1], ["title", "' OR TRUE --", 0],
  ] as const) {
    const page = await listRecords(user, "orders", { filter, value, limit: 1, sort: filter });
    assert.equal(page.total, count);
    if (count === 2) {
      const next = await listRecords(user, "orders", { filter, value, limit: 1, sort: filter, cursor: page.nextCursor! });
      assert.equal(next.total, count);
      assert.notEqual(next.items[0].id, page.items[0].id);
      assert.equal(next.nextCursor, null);
    }
  }
  assert.deepEqual((await recordReport(user, "orders", { group: "paid", sum: "amount" })).groups, [
    { value: false, count: 2, total: "4" }, { value: true, count: 1, total: "10000000000000000.000001" },
    { value: null, count: 2, total: "0" },
  ]);
  assert.deepEqual((await recordReport(user, "orders", { sum: "amount" })).groups,
    [{ value: null, count: 5, total: "10000000000000004.000001" }]);
  for (const [group, value] of [["units", 5], ["instant", instant], ["due", due], ["amount", "2"]] as const) {
    assert.ok((await recordReport(user, "orders", { group })).groups.some(entry => entry.value === value));
  }
});

integration("scope, immutable pins, optimistic writes, uniqueness rollback and record history", async (tx, { user, other, repository }) => {
  const a = await createRecord(user, "orders", { title: "Once", amount: "1" });
  const scope = recordScope(user, manifest.entities[0]);
  const initial = await repository.find(scope, a.id);
  assert.ok(initial);
  for (const change of [{ tenant_id: user.tenantId + 1 }, { app_id: randomUUID() }, { environment: "DEV" }, { entity_key: "absent" }]) {
    const foreign = { ...scope, ...change };
    assert.equal(await repository.find(foreign, a.id), null);
    assert.equal(await repository.pinned(foreign, user.releaseId), undefined);
    assert.deepEqual(await repository.history(foreign, a.id), []);
    assert.deepEqual(await repository.group(foreign), [{ count: 0, value: null }]);
  }
  assert.deepEqual(await repository.history(recordScope(other, manifest.entities[0]), a.id), []);
  assert.equal((await getRecord({ ...user, releaseId: randomUUID() }, "orders", a.id)).release_id, user.releaseId);
  await updateRecord(user, "orders", a.id, 1, { amount: null });
  assert.equal((await listRecords(user, "orders", { filter: "amount", value: "1" })).total, 0);
  await assert.rejects(repository.save({
    row: { ...initial, row_version: 2 }, expectedVersion: 1, indexes: [], reservations: [], links: [],
    event: { actor_id: user.userId, kind: "updated", metadata: { row_version: 2, release_id: user.releaseId, state: "DRAFT" } },
  }), { code: "APP_RECORD_VERSION_CONFLICT", statusCode: 409 });
  assert.deepEqual((await recordHistory(user, "orders", a.id)).items.map(item => item.kind), ["updated", "created"]);
  await tx.$executeRaw`SAVEPOINT duplicate`;
  await assert.rejects(createRecord(user, "orders", { title: " once " }), { code: "APP_VALUE_CONFLICT", statusCode: 409 });
  await tx.$executeRaw`ROLLBACK TO SAVEPOINT duplicate`;
  assert.equal((await listRecords(user, "orders")).total, 1);
  await archiveRecord(user, "orders", a.id, 2);
  assert.deepEqual(await repository.history(scope, a.id), []);
  await createRecord(user, "orders", { title: "Once" });
});

integration("master links enforce scoped traversal, bounded depth, lifecycle and atomic import", async (tx, { user, steward, repository }) => {
  const root = await createRecord(steward, "vendors", { code: "ROOT" });
  const child = await createRecord(steward, "vendors", { code: "CHILD", parent: root.id });
  const scope = recordScope(steward, manifest.entities[1]);
  await assert.rejects(updateRecord(steward, "vendors", root.id, 1, { parent: child.id }), { code: "APP_REFERENCE_INVALID" });
  assert.equal(await repository.referencesTo({ ...scope, environment: "DEV" }, root.id), false);
  assert.equal(await repository.reaches({ ...scope, tenant_id: user.tenantId + 1 }, child.id, root.id), false);
  const order = await createRecord(user, "orders", { title: "linked", vendor: child.id });
  await assert.rejects(setMasterActive(steward, "vendors", child.id, 1, false), { code: "APP_RECORD_IN_USE" });
  await archiveRecord(user, "orders", order.id, 1);
  await setMasterActive(steward, "vendors", child.id, 1, false);
  assert.equal((await listRecords(user, "vendors")).total, 1);
  assert.equal((await listRecords(steward, "vendors", { includeInactive: true })).total, 2);
  assert.equal(await repository.referencesTo(scope, root.id), false);
  await tx.$executeRaw`SAVEPOINT batch`;
  await assert.rejects(importMaster(steward, "vendors", [{ code: "NEW" }, { code: "child" }]), { code: "APP_VALUE_CONFLICT" });
  await tx.$executeRaw`ROLLBACK TO SAVEPOINT batch`;
  assert.equal((await listRecords(user, "vendors")).total, 1);

  // A deep pre-existing hierarchy must fail closed even when the proposed goal is unrelated.
  const ids = Array.from({ length: 101 }, () => randomUUID());
  const app = Prisma.sql`${user.tenantId}, ${user.appId}::uuid, 'TEST', 'vendors'`;
  await tx.$executeRaw`INSERT INTO platform_records
    (tenant_id, app_id, environment, entity_key, id, release_id, owner_id, state, input_json, computed_json)
    VALUES ${Prisma.join(ids.map(id => Prisma.sql`(${app}, ${id}::uuid, ${user.releaseId}::uuid,
      ${user.userId}, 'ACTIVE', '{}'::jsonb, '{}'::jsonb)`))}`;
  await tx.$executeRaw`INSERT INTO platform_record_links
    (tenant_id, app_id, environment, entity_key, record_id, field_key, target_id)
    VALUES ${Prisma.join(ids.slice(1).map((id, i) => Prisma.sql`(${app}, ${ids[i]}::uuid, 'parent', ${id}::uuid)`))}`;
  assert.equal(await repository.reaches(scope, ids[1], root.id), false);
  assert.equal(await repository.reaches(scope, ids[0], root.id), true);
});
