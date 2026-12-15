import bcrypt from "bcryptjs";
import { tenantsRouter } from "../src/modules/tenants/tenants.routes";
import { apiTokensService } from "../src/modules/webhooks/apiTokens.service";
import jwt from "jsonwebtoken";
import { env } from "../src/config/env";
import usersRouter from "../src/modules/users/users.routes";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { prisma } from "../src/config/prisma";
import { errorHandler } from "../src/core/middlewares/errorHandler";
import { asyncHandler } from "../src/core/utils/asyncHandler";
import { provisioningService } from "../src/modules/provisioning/provisioning.service";
import { tenantBootstrapService } from "../src/modules/tenants/tenant-bootstrap.service";
import { changeOwner, initializeOwner } from "../src/modules/tenants/tenant-owner.service";
import { TenantsController } from "../src/modules/tenants/tenants.controller";
import { usersService } from "../src/modules/users/users.service";

test("Tenant Owner lifecycle", { skip: process.env.RUN_POSTGRES_INTEGRATION !== "1" }, async t => {
  t.after(async () => { await prisma.$disconnect(); });
  const [db] = await prisma.$queryRaw<{ db: string; ns: string }[]>
    `SELECT current_database() AS db, current_schema() AS ns`;
  assert.deepEqual(db, { db: "eoffice_test", ns: "owner_ci" });
  const tag = randomUUID();
  const input = { workspace_name: tag, owner_email: tag + "@example.test", owner_full_name: "Owner", password_hash: "synthetic-test-only" };
  const { tenant_id: tenant, owner_user_id: a } = await provisioningService.provision(input);
  const members = async () => (await prisma.tenant_owners.findMany({
    where: { tenant_id: tenant }, orderBy: { user_id: "asc" },
  })).map(x => x.user_id);
  const add = async (role: string, status = "active", tenant_id = tenant) => (await prisma.users.create({
    data: { tenant_id, email: randomUUID() + "@example.test", role, status, password_hash: "fixture" },
  })).id;
  const b = await add("user");
  const admin = await add("super_admin");
  const inactive = await add("admin", "inactive");
  const other = await prisma.tenants.create({ data: { name: tag + "-other", status: "active" } });
  const foreign = await add("admin", "active", other.id);

  await t.test("bootstrap is explicit, scoped, replayable and logged once", async () => {
    await tenantBootstrapService.bootstrapTenant(tenant, a);
    assert.deepEqual(await members(), [a]);
    assert.equal(await prisma.tenant_owner_events.count({ where: { tenant_id: tenant } }), 1);
    await assert.rejects(tenantBootstrapService.bootstrapTenant(tenant, b), { code: "OWNER_INITIALIZED" });
    await assert.rejects(tenantBootstrapService.bootstrapTenant(tenant, foreign), { code: "OWNER_MEMBER_REQUIRED" });
    assert.equal(await prisma.tenant_owners.count({ where: { tenant_id: other.id } }), 0);
  });
  await t.test("rollback leaves neither binding nor history", async () => {
    await assert.rejects(prisma.$transaction(async tx => {
      await initializeOwner(tx, other.id, foreign);
      throw new Error("fixture rollback");
    }), /fixture rollback/);
    assert.equal(await prisma.tenant_owners.count({ where: { tenant_id: other.id } }), 0);
    assert.equal(await prisma.tenant_owner_events.count({ where: { tenant_id: other.id } }), 0);
  });
  await t.test("admin labels and ordinary role replacement do not convey ownership", async () => {
    const label = await prisma.roles.create({ data: { tenant_id: tenant, name: "Tenant Owner" } });
    await usersService.updateUser(admin, tenant, { role_ids: [label.id] });
    await usersService.updateUser(a, tenant, { role_ids: [] });
    await assert.rejects(changeOwner(tenant, admin, b, "assign"), { code: "OWNER_REQUIRED" });
    await assert.rejects(changeOwner(tenant, a, a, "remove"), { code: "LAST_TENANT_OWNER" });
    assert.deepEqual(await members(), [a]);
  });
  await t.test("inactive and foreign members cannot be appointed", async () => {
    for (const id of [inactive, foreign]) {
      await assert.rejects(changeOwner(tenant, a, id, "assign"), { code: "OWNER_MEMBER_REQUIRED" });
    }
    assert.deepEqual(await members(), [a]);
  });
  await t.test("ordinary deactivation and deletion preserve owner and reports", async () => {
    await usersService.updateUser(b, tenant, { manager_id: a });
    await assert.rejects(usersService.updateUser(a, tenant, { status: "inactive", full_name: "changed" }), { code: "OWNER_TRANSFER_REQUIRED" });
    await assert.rejects(usersService.deleteUser(a, tenant), { code: "OWNER_TRANSFER_REQUIRED" });
    const owner = await prisma.users.findUniqueOrThrow({ where: { id: a } });
    assert.equal(owner.status, "active");
    assert.equal(owner.full_name, "Owner");
    assert.equal((await prisma.users.findUniqueOrThrow({ where: { id: b } })).manager_id, a);
  });
  await t.test("super_admin account HTTP operations remain in the authenticated tenant", async sub => {
    const app = express();
    app.use(express.json());
    app.use("/users", usersRouter);
    app.use(errorHandler);
    const server = app.listen(0, "127.0.0.1");
    sub.after(() => { server.close(); });
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const token = jwt.sign({ sub: admin, tenantId: tenant, role: "super_admin" }, env.JWT_SECRET, { expiresIn: "2m" });
    const call = async (path: string, method = "GET", body?: unknown) => {
      const response = await fetch(`http://127.0.0.1:${address.port}/users${path}`, {
        method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const raw = await response.text();
      assert.ok(!raw.includes("password_hash"));
      return { status: response.status, json: JSON.parse(raw) };
    };
    for (const path of ["", "/active"]) {
      const response = await call(path);
      assert.equal(response.status, 200);
      const rows = path ? response.json : response.json.data;
      assert.ok(rows.length && rows.every((row: { tenant_id: number }) => row.tenant_id === tenant));
    }
    assert.equal((await call("/" + foreign, "PUT", { full_name: "changed" })).status, 400);
    assert.equal((await call("/" + foreign, "DELETE")).status, 400);
    assert.equal((await prisma.users.findUniqueOrThrow({ where: { id: foreign } })).full_name, null);
    assert.equal((await call("/" + b, "PUT", { manager_id: foreign })).status, 400);
    assert.equal((await call("/" + b, "PUT", { full_name: "local" })).status, 200);
    assert.equal((await call("/" + a, "PUT", { status: "inactive" })).status, 400);
    assert.equal((await call("/" + a, "DELETE")).status, 400);
    const department = await prisma.departments.create({ data: { tenant_id: tenant, name: tag } });
    const position = await prisma.positions.create({ data: { tenant_id: tenant, name: tag, code: tag } });
    const account = { department_id: department.id, position_id: position.id, email: tag + "-member@example.test", password: "Local9-" + tag };
    assert.equal((await call("", "POST", { ...account, manager_id: foreign })).status, 400);
    assert.equal((await call("", "POST", account)).status, 201);
  });
  await t.test("inactive tenants cannot change owner membership", async () => {
    await prisma.tenants.update({ where: { id: tenant }, data: { status: "inactive" } });
    try {
      await assert.rejects(changeOwner(tenant, a, b, "assign"), { code: "TENANT_NOT_FOUND" });
      assert.deepEqual(await members(), [a]);
    } finally {
      await prisma.tenants.update({ where: { id: tenant }, data: { status: "active" } });
    }
  });
  await t.test("two concurrent resignations leave exactly one active owner", async () => {
    await changeOwner(tenant, a, b, "assign");
    await changeOwner(tenant, a, b, "assign");
    await tenantBootstrapService.bootstrapTenant(tenant, b);
    assert.equal((await prisma.users.findUniqueOrThrow({ where: { id: b } })).role, "user");
    assert.equal(await prisma.user_roles.count({ where: { user_id: b } }), 0);
    const outcomes = await Promise.allSettled([changeOwner(tenant, a, a, "remove"), changeOwner(tenant, b, b, "remove")]);
    assert.equal(outcomes.filter(x => x.status === "fulfilled").length, 1);
    const denied = outcomes.find(x => x.status === "rejected");
    assert.ok(denied && denied.status === "rejected" && denied.reason.code === "LAST_TENANT_OWNER");
    const remaining = await members();
    assert.equal(remaining.length, 1);
    const former = remaining[0] === a ? b : a;
    await usersService.updateUser(former, tenant, { status: "inactive" });
    assert.equal((await prisma.users.findUniqueOrThrow({ where: { id: remaining[0] } })).status, "active");
    const history = await prisma.tenant_owner_events.findMany({ where: { tenant_id: tenant }, orderBy: { id: "asc" } });
    assert.deepEqual(history.map(x => x.action), ["bootstrap", "assign", "remove"]);
    assert.equal(history[2].actor_user_id, former);
  });
  await t.test("handover requires a confirmed owner session and serializes simultaneous transfers", async sub => {
    const password = randomUUID();
    const password_hash = await bcrypt.hash(password, 4);
    const { tenant_id: scope, owner_user_id: sender } = await provisioningService.provision({
      ...input, workspace_name: randomUUID(), owner_email: randomUUID() + "@example.test", password_hash,
    });
    const targets = [await add("user", "active", scope), await add("user", "active", scope)];
    const dormant = await add("user", "inactive", scope);
    const privileged = await add("super_admin", "active", scope);
    await prisma.users.updateMany({ where: { tenant_id: scope, id: privileged }, data: { password_hash } });
    const app = express();
    app.use(express.json(), tenantsRouter, errorHandler);
    const server = app.listen(0, "127.0.0.1");
    const original = env.TENANT_OWNER_TRANSFER_ENABLED;
    sub.after(() => { env.TENANT_OWNER_TRANSFER_ENABLED = original; server.close(); });
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const session = (sub: number) => jwt.sign({ sub, tenantId: scope }, env.JWT_SECRET, { expiresIn: "2m" });
    const send = async (id: number, token = session(sender), extra = {}) => {
      const result = await fetch(`http://127.0.0.1:${address.port}/me/owner-transfer`, {
        method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ successor_user_id: id, current_password: password, ...extra }),
      });
      const raw = await result.text();
      assert.ok(!raw.includes(password) && !raw.includes(password_hash));
      return result.status;
    };
    env.TENANT_OWNER_TRANSFER_ENABLED = "false";
    assert.equal(await send(targets[0]), 404);
    env.TENANT_OWNER_TRANSFER_ENABLED = "true";
    const api = await apiTokensService.createForTenant(scope, sender, "test");
    assert.equal(await send(targets[0], api.token), 403);
    assert.equal(await send(targets[0], session(privileged)), 403);
    assert.equal(await send(targets[0], undefined, { current_password: "wrong" }), 403);
    assert.equal(await send(targets[0], undefined, { tenant_id: tenant }), 400);
    assert.equal(await send(sender), 400);
    assert.equal(await send(dormant), 409);
    assert.equal(await send(foreign), 409);
    assert.equal(await prisma.tenant_owner_events.count({ where: { tenant_id: scope } }), 1);
    const results = await Promise.all(targets.map(id => send(id)));
    assert.deepEqual([...results].sort(), [200, 403]);
    const winner = targets[results.indexOf(200)];
    const owners = await prisma.tenant_owners.findMany({ where: { tenant_id: scope }, include: { user: true } });
    assert.deepEqual(owners.map(row => [row.user_id, row.user.role]), [[winner, "user"]]);
    const events = await prisma.tenant_owner_events.findMany({ where: { tenant_id: scope }, orderBy: { id: "asc" } });
    assert.deepEqual(events.slice(1).map(row => [row.action, row.actor_user_id, row.user_id]),
      [["assign", sender, winner], ["remove", sender, sender]]);
    assert.equal(await send(winner), 403);
    assert.equal(await send(winner), 429);
  });
  await t.test("HTTP onboarding requires explicit confirmation and commits one owner", async sub => {
    const app = express();
    app.use(express.json());
    app.post("/create-with-admin", asyncHandler(new TenantsController().createWithAdmin));
    app.use(errorHandler);
    const server = app.listen(0, "127.0.0.1");
    sub.after(() => { server.close(); });
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const email = tag + "-http@example.test";
    const send = (owner_email?: string) => fetch(`http://127.0.0.1:${address.port}/create-with-admin`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenant_name: tag + "-http", admin_email: email, admin_full_name: "Fixture",
        admin_password: "Fixture2-" + tag, owner_email }),
    });
    assert.equal((await send()).status, 400);
    assert.equal((await send(input.owner_email)).status, 400);
    assert.equal(await prisma.tenants.count({ where: { name: tag + "-http" } }), 0);
    const response = await send(email);
    assert.equal(response.status, 201);
    const { data } = await response.json() as { data: { tenant: { id: number }; admin: { id: number } } };
    assert.equal(await prisma.tenant_owners.count({ where: { tenant_id: data.tenant.id, user_id: data.admin.id } }), 1);
  });
});
