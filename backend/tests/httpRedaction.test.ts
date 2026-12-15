import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import morgan from "morgan";
import { accessRecord, currentRequestId, requestContext } from "../src/core/middlewares/requestContext";
import { errorHandler } from "../src/core/middlewares/errorHandler";

test("AT43 access logs and unknown failures omit secrets, including unmatched requests", async t => {
  const logs: string[] = [];
  const app = express();
  app.use(requestContext);
  app.use(morgan<express.Request, express.Response>((_, req, res) => accessRecord(req, res), {
    stream: { write: line => { logs.push(line); } },
  }));
  app.get("/verify/:token", async (req, res) => {
    await new Promise(resolve => setTimeout(resolve, 10));
    res.json({ id: currentRequestId() });
  });
  app.get("/fail/:token", (_req, _res, next) => next(new Error("synthetic-secret")));
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const errors: string[] = [];
  t.mock.method(console, "error", (...args: unknown[]) => errors.push(args.join(" ")));
  const call = (path: string) => fetch("http://127.0.0.1:" + address.port + path + "/synthetic-secret?q=private", {
    headers: { Authorization: "Bearer synthetic-secret", "X-Request-ID": "synthetic-secret",
      Referer: "https://example.test/synthetic-secret", "User-Agent": "private@example.test" },
  });
  const results = await Promise.all([call("/verify"), call("/verify"), call("/fail"), call("/missing")]);
  const ids = results.map(r => r.headers.get("x-request-id"));
  assert.equal(new Set(ids).size, 4);
  for (const i of [0, 1]) assert.equal((await results[i].json()).id, ids[i]);
  assert.equal((await results[2].json()).error.requestId, ids[2]);
  assert.equal(results[3].status, 404);
  assert.equal(logs.length, 4);
  assert.equal(errors.length, 1);
  assert.equal(JSON.parse(errors[0]).requestId, ids[2]);
  assert.ok(logs.some(line => JSON.parse(line).route === "/verify/:token"));
  assert.ok(logs.some(line => JSON.parse(line).route === "unmatched"));
  assert.doesNotMatch([...logs, ...errors].join(" "), /synthetic-secret|private|127\.0\.0\.1/);
});

test("document audit durably records the generated request ID in its tenant", {
  skip: process.env.RUN_POSTGRES_INTEGRATION !== "1",
}, async t => {
  const { prisma } = await import("../src/config/prisma");
  const { auditService } = await import("../src/modules/audit/audit.service");
  const [db] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
  assert.equal(db.db, "eoffice_test");
  const tenant = await prisma.tenants.create({ data: { name: "audit-test-" + crypto.randomUUID() } });
  const doc = await prisma.documents.create({ data: { tenant_id: tenant.id, file_path: "synthetic.pdf" } });
  t.after(async () => {
    await prisma.audit_logs.deleteMany({ where: { document_id: doc.id } });
    await prisma.documents.deleteMany({ where: { id: doc.id, tenant_id: tenant.id } });
    await prisma.tenants.delete({ where: { id: tenant.id } });
    await prisma.$disconnect();
  });
  const app = express();
  app.use(requestContext);
  app.get("/read", (_req, res, next) => {
    auditService.record({ tenantId: tenant.id, documentId: doc.id, event: "document.viewed" })
      .then(() => res.sendStatus(200)).catch(next);
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const response = await fetch("http://127.0.0.1:" + address.port + "/read");
  assert.equal(response.status, 200);
  await assert.rejects(auditService.record({ tenantId: tenant.id + 1, documentId: doc.id, event: "document.viewed" }),
    { code: "DOCUMENT_NOT_FOUND" });
  const rows = await prisma.audit_logs.findMany({ where: { document_id: doc.id } });
  assert.deepEqual(rows.map(row => row.metadata), [{ requestId: response.headers.get("x-request-id") }]);
});
