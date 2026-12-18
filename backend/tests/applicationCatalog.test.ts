import assert from "node:assert/strict";
import test from "node:test";
import { actorFor, assignRole, initializeApp, workspace } from "../src/modules/applications/catalog";

const principal = { session: true, active: true, tenantOwner: true, tenantId: 1, userId: 12 };
const manifest = { schemaVersion: "1.0", code: "MEMO", name: "Memo", policyRef: "owner",
  entities: [{ key: "note", fields: [{ key: "subject", type: "TEXT", label: "Subject" }] }], forms: [] };
const input = { code: "MEMO", name: "Memo", environment: "DEV" as const, manifest };

test("new environments start with one membership and no live release", () => {
  const { app, owner } = initializeApp(principal, input);
  assert.equal(actorFor(principal, app, owner).role, "OWNER");
  assert.throws(() => actorFor({ ...principal, tenantOwner: false }, app, owner), { code: "APP_UNAVAILABLE" });
  assert.throws(() => actorFor(principal, { ...app, scope: { ...app.scope, environment: "STAGING" } },
    { ...owner, environment: "STAGING" }), { code: "APP_UNAVAILABLE" });
  for (const patch of [{ session: false }, { active: false }, { tenantOwner: false }]) {
    assert.throws(() => initializeApp({ ...principal, ...patch }, input));
  }
  const prod = initializeApp(principal, { ...input, environment: "PROD" }, undefined,
    { id: app.scope.appId, tenantId: 1, ownerId: 12, code: input.code });
  assert.equal(prod.app.active, null);
  assert.notEqual(prod.app.draft?.hash, app.draft?.hash);
  assert.throws(() => actorFor(principal, prod.app, owner), { code: "APP_UNAVAILABLE" });
  for (const patch of [{ tenantId: 2 }, { user_id: 99 }, { appId: "beta" }, { role: "USER" as const }]) {
    assert.throws(() => actorFor(principal, app, { ...owner, ...patch }), { code: "APP_UNAVAILABLE" });
  }
});

test("bound roles never include a foreign user or return draft data to a record consumer", () => {
  const { app, owner } = initializeApp(principal, input);
  const actor = actorFor(principal, app, owner);
  const target = { ...principal, userId: 13, tenantOwner: false };
  for (const patch of [{ tenantId: 2 }, { active: false }]) {
    assert.throws(() => assignRole(app, actor, { ...target, ...patch }, "USER"), { code: "APP_UNAVAILABLE" });
  }
  const { member } = assignRole(app, actor, target, "USER");
  const user = actorFor(target, app, member);
  const visible = workspace(app, user, [], [owner, member!]);
  assert.equal(visible.draft, null);
  assert.deepEqual(visible.members, []);
  assert.equal(visible.diff, null);
  assert.equal(visible.active, null);
  assert.throws(() => actorFor(target, app, null), { code: "APP_UNAVAILABLE" });
  assert.throws(() => assignRole(app, user, target, "BUILDER"), { code: "APP_ACCESS_DENIED" });
});
