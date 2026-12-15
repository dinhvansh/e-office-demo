import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { prisma } from "../src/config/prisma";
import { emailService } from "../src/modules/common/email.service";
import { processOutboxBatch } from "../src/workers/outbox.worker";

// A batch polls the whole queue. Never run it against the application's shared schema.
test("PostgreSQL outbox claim ownership", {
  skip: process.env.RUN_POSTGRES_INTEGRATION !== "1",
}, async (t) => {
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(process.env.NODE_ENV, "test");
  assert.equal(url.pathname, "/eoffice_test");
  assert.equal(url.searchParams.get("schema"), "outbox_ci");
  t.after(async () => { await prisma.$disconnect(); });
  const [db] = await prisma.$queryRaw<Array<{ db: string; ns: string }>>
    `SELECT current_database() AS db, current_schema() AS ns`;
  assert.deepEqual(db, { db: "eoffice_test", ns: "outbox_ci" });
  assert.equal(await prisma.outbox_events.count(), 0, "expected an isolated empty queue");

  for (const scenario of ["success", "late success", "late failure", "recovered delivery", "retry"] as const) {
    await t.test(scenario, async (sub) => {
      const key = randomUUID();
      const row = await prisma.outbox_events.create({ data: {
        aggregate_type: "test", aggregate_id: key, deduplication_key: key, tenant_id: 1,
        event_type: "EMAIL_DELIVERY_REQUESTED", available_at: new Date(0),
        payload: { template: "sign_completed", data: { recipientEmail: "fixture@example.test" } },
      } });
      const where = { id: row.id };
      const read = () => prisma.outbox_events.findUniqueOrThrow({ where });
      const original = emailService.deliver;
      sub.after(async () => {
        emailService.deliver = original;
        await prisma.outbox_events.delete({ where });
      });
      let calls = 0;
      let replacement: Date | null = null;
      let recovered = 0;
      emailService.deliver = async () => {
        calls++;
        if (calls > 1 || scenario === "success") return;
        if (scenario === "retry") throw new Error("synthetic transient failure");
        const claim = await read();
        if (!claim.locked_at) return;
        if (scenario === "recovered delivery") {
          // While the first delivery is outstanding, let another batch recover it.
          await prisma.outbox_events.update({ where, data: { locked_at: new Date(0) } });
          recovered = await processOutboxBatch(1);
          throw new Error("old worker finished late");
        }
        replacement = new Date(claim.locked_at.getTime() + 1000);
        await prisma.outbox_events.update({ where, data: { locked_at: replacement } });
        if (scenario === "late failure") throw new Error("old worker finished late");
      };
      const started = Date.now();
      const count = await processOutboxBatch(1);
      const result = await read();
      assert.equal(count, scenario === "success" ? 1 : 0);
      assert.equal(calls, scenario === "recovered delivery" ? 2 : 1);
      assert.equal(result.attempt_count, scenario === "retry" ? 1 : 0);
      if (scenario === "retry") {
        assert.equal(result.status, "pending");
        assert.equal(result.locked_at, null);
        assert.equal(result.processed_at, null);
        assert.ok(result.available_at.getTime() >= started + 2000);
        assert.equal(result.last_error, "Outbox dispatch failed");
      } else if (scenario === "late success" || scenario === "late failure") {
        assert.ok(replacement);
        assert.equal(result.status, "processing");
        assert.deepEqual(result.locked_at, replacement);
        assert.equal(result.processed_at, null);
        assert.equal(result.last_error, null);
      } else {
        if (scenario === "recovered delivery") assert.equal(recovered, 1);
        assert.equal(result.status, "processed");
        assert.ok(result.processed_at);
        assert.equal(result.locked_at, null);
        assert.equal(result.last_error, null);
      }
    });
  }
});
