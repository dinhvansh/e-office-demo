import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../src/config/prisma";

test("application HTTP, membership, publication, writes and tenant isolation", {
  skip: process.env.RUN_POSTGRES_INTEGRATION !== "1", timeout: 60000,
}, async t => {
  const [db] = await prisma.$queryRaw<{ ns: string }[]>`SELECT current_schema() AS ns`;
  assert.ok(["wave5check", "applications_ci"].includes(db.ns));
  assert.equal(process.env.APPLICATIONS_ENABLED, "true");
  const { app } = await import("../src/app");
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => { server.close(); await prisma.$disconnect(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port + "/api/v1";
  const tokens: string[] = [];
  async function request(index: number, path: string, method = "GET", body?: unknown, status = 200) {
    const resp = await fetch(base + path, { method, headers: {
      "Content-Type": "application/json", ...(index < 0 ? {} : { Authorization: "Bearer " + tokens[index] }),
    }, body: JSON.stringify(body) });
    const result = await resp.json();
    assert.equal(resp.status, status, method + " " + path + " " + (result.error?.code ?? resp.status));
    return result.data;
  }
  const password = randomUUID();
  const password_hash = await bcrypt.hash(password, 5);
  const tenants = await Promise.all([0, 1].map(() => prisma.tenants.create({ data: { name: randomUUID(), status: "active" } })));
  const ids: number[] = [];
  for (let i = 0; i < 6; i++) {
    const tenant_id = tenants[i === 5 ? 1 : 0].id;
    const email = randomUUID() + "@example.test";
    const { id } = await prisma.users.create({ data: { email, tenant_id, password_hash, status: "active" } });
    ids.push(id);
    if (i === 0 || i === 5) await prisma.tenant_owners.create({ data: { user_id: id, tenant_id } });
    tokens.push((await request(-1, "/auth/login", "POST", { email, password })).tokens.accessToken);
  }
  const manifest = { schemaVersion: "1.0", code: "MEMO", name: "Memo", policyRef: "owner", forms: [],
    entities: [{ key: "note", fields: [{ key: "title", label: "Title", type: "TEXT", required: true, indexed: true }] }] };
  const input = { code: manifest.code, name: manifest.name, environment: "TEST", manifest };
  const apps = "/applications";
  await request(-1, apps, "GET", undefined, 401);
  await request(1, apps, "POST", input, 403);
  await request(0, apps, "POST", { ...input, tenant_id: tenants[1].id }, 400);
  const created = await request(0, apps, "POST", input, 201);
  const root = apps + "/" + created.id + "/TEST";
  await request(5, root, "GET", undefined, 404);
  const grant = (i: number, role: string, status = 200) => request(0, root + "/members", "PUT", { user_id: ids[i], role }, status);
  await grant(5, "USER", 404);
  await grant(1, "REVIEWER");
  await grant(2, "PUBLISHER");
  await grant(3, "USER");
  await grant(4, "USER");
  await request(0, apps, "POST", { ...input, environment: "PROD" }, 201);
  await request(3, root.replace("/TEST", "/PROD"), "GET", undefined, 404);
  const saved = await request(1, root);
  const decision = { lock_version: saved.draft.lock_version, hash: saved.draft.hash };
  await request(0, root + "/review", "POST", decision, 403);
  await request(1, root + "/review", "POST", decision);
  await grant(1, "NONE");
  await request(2, root + "/publish", "POST", decision, 409);
  await grant(1, "REVIEWER");
  await request(1, root + "/review", "POST", decision);
  await request(2, root + "/publish", "POST", decision);
  await request(2, root + "/publish", "POST", decision, 409);
  const workspace = await request(3, root);
  assert.equal(workspace.draft, null);
  assert.deepEqual(workspace.members, []);
  const records = root + "/records/note";
  await request(0, records, "GET", undefined, 403);
  const row = await request(3, records, "POST", { values: { title: "Synthetic note" } });
  assert.equal(row.release_id, workspace.app.active_release_id);
  await request(4, records + "/" + row.id, "GET", undefined, 404);
  assert.equal((await request(4, records)).total, 0);
  const update = { row_version: row.row_version, values: { title: "Corrected" } };
  const url = records + "/" + row.id;
  const responses = await Promise.all([0, 1].map(() => fetch(base + url, { method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + tokens[3] }, body: JSON.stringify(update) })));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  assert.equal((await request(3, url + "/history")).items.length, 2);
  assert.equal((await request(3, records + "?filter=title&value=Corrected")).total, 1);
  const events = await prisma.platform_app_events.findMany({ where: { app_id: created.id, tenant_id: tenants[0].id } });
  assert.equal(events.filter(e => e.kind === "published").length, 1);
  assert.equal(JSON.stringify(events).includes("Corrected"), false);
  const revision = structuredClone(manifest);
  revision.entities[0].fields[0].label = "Renamed";
  await request(0, root + "/draft", "PUT", { manifest: revision, lock_version: 0, active_release_id: row.release_id });
  const draft = (await request(1, root)).draft;
  const second = { lock_version: draft.lock_version, hash: draft.hash };
  await request(1, root + "/review", "POST", second);
  await request(2, root + "/publish", "POST", second);
  const next = (await request(0, root)).app.active_release_id;
  assert.notEqual(next, row.release_id);
  // A stale tab can have the same empty draft version after someone else publishes.
  await request(0, root + "/draft", "PUT", { manifest, lock_version: 0, active_release_id: row.release_id }, 409);
  assert.equal((await request(0, root)).draft, null);
  assert.equal((await request(3, url)).fields[0].label, "Title");
  await request(0, root + "/rollback", "POST", { release_id: row.release_id, active_release_id: next, lock_version: 0 });
  const rollback = await request(0, root);
  assert.equal(rollback.app.active_release_id, next);
  assert.equal(rollback.draft.reviewer_id, null);
  assert.equal(rollback.draft.manifest.entities[0].fields[0].label, "Title");
  await grant(3, "NONE");
  await request(3, url, "GET", undefined, 404);
});
