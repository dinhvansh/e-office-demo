import { once } from "node:events";
import express from "express";
import jwt from "jsonwebtoken";
import { env } from "../src/config/env";
import { errorHandler } from "../src/core/middlewares/errorHandler";
import rolesRouter from "../src/modules/roles/roles.routes";
import usersRouter from "../src/modules/users/users.routes";
import { apiTokensService } from "../src/modules/webhooks/apiTokens.service";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { prisma } from "../src/config/prisma";
import { applyGrantChange } from "../src/modules/roles/grantCeiling.service";
import { rolesService } from "../src/modules/roles/roles.service";

test("AT15 delegated authority", { skip: process.env.RUN_POSTGRES_INTEGRATION !== "1" }, async t => {
  t.after(async () => { await prisma.$disconnect(); });
  const [db] = await prisma.$queryRaw<{ db: string; ns: string }[]>
    `SELECT current_database() AS db, current_schema() AS ns`;
  assert.deepEqual(db, { db: "eoffice_test", ns: "grant_ci" });
  const tenant = async () => (await prisma.tenants.create({ data: { name: randomUUID(), status: "active" } })).id;
  const a = await tenant(), b = await tenant();
  const user = async (tenant_id: number) => (await prisma.users.create({ data: {
    tenant_id, email: randomUUID() + "@example.test", password_hash: "fixture", status: "active",
  } })).id;
  const actor = await user(a), recipient = await user(a), foreign = await user(b);
  const permission = async (resource: string, action: string) => (await prisma.permissions.upsert({
    where: { resource_action: { resource, action } }, create: { resource, action }, update: {},
  })).id;
  const read = await permission("documents", "read"), write = await permission("documents", "update");
  const unknown = await permission(randomUUID(), "outside");
  const editor = await prisma.roles.create({ data: { tenant_id: a, name: "editor",
    user_roles: { create: { user_id: actor } },
    role_permissions: { create: [read, await permission("roles", "create"), await permission("roles", "update"),
      await permission("roles", "delete"), await permission("users", "create"),
      await permission("users", "update"), await permission("users", "delete"), await permission("users", "manage_roles")].map(permission_id => ({ permission_id })) } } });
  const delegate = (permission_id: number, expires_at = new Date(Date.now() + 600000)) =>
    prisma.grant_authorities.create({ data: { tenant_id: a, user_id: actor, permission_id, expires_at } });
  const denied = (p: Promise<unknown>) => assert.rejects(p, { code: "GRANT_DENIED" });
  const create = (name: string, ids: number[]) => applyGrantChange(a, actor, { operation: "create", name, ids });
  const replace = (target: number, ids: number[]) => applyGrantChange(a, actor, { operation: "permissions", target, ids });
  const assign = (target: number, ids: number[]) => applyGrantChange(a, actor, { operation: "membership", target, ids });
  const last = () => prisma.grant_events.findFirstOrThrow({ where: { tenant_id: a }, orderBy: { id: "desc" } });
  const permissions = async (role_id: number) => (await prisma.role_permissions.findMany({ where: { role_id } })).map(r => r.permission_id);
  await t.test("use is not delegation and denied creation leaves only a denial record", async () => {
    assert.equal(await rolesService.checkPermission(actor, "documents", "read"), true);
    await denied(create("blocked", [read]));
    assert.equal(await prisma.roles.count({ where: { tenant_id: a } }), 1);
    assert.equal((await last()).reason, "outside_ceiling");
  });
  await delegate(write);
  const role = await create("custom", [write, write]);
  await t.test("delegation does not confer use and duplicate IDs collapse", async () => {
    assert.equal(await rolesService.checkPermission(actor, "documents", "update"), false);
    assert.deepEqual(await permissions(role), [write]);
    assert.deepEqual((await last()).after_ids, [write]);
  });
  await t.test("mixed, expired and unregistered permissions fail atomically", async () => {
    await denied(replace(role, [read, write]));
    await delegate(read, new Date(0));
    await denied(replace(role, [read]));
    await delegate(unknown);
    await denied(replace(role, [unknown]));
    assert.deepEqual(await permissions(role), [write]);
    assert.deepEqual((await last()).before_ids, [write]);
  });
  await t.test("self assignment and indirect escalation are denied", async () => {
    await denied(assign(actor, [role]));
    await denied(replace(editor.id, [write]));
    assert.equal((await last()).reason, "self_or_foreign_binding");
  });
  await t.test("tenant, protected role and editor boundaries", async () => {
    const other = await prisma.roles.create({ data: { name: "foreign", tenant_id: b } });
    const system = await prisma.roles.create({ data: { name: "system", tenant_id: a, is_system: true } });
    await denied(assign(foreign, [role]));
    await denied(assign(recipient, [other.id]));
    await denied(assign(recipient, [system.id]));
    await denied(replace(system.id, [write]));
    await denied(applyGrantChange(a, recipient, { operation: "create", name: "no editor", ids: [] }));
    await denied(applyGrantChange(a, foreign, { operation: "membership", target: recipient, ids: [role] }));
    assert.equal(await prisma.user_roles.count({ where: { user_id: recipient } }), 0);
  });
  await t.test("membership grants and removals record before and after", async () => {
    await assign(recipient, [role]);
    assert.equal(await rolesService.checkPermission(recipient, "documents", "update"), true);
    await assign(recipient, []);
    assert.equal(await rolesService.checkPermission(recipient, "documents", "update"), false);
    const audit = await last();
    assert.deepEqual([audit.actor_user_id, audit.target_id, audit.before_ids, audit.after_ids, audit.outcome],
      [actor, recipient, [role], [], "allow"]);
  });
  await t.test("permission replacement can remove and restore an authorized permission", async () => {
    await replace(role, []);
    assert.deepEqual(await permissions(role), []);
    await replace(role, [write]);
    assert.deepEqual(await permissions(role), [write]);
  });
  await t.test("unsupported narrower scopes cannot become tenant-wide assignments", async () => {
    const scoped = { operation: "membership" as const, target: recipient, ids: [role], department_id: 17 };
    await assert.rejects(applyGrantChange(a, actor, scoped), { code: "INVALID_GRANT" });
    assert.equal(await prisma.user_roles.count({ where: { user_id: recipient } }), 0);
  });
  await t.test("HTTP writes enforce delegation and roll back account changes", async sub => {
    const previous = env.GRANT_CEILING_ENABLED;
    env.GRANT_CEILING_ENABLED = "true";
    sub.after(() => { env.GRANT_CEILING_ENABLED = previous; });
    const app = express();
    app.use(express.json());
    app.use("/roles", rolesRouter);
    app.use("/users", usersRouter);
    app.use(errorHandler);
    const server = app.listen(0, "127.0.0.1");
    sub.after(() => { server.close(); });
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const port = address.port;
    const session = jwt.sign({ sub: actor, tenantId: a, role: "user" }, env.JWT_SECRET, { expiresIn: "2m" });
    async function call(method: string, path: string, status: number, body?: unknown, token = session) {
      const response = await fetch(`http://127.0.0.1:${port}` + path, {
        method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
      });
      const result = await response.json() as { data?: { id: number }; error?: unknown };
      assert.equal(response.status, status, method + " " + path + " " + JSON.stringify(result.error));
      return result.data;
    }
    const token = await apiTokensService.createForTenant(a, actor, "fixture");
    await call("POST", "/roles", 403, { name: "machine", permission_ids: [write] }, token.token);
    await call("POST", "/roles", 403, { name: "blocked", permission_ids: [read] });
    await call("POST", "/roles", 400, { name: "scope", permission_ids: [write], department_id: 1 });
    const created = await call("POST", "/roles", 201, { name: "Allowed", permission_ids: [write] });
    const path = "/roles/" + created.id;
    await call("PUT", path, 403, { name: "denied", permission_ids: [read] });
    assert.equal((await rolesService.getRoleById(created.id, a)).name, "Allowed");
    await call("PUT", path, 200, { name: "renamed", description: "persisted" });
    assert.deepEqual(await permissions(created.id), [write]);
    await call("PUT", path, 403, { name: "Admin" });
    await call("PUT", "/roles/" + editor.id, 403, { permission_ids: [write] });
    await call("PUT", "/users/" + actor, 403, { role_ids: [created.id] });
    const outside = await prisma.roles.create({ data: { tenant_id: a, name: "Outside",
      role_permissions: { create: { permission_id: read } } } });
    await call("PUT", "/roles/" + outside.id, 403, { name: "Misleading" });
    await call("PUT", "/roles/" + outside.id, 403, { description: "changed", permission_ids: [read] });
    assert.equal((await rolesService.getRoleById(outside.id, a)).name, "Outside");
    await call("DELETE", "/roles/" + outside.id + "/permissions/" + read, 403);
    await call("DELETE", "/roles/" + outside.id, 403);
    const department = await prisma.departments.create({ data: { tenant_id: a, name: "Team" } });
    const position = await prisma.positions.create({ data: { tenant_id: a, name: "Member", code: "MEM" } });
    const account = { email: randomUUID() + "@example.test", password: "Fixture9-" + randomUUID(),
      department_id: department.id, position_id: position.id };
    await call("POST", "/users", 403, { ...account, role_ids: [outside.id] });
    assert.equal(await prisma.users.count({ where: { email: account.email } }), 0);
    assert.equal((await last()).outcome, "deny");
    const added = await call("POST", "/users", 201, { ...account, role_ids: [created.id] });
    await call("PUT", "/users/" + added.id, 403, { full_name: "rolled back", role_ids: [outside.id] });
    assert.equal((await prisma.users.findUniqueOrThrow({ where: { id: added.id } })).full_name, null);
    await call("DELETE", path, 403);
    await call("PUT", "/users/" + added.id, 200, { status: "inactive" });
    await call("PUT", "/users/" + added.id, 200, { role_ids: [] });
    await call("PUT", "/users/" + added.id, 403, { role_ids: [created.id] });
    await call("PUT", "/users/" + added.id, 200, { status: "active" });
    await call("PUT", "/users/" + added.id, 200, { role_ids: [created.id] });
    await call("DELETE", path + "/permissions/" + write, 200);
    await call("PUT", "/users/" + added.id, 200, { role_ids: [] });
    assert.deepEqual(await permissions(created.id), []);
    await call("DELETE", path, 200);
    await call("DELETE", "/users/" + added.id, 200);
  });
  await t.test("a revoked delegation cannot authorize a pending change", async () => {
    let pending: Promise<void>;
    await prisma.$transaction(async tx => {
      await tx.grant_authorities.deleteMany({ where: { tenant_id: a, user_id: actor, permission_id: write } });
      pending = denied(assign(recipient, [role]));
      // Do not commit the revocation until the second transaction actually waits on our lock.
      const deadline = Date.now() + 4000;
      for (;;) {
        await tx.$queryRaw`SELECT pg_stat_clear_snapshot()::text`;
        const [row] = await tx.$queryRaw<{ blocked: boolean }[]>`
          SELECT EXISTS (SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
              AND query LIKE '%FROM grant_authorities a%') AS blocked`;
        if (row.blocked) break;
        assert.ok(Date.now() < deadline, "expected a pending grant check");
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    }, { timeout: 7000 });
    await pending;
    assert.equal((await last()).reason, "outside_ceiling");
    assert.equal(await prisma.user_roles.count({ where: { user_id: recipient } }), 0);
    await denied(replace(role, []));
    assert.deepEqual(await permissions(role), [write]);
  });
});
