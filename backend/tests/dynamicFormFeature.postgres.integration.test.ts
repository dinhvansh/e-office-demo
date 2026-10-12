import assert from "node:assert/strict";
import test from "node:test";
import http from "node:http";
import { once } from "node:events";
import express from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../src/config/prisma";
import { env } from "../src/config/env";
import { errorHandler } from "../src/core/middlewares/errorHandler";
import { dynamicFormCapabilitiesRouter } from "../src/modules/dynamicForms/dynamicFormCapabilities.routes";
import { authGuard } from "../src/modules/auth/auth.middleware";
import { dynamicFormFeatureService, requireDynamicFormsEnabled, DYNAMIC_FORM_SETTING_KEY } from "../src/modules/dynamicForms/dynamicFormFeature.service";

test("Admin feature toggle persists, enforces current role and isolates tenants", { skip: process.env.RUN_POSTGRES_INTEGRATION !== "1" }, async () => {
  const prefix = `feature-${process.pid}-${Date.now()}`;
  const first = await prisma.tenants.create({ data: { name: prefix, domain: `${prefix}.test`, status: "active" } });
  const other = await prisma.tenants.create({ data: { name: `${prefix}-other`, domain: `${prefix}-other.test`, status: "active" } });
  const createUser = (tenantId: number, role: string, suffix: string) => prisma.users.create({ data: { tenant_id: tenantId, email: `${prefix}-${suffix}@test.local`, password_hash: "test-only", role, status: "active" } });
  const admin = await createUser(first.id, "admin", "admin");
  const member = await createUser(first.id, "user", "member");
  const otherAdmin = await createUser(other.id, "admin", "other");
  // Member token deliberately claims admin; authorization must use the current database role.
  const token = (userId: number, tenantId: number) => jwt.sign({ sub: userId, tenantId, role: "admin" }, env.JWT_SECRET);
  const app = express(); app.use(express.json()); app.use("/capabilities", dynamicFormCapabilitiesRouter);
  app.get("/guarded", authGuard, requireDynamicFormsEnabled, (_req, res) => res.json({ success: true })); app.use(errorHandler);
  const server = http.createServer(app); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const address = server.address(); if (!address || typeof address === "string") throw new Error("Test server failed");
  const url = `http://127.0.0.1:${address.port}`;
  const call = async (path: string, accessToken?: string, body?: unknown) => {
    const response = await fetch(url + path, { method: body === undefined ? "GET" : "PUT", headers: { "Content-Type": "application/json", ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() as { data?: { dynamic_forms: boolean } } };
  };
  const previous = env.DYNAMIC_FORMS_ENABLED; env.DYNAMIC_FORMS_ENABLED = "false";
  try {
    assert.equal((await call("/capabilities")).status, 401);
    assert.equal((await call("/capabilities", token(admin.id, first.id))).body.data?.dynamic_forms, false);
    assert.equal((await call("/guarded", token(admin.id, first.id))).status, 404);
    assert.equal((await call("/capabilities", token(member.id, first.id), { dynamic_forms: true })).status, 403);
    assert.equal((await call("/capabilities", token(admin.id, first.id), { dynamic_forms: "true" })).status, 400);
    assert.equal((await call("/capabilities", token(admin.id, first.id), { dynamic_forms: true, tenant_id: other.id })).status, 400);
    assert.equal((await call("/capabilities", token(admin.id, first.id), { dynamic_forms: true })).status, 200);
    assert.equal(await dynamicFormFeatureService.isEnabled(first.id), true);
    assert.equal((await call("/guarded", token(admin.id, first.id))).status, 200);
    assert.equal((await call("/capabilities", token(otherAdmin.id, other.id))).body.data?.dynamic_forms, false);
    assert.equal((await call("/capabilities", token(admin.id, other.id), { dynamic_forms: true })).status, 401);
    const stored = await prisma.tenant_settings.findUniqueOrThrow({ where: { tenant_id_setting_key: { tenant_id: first.id, setting_key: DYNAMIC_FORM_SETTING_KEY } } });
    assert.equal(stored.setting_value, true); assert.equal(stored.updated_by, admin.id);
    assert.equal(await prisma.dynamic_form_audit_events.count({ where: { tenant_id: first.id, event: "DYNAMIC_FORMS_TOGGLED" } }), 1);
    await prisma.users.update({ where: { id: admin.id }, data: { role: "super_admin" } });
    assert.equal((await call("/capabilities", token(admin.id, first.id), { dynamic_forms: false })).status, 200);
    env.DYNAMIC_FORMS_ENABLED = "true";
    assert.equal(await dynamicFormFeatureService.isEnabled(first.id), false);
    assert.equal(await dynamicFormFeatureService.isEnabled(other.id), true);
    assert.equal((await call("/guarded", token(admin.id, first.id))).status, 404);
  } finally {
    env.DYNAMIC_FORMS_ENABLED = previous;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.dynamic_form_audit_events.deleteMany({ where: { tenant_id: { in: [first.id, other.id] } } });
    await prisma.users.deleteMany({ where: { tenant_id: { in: [first.id, other.id] } } });
    await prisma.tenants.deleteMany({ where: { id: { in: [first.id, other.id] } } });
    await prisma.$disconnect();
  }
});
