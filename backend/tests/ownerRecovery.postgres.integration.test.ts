import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import test from "node:test";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";
import { recoverOwner } from "../src/modules/tenants/owner-recovery.service";
import { initializeOwner } from "../src/modules/tenants/tenant-owner.service";

test("AT16 independently signed owner recovery", { skip: process.env.RUN_POSTGRES_INTEGRATION !== "1" }, async t => {
  const original = { ...env };
  t.after(async () => { Object.assign(env, original); await prisma.$disconnect(); });
  const [db] = await prisma.$queryRaw`SELECT current_database() AS db, current_schema() AS ns` as object[];
  assert.deepEqual(db, { db: "eoffice_test", ns: "owner_ci" });
  const workspace = () => prisma.tenants.create({ data: { name: randomUUID(), status: "active" } });
  const { id: tenant } = await workspace();
  const add = async (tenant_id = tenant, status = "active") => (await prisma.users.create({
    data: { tenant_id, status, email: randomUUID() + "@example.test", password_hash: "test", role: "user" },
  })).id;
  const old = await add(), successor = await add(), other = await add();
  const foreign = await add((await workspace()).id), inactive = await add(tenant, "inactive");
  const keys = () => generateKeyPairSync("ed25519");
  const maker = keys(), checker = keys();
  const pub = (k: typeof maker) => k.publicKey.export({ type: "spki", format: "der" }).toString("base64");
  const now = Math.floor(Date.now() / 1000);
  const base = { audience: "test", tenant, successor, lastEvent: 1, owners: [] as number[],
    ticket: "INC-123", reason: "lost_binding", issued: now - 5, expires: now + 300 };
  const signed = (change: Partial<typeof base> = {}) => {
    const r = { ...base, ...change };
    const bytes = Buffer.from(JSON.stringify(["eoffice.owner.recover.v1", r.audience, r.tenant,
      r.successor, r.lastEvent, r.owners, r.ticket, r.reason, r.issued, r.expires]));
    const proof = (k: typeof maker) => sign(null, bytes, k.privateKey).toString("base64url");
    return { ...r, maker: proof(maker), checker: proof(checker) };
  };
  const reject = (input: unknown, code = "RECOVERY_DENIED") => assert.rejects(recoverOwner(input), { code });
  const history = () => prisma.tenant_owner_events.findMany({ where: { tenant_id: tenant }, orderBy: { id: "asc" } });
  const members = async () => (await prisma.tenant_owners.findMany({ where: { tenant_id: tenant } })).map(x => x.user_id);
  env.OWNER_RECOVERY_AUDIENCE = "test";
  env.OWNER_RECOVERY_TENANT_ID = String(tenant);
  env.OWNER_RECOVERY_MAKER_KEY = pub(maker);
  env.OWNER_RECOVERY_CHECKER_KEY = undefined;
  await reject(signed());
  env.OWNER_RECOVERY_CHECKER_KEY = pub(maker);
  const duplicate = signed();
  await reject({ ...duplicate, checker: duplicate.maker });
  env.OWNER_RECOVERY_CHECKER_KEY = pub(checker);
  await reject(signed(), "RECOVERY_STALE");
  await prisma.$transaction(tx => initializeOwner(tx, tenant, old));
  base.lastEvent = (await history())[0].id;
  base.owners = [old];
  base.reason = "inactive_owners";
  await t.test("an active owner prevents emergency replacement", async () => {
    await reject(signed(), "RECOVERY_STALE");
    assert.deepEqual(await members(), [old]);
  });
  await prisma.users.updateMany({ where: { tenant_id: tenant, id: old }, data: { status: "inactive" } });
  await t.test("reject wrong scope, stale state, changed payload, wrong signer and expired approval", async () => {
    await reject(signed({ audience: "elsewhere" }));
    await reject(signed({ tenant: tenant + 1 }));
    await reject({ ...signed(), successor: other });
    await reject({ ...signed(), actor: old });
    await reject({ ...signed(), checker: signed().maker });
    await reject(signed({ issued: now - 60, expires: now - 1 }));
    await reject(signed({ issued: now + 120, expires: now + 200 }));
    await reject(signed({ expires: now + 1000 }));
    await reject(signed({ lastEvent: base.lastEvent + 1 }), "RECOVERY_STALE");
    await reject(signed({ owners: [], reason: "lost_binding" }), "RECOVERY_STALE");
    for (const id of [foreign, inactive, old]) await reject(signed({ successor: id }), "RECOVERY_STALE");
    assert.equal((await history()).length, 1);
    assert.deepEqual(await members(), [old]);
  });
  await t.test("a failed ledger write rolls back the replacement", async () => {
    // A session-local trigger is unavailable on a pooled transaction. Install a fixture-only
    // constraint for this synthetic tenant, then remove it even if the assertion fails.
    assert.ok(Number.isSafeInteger(tenant) && tenant > 0);
    const constraint = "recovery_fixture_" + tenant;
    await prisma.$executeRawUnsafe(
      `ALTER TABLE tenant_owner_events ADD CONSTRAINT ${constraint}
       CHECK (tenant_id <> ${tenant} OR action <> 'remove') NOT VALID`);
    try {
      await assert.rejects(recoverOwner(signed()), error => String(error).includes(constraint));
      assert.deepEqual(await members(), [old]);
      assert.equal((await history()).length, 1);
    } finally {
      await prisma.$executeRawUnsafe(`ALTER TABLE tenant_owner_events DROP CONSTRAINT ${constraint}`);
    }
  });
  await t.test("competing approvals commit once, remove dormant binding and do not grant admin", async () => {
    const requests = [signed(), signed({ successor: other })];
    const results = await Promise.allSettled(requests.map(recoverOwner));
    assert.equal(results.filter(x => x.status === "fulfilled").length, 1);
    const winner = requests[results.findIndex(x => x.status === "fulfilled")];
    await reject(winner, "RECOVERY_STALE");
    await prisma.users.updateMany({ where: { tenant_id: tenant, id: old }, data: { status: "active" } });
    assert.deepEqual(await members(), [winner.successor]);
    assert.equal(await prisma.user_roles.count({ where: { user_id: winner.successor } }), 0);
    const events = await history();
    assert.deepEqual(events.map(e => e.action), ["bootstrap", "recover", "remove"]);
    assert.equal((events[1].recovery as { ticket: string }).ticket, base.ticket);
    assert.ok(!JSON.stringify(events).includes(winner.maker));
    base.lastEvent = events[2].id;
  });
  await t.test("lost bindings require existing history and fresh signatures", async () => {
    await prisma.tenant_owners.deleteMany({ where: { tenant_id: tenant } });
    await recoverOwner(signed({ owners: [], reason: "lost_binding", successor: old }));
    assert.deepEqual(await members(), [old]);
    assert.equal((await history()).length, 4);
  });
});
