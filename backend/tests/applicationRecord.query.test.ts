import test from "node:test";
import assert from "node:assert/strict";
import type { Entity } from "../src/modules/applications/manifest";
import { cursorFor, indexedField, planList, readCursor, recordScope } from "../src/modules/applications/record.query";

const ctx = { tenantId: 2, appId: "a", environment: "DEV", releaseId: "published", userId: 3, role: "USER" };
const entity: Entity = { key: "request", fields: [
  { key: "cost", label: "Cost", type: "DECIMAL", indexed: true },
  { key: "state", label: "State", type: "CHOICE", choices: ["new", "processed"], indexed: true },
  { key: "private", label: "Private", type: "TEXT", sensitive: true, indexed: true },
  { key: "text", label: "Text", type: "TEXT" },
] };
const master = { ...entity, master: true };
const denied = { code: "APP_ACCESS_DENIED" };

test("owner and active master predicates apply before any sort, count, cursor or aggregation", () => {
  const expected = { tenant_id: 2, app_id: "a", environment: "DEV", entity_key: "request" };
  assert.deepEqual(recordScope(ctx, entity), { ...expected, state: "DRAFT", owner_id: 3 });
  assert.deepEqual(recordScope(ctx, master), { ...expected, state: "ACTIVE" });
  assert.throws(() => recordScope(ctx, master, true), denied);
  assert.throws(() => recordScope(ctx, master, false, true), denied);
  assert.deepEqual(recordScope({ ...ctx, role: "STEWARD" }, master, true, true).state, { in: ["ACTIVE", "INACTIVE"] });
  for (const role of ["OWNER", "BUILDER", "REVIEWER", "PUBLISHER", "admin", "unknown"]) {
    assert.throws(() => planList({ ...ctx, role }, entity, {}), denied);
  }
});

test("query fields are allowlisted and typed even if the client forges a view", () => {
  const bad = { code: "APP_QUERY_FIELD_UNAVAILABLE" };
  for (const key of ["private", "text", "owner_id", "missing", "cost DESC"]) {
    assert.throws(() => planList(ctx, entity, { filter: key, value: "1" }), bad);
    assert.throws(() => planList(ctx, entity, { sort: key }), bad);
    assert.throws(() => indexedField(entity, key), bad);
  }
  assert.throws(() => indexedField(entity, "state", true), bad);
  assert.throws(() => planList(ctx, entity, { filter: "state", value: "unknown" }));
  assert.throws(() => planList(ctx, entity, { filter: "cost" }));
  assert.throws(() => planList(ctx, entity, { limit: 101 }));
  assert.equal(planList(ctx, entity, { filter: "cost", value: "10.50" }).match, "10.5");
});

test("cursor is bound to user, environment, release, sort and normalized filter", () => {
  const id = "a1853f5b-43be-40f3-941e-5ffeaefcb7cb";
  const secret = "isolated example secret for tests";
  const opts = { sort: "cost", filter: "cost", value: "0.10" };
  const { digest } = planList(ctx, entity, opts);
  const token = cursorFor(secret, digest, id, 5);
  assert.deepEqual(readCursor(secret, digest, token), { id, version: 5 });
  assert.equal(planList(ctx, entity, { ...opts, value: "0.1", limit: 5 }).digest, digest);
  for (const next of [{ tenantId: 3 }, { appId: "b" }, { environment: "PROD" }, { userId: 8 }, { releaseId: "different" }]) {
    assert.throws(() => readCursor(secret, planList({ ...ctx, ...next }, entity, opts).digest, token));
  }
  for (const option of [{ value: "1" }, { direction: "desc" as const }, { sort: "state" }]) {
    assert.throws(() => readCursor(secret, planList(ctx, entity, { ...opts, ...option }).digest, token));
  }
  assert.throws(() => readCursor(secret, digest, token.replace(".5.", ".6.")), { code: "APP_CURSOR_INVALID" });
});
