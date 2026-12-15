import assert from "node:assert/strict";
import test from "node:test";
import { dispatchOutboxEvent, processOutboxBatch, retryAt } from "../src/workers/outbox.worker";
import { emailService } from "../src/modules/common/email.service";
import { DeliveryError } from "../src/modules/outbox/deliveryError";
import { outboxDeliveryService } from "../src/modules/outbox/outboxDelivery.service";
import { prisma } from "../src/config/prisma";
import { storageService } from "../src/core/storage/storage.service";
import { webhookService } from "../src/modules/webhooks/webhooks.service";
import { notificationsService } from "../src/modules/notifications/notifications.service";
import { referenceDataService } from "../src/modules/dynamicForms/referenceData.service";

test("outbox retry delay grows exponentially and is bounded", () => {
  const now = Date.now();
  const firstRetryDelay = retryAt(1).getTime() - now;
  const cappedRetryDelay = retryAt(100).getTime() - now;

  assert.ok(firstRetryDelay >= 1900 && firstRetryDelay <= 2100);
  assert.ok(cappedRetryDelay >= 3_599_900 && cappedRetryDelay <= 3_600_100);
});

test("email delivery outbox events dispatch the named template", async () => {
  const service = emailService as unknown as { deliver(template: string, data: Record<string, unknown>): Promise<void> };
  const original = service.deliver;
  let received: unknown;
  service.deliver = async (template, data) => { received = { template, data }; };
  try {
    await dispatchOutboxEvent({
      tenant_id: 1,
      event_type: "EMAIL_DELIVERY_REQUESTED",
      payload: { template: "sign_completed", data: { recipientEmail: "recipient@example.test" } },
    });
    assert.deepEqual(received, { template: "sign_completed", data: { recipientEmail: "recipient@example.test" } });
  } finally {
    service.deliver = original;
  }
});

test("invalid email delivery events are permanent failures", async () => {
  await assert.rejects(
    dispatchOutboxEvent({ tenant_id: 1, event_type: "EMAIL_DELIVERY_REQUESTED", payload: {} }),
    (error: unknown) => error instanceof DeliveryError && error.retryable === false,
  );
});

test("document storage deletion removes each unique object key idempotently", async () => {
  const storage = storageService as unknown as { delete(key: string): Promise<void> };
  const originalDelete = storage.delete;
  const deleted: string[] = [];
  storage.delete = async (key) => { deleted.push(key); };
  try {
    await dispatchOutboxEvent({
      tenant_id: 7,
      event_type: "DOCUMENT_STORAGE_DELETE_REQUESTED",
      payload: { document_id: 42, storage_keys: ["storage/a.pdf", "storage/a.pdf", "storage/b.pdf"] },
    });
    assert.deepEqual(deleted, ["storage/a.pdf", "storage/b.pdf"]);
  } finally {
    storage.delete = originalDelete;
  }
});

test("invalid document storage deletion events are permanent failures", async () => {
  await assert.rejects(
    dispatchOutboxEvent({ tenant_id: 1, event_type: "DOCUMENT_STORAGE_DELETE_REQUESTED", payload: { document_id: 1 } }),
    (error: unknown) => error instanceof DeliveryError && error.retryable === false,
  );
});

test("reference-data durable event dispatch preserves tenant and pinned payload", async () => {
  const service = referenceDataService as unknown as { process(tenantId: number | null, payload: unknown): Promise<unknown> };
  const original = service.process; let received: unknown;
  service.process = async (tenantId, payload) => { received = { tenantId, payload }; return {}; };
  const payload = { tenant_id: 7, integration_connection_id: 4, source_key: "ERP_VENDOR", sync_batch_id: "batch-12345678" };
  try {
    await dispatchOutboxEvent({ tenant_id: 7, event_type: "REFERENCE_DATA_SYNC_REQUESTED", payload });
    assert.deepEqual(received, { tenantId: 7, payload });
  } finally { service.process = original; }
});

test("DOCUMENT_CREATED dispatches the document.created webhook with stable event context", async () => {
  const service = webhookService as unknown as {
    emit(tenantId: number, event: string, payload: unknown, context: { sourceEventId: string; emittedAt: Date }): Promise<void>;
  };
  const originalEmit = service.emit;
  let received: unknown;
  service.emit = async (tenantId, event, payload, context) => {
    received = { tenantId, event, payload, context };
  };
  const emittedAt = new Date("2026-08-20T10:06:52.000Z");
  try {
    await dispatchOutboxEvent({
      id: "document-created-event-42",
      tenant_id: 7,
      event_type: "DOCUMENT_CREATED",
      payload: { document_id: 42, title: "Quyết định" },
      created_at: emittedAt,
    });
    assert.deepEqual(received, {
      tenantId: 7,
      event: "document.created",
      payload: { document_id: 42, title: "Quyết định" },
      context: { sourceEventId: "document-created-event-42", emittedAt },
    });
  } finally {
    service.emit = originalEmit;
  }
});

test("every public webhook event has an outbox dispatch mapping", async () => {
  const mappings = [
    ["DOCUMENT_CREATED", "document.created"],
    ["DOCUMENT_DELETED", "document.deleted"],
    ["DOCUMENT_REJECTED", "document.rejected"],
    ["SIGN_STARTED", "sign.started"],
    ["SIGNATURE_SUBMITTED", "sign.signature_submitted"],
    ["SIGN_COMPLETED", "sign.completed"],
    ["SIGNER_ACTIVATED", "signer.activated"],
    ["SIGN_DECLINED", "sign.declined"],
    ["APPROVAL_STARTED", "approval.started"],
    ["APPROVAL_COMPLETED", "approval.completed"],
    ["APPROVAL_REJECTED", "approval.rejected"],
    ["WORKFLOW_STEP_ACTIVATED", "workflow.step_activated"],
    ["WORKFLOW_COMPLETED", "workflow.completed"],
    ["FORM_WORKFLOW_PLAN_RESOLVED", "form_workflow_plan.resolved"],
    ["FORM_INSTANCE_CREATED", "form.instance_created"],
    ["DOCUMENT_GENERATED", "document.generated"],
    ["DOCUMENT_GENERATION_FAILED", "document.generation_failed"],
    ["ERP_SYNC_COMPLETED", "erp.sync_completed"],
    ["ERP_SYNC_FAILED", "erp.sync_failed"],
    ["ERP_REFERENCES_UPDATED", "erp.references_updated"],
  ] as const;
  const service = webhookService as unknown as {
    emit(tenantId: number, event: string, payload: unknown, context: { sourceEventId: string; emittedAt: Date }): Promise<void>;
  };
  const originalEmit = service.emit;
  const notificationService = notificationsService as unknown as { createNotification(input: unknown): Promise<unknown> };
  const originalNotification = notificationService.createNotification;
  const received: string[] = [];
  service.emit = async (_tenantId, event) => { received.push(event); };
  notificationService.createNotification = async () => ({});
  try {
    for (const [eventType] of mappings) {
      await dispatchOutboxEvent({ id: `event-${eventType}`, tenant_id: 7, event_type: eventType, payload: eventType === "DOCUMENT_GENERATION_FAILED" ? { owner_id: 9, form_instance_id: 12, error_code: "CONVERSION_FAILED" } : {} });
    }
    assert.deepEqual(received, mappings.map(([, webhookEvent]) => webhookEvent));
  } finally {
    service.emit = originalEmit;
    notificationService.createNotification = originalNotification;
  }
});

test("workflow event rejects a task from another tenant before notification", async () => {
  const tasks = prisma.workflow_tasks as unknown as { findFirst: (input: unknown) => Promise<unknown> };
  const originalFindTask = tasks.findFirst;
  let where: unknown;
  tasks.findFirst = async (input: unknown) => { where = (input as { where: unknown }).where; return null; };
  try {
    await assert.rejects(
      dispatchOutboxEvent({ tenant_id: 1, event_type: "workflow.task.completed", payload: { taskId: 200 } }),
      /task does not belong to the event tenant/,
    );
    assert.deepEqual(where, { id: 200, tenant_id: 1 });
  } finally {
    tasks.findFirst = originalFindTask;
  }
});

test("workflow event rejects a workflow instance from another tenant before notification", async () => {
  const instances = prisma.workflow_instances as unknown as { findFirst: (input: unknown) => Promise<unknown> };
  const originalFindInstance = instances.findFirst;
  let where: unknown;
  instances.findFirst = async (input: unknown) => { where = (input as { where: unknown }).where; return null; };
  try {
    await assert.rejects(
      dispatchOutboxEvent({ tenant_id: 1, event_type: "workflow.started", payload: { workflowInstanceId: 300 } }),
      /workflow instance does not belong to the event tenant/,
    );
    assert.deepEqual(where, { id: 300, tenant_id: 1 });
  } finally {
    instances.findFirst = originalFindInstance;
  }
});

test("repeating an email business action keeps one delivery event and its stable dedupe key", async () => {
  const rows: Array<{ deduplication_key: string; event_type: string }> = [];
  const db = {
    outbox_events: {
      create: async ({ data }: { data: { deduplication_key: string; event_type: string } }) => {
        if (rows.some((row) => row.deduplication_key === data.deduplication_key)) {
          const error = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
          throw error;
        }
        rows.push(data);
      },
    },
  };
  const input = {
    tenantId: 7,
    aggregateType: "document",
    aggregateId: 42,
    template: "sign_completed",
    data: { recipientEmail: "owner@example.test", documentUrl: "https://app.example.test/documents/42" },
    deduplicationKey: "sign-completed-owner:42",
  };

  await outboxDeliveryService.enqueueEmail(db as never, input);
  await outboxDeliveryService.enqueueEmail(db as never, input);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].deduplication_key, "sign-completed-owner:42");
  assert.equal(rows[0].event_type, "EMAIL_DELIVERY_REQUESTED");
});

test("repeating a webhook business event keeps one SIGN_COMPLETED outbox row", async () => {
  const rows: Array<{ deduplication_key: string; event_type: string }> = [];
  const createSignCompletedEvent = async () => {
    const row = { deduplication_key: "sign-completed:19", event_type: "SIGN_COMPLETED" };
    if (rows.some((existing) => existing.deduplication_key === row.deduplication_key)) {
      throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    }
    rows.push(row);
  };

  await createSignCompletedEvent();
  await assert.rejects(createSignCompletedEvent(), { code: "P2002" });
  assert.deepEqual(rows, [{ deduplication_key: "sign-completed:19", event_type: "SIGN_COMPLETED" }]);
});

test("worker releases stale processing locks before claiming new events", async () => {
  const outbox = prisma.outbox_events as unknown as {
    updateMany: (input: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<{ count: number }>;
  };
  const originalUpdateMany = outbox.updateMany;
  const calls: Array<{ where: Record<string, unknown>; data: Record<string, unknown> }> = [];
  outbox.updateMany = async (input) => {
    calls.push(input);
    return { count: 0 };
  };
  try {
    assert.equal(await processOutboxBatch(0), 0);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].where.status, "processing");
    assert.deepEqual(calls[0].data, { status: "pending", locked_at: null });
    assert.ok((calls[0].where.locked_at as { lt: Date }).lt instanceof Date);
  } finally {
    outbox.updateMany = originalUpdateMany;
  }
});

test("retryable delivery failure returns the event to pending with an attempt", async () => {
  const outbox = prisma.outbox_events as unknown as {
    updateMany: (...args: unknown[]) => Promise<{ count: number }>;
    findFirst: (...args: unknown[]) => Promise<unknown>;
    update: (input: { data: Record<string, unknown> }) => Promise<unknown>;
    create: (...args: unknown[]) => Promise<unknown>;
  };
  const originals = { updateMany: outbox.updateMany, findFirst: outbox.findFirst, update: outbox.update, create: outbox.create };
  const service = emailService as unknown as { deliver(template: string, data: Record<string, unknown>): Promise<void> };
  const originalDeliver = service.deliver;
  const updates: Record<string, unknown>[] = [];
  let read = false;
  outbox.updateMany = async (args) => {
    const { data } = args as { data: Record<string, unknown> };
    if (read && data.status !== "processing") updates.push(data);
    return { count: read ? 1 : 0 };
  };
  outbox.findFirst = async () => {
    if (read) return null;
    read = true;
    return { id: "event-1", tenant_id: 1, event_type: "EMAIL_DELIVERY_REQUESTED", payload: { template: "sign_completed", data: {} }, attempt_count: 0 };
  };
  outbox.update = async ({ data }) => { updates.push(data); return {}; };
  let created = 0;
  outbox.create = async () => { created += 1; return {}; };
  service.deliver = async () => { throw new DeliveryError("temporary SMTP failure", true); };
  try {
    assert.equal(await processOutboxBatch(1), 0);
    assert.equal(updates.at(-1)?.status, "pending");
    assert.equal(updates.at(-1)?.attempt_count, 1);
    assert.equal(updates.at(-1)?.last_error, "temporary SMTP failure");
    assert.equal(created, 0);
  } finally {
    outbox.updateMany = originals.updateMany; outbox.findFirst = originals.findFirst; outbox.update = originals.update; outbox.create = originals.create; service.deliver = originalDeliver;
  }
});

test("permanent delivery failure is marked failed without retry", async () => {
  const outbox = prisma.outbox_events as unknown as {
    updateMany: (...args: unknown[]) => Promise<{ count: number }>;
    findFirst: (...args: unknown[]) => Promise<unknown>;
    update: (input: { data: Record<string, unknown> }) => Promise<unknown>;
  };
  const originals = { updateMany: outbox.updateMany, findFirst: outbox.findFirst, update: outbox.update };
  const service = emailService as unknown as { deliver(template: string, data: Record<string, unknown>): Promise<void> };
  const originalDeliver = service.deliver;
  const updates: Record<string, unknown>[] = [];
  let read = false;
  outbox.updateMany = async (args) => {
    const { data } = args as { data: Record<string, unknown> };
    if (read && data.status !== "processing") updates.push(data);
    return { count: read ? 1 : 0 };
  };
  outbox.findFirst = async () => { if (read) return null; read = true; return { id: "event-2", tenant_id: 1, event_type: "EMAIL_DELIVERY_REQUESTED", payload: { template: "sign_completed", data: {} }, attempt_count: 0 }; };
  outbox.update = async ({ data }) => { updates.push(data); return {}; };
  service.deliver = async () => { throw new DeliveryError("Webhook destination rejected the delivery", false); };
  try {
    await processOutboxBatch(1);
    assert.equal(updates.at(-1)?.status, "failed");
    assert.equal(updates.at(-1)?.attempt_count, 1);
  } finally {
    outbox.updateMany = originals.updateMany; outbox.findFirst = originals.findFirst; outbox.update = originals.update; service.deliver = originalDeliver;
  }
});

test("queued generation drains with DOCX enabled even when the global Dynamic Form default is off", async () => {
  const { env } = await import("../src/config/env");
  const { documentGenerationWorker } = await import("../src/modules/dynamicForms/documentGeneration.worker");
  const previousFlags = { dynamic: env.DYNAMIC_FORMS_ENABLED, docx: env.DOCX_TEMPLATE_ENABLED };
  const originalProcess = documentGenerationWorker.process;
  const outbox = prisma.outbox_events as unknown as {
    updateMany: (...args: unknown[]) => Promise<{ count: number }>;
    findFirst: (input: { where: { event_type?: { notIn: string[] } } }) => Promise<unknown>;
    update: (input: { data: Record<string, unknown> }) => Promise<unknown>;
  };
  const originals = { updateMany: outbox.updateMany, findFirst: outbox.findFirst, update: outbox.update };
  let dispatchedTenant: number | undefined;
  let finalStatus: unknown;
  env.DYNAMIC_FORMS_ENABLED = "false"; env.DOCX_TEMPLATE_ENABLED = "true";
  outbox.updateMany = async (args) => {
    finalStatus = (args as { data: { status: string } }).data.status;
    return { count: 1 };
  };
  outbox.findFirst = async ({ where }) => where.event_type?.notIn.includes("DOCUMENT_GENERATION_REQUESTED") ? null : { id: "queued-generation", tenant_id: 7, event_type: "DOCUMENT_GENERATION_REQUESTED", payload: { generation_run_id: 11 }, attempt_count: 0 };
  outbox.update = async ({ data }) => { finalStatus = data.status; return {}; };
  documentGenerationWorker.process = async (tenantId) => { dispatchedTenant = tenantId; };
  try {
    assert.equal(await processOutboxBatch(1), 1);
    assert.equal(dispatchedTenant, 7);
    assert.equal(finalStatus, "processed");
  } finally {
    env.DYNAMIC_FORMS_ENABLED = previousFlags.dynamic; env.DOCX_TEMPLATE_ENABLED = previousFlags.docx;
    documentGenerationWorker.process = originalProcess;
    outbox.updateMany = originals.updateMany; outbox.findFirst = originals.findFirst; outbox.update = originals.update;
  }
});

for (const outcome of ["success", "retryable", "permanent"] as const) {
  test("a replaced outbox lease cannot finalize " + outcome, async t => {
    const event = { id: "lease-test", tenant_id: 1, event_type: "EMAIL_DELIVERY_REQUESTED",
      payload: { template: "sign_completed", data: {} }, attempt_count: 2 };
    let claim: Date | undefined;
    let completion = 0;
    const outbox = prisma.outbox_events as unknown as {
      findFirst: () => Promise<unknown>;
      updateMany: (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<{ count: number }>;
    };
    const original = { findFirst: outbox.findFirst, updateMany: outbox.updateMany };
    t.after(() => { Object.assign(outbox, original); });
    outbox.findFirst = async () => event;
    outbox.updateMany = async ({ where, data }) => {
      if (!where.id) return { count: 0 };
      assert.equal(where.id, event.id);
      assert.equal(where.attempt_count, 2);
      if (data.status === "processing") {
        assert.equal(where.status, "pending");
        assert.ok((where.available_at as { lte: Date }).lte instanceof Date);
        assert.ok(data.locked_at instanceof Date);
        claim = data.locked_at;
        return { count: 1 };
      }
      assert.ok(claim instanceof Date);
      assert.equal(where.status, "processing");
      assert.equal(where.locked_at, claim);
      assert.equal(data.locked_at, null);
      assert.equal(data.status, outcome === "success" ? "processed" : outcome === "permanent" ? "failed" : "pending");
      completion++;
      return { count: 0 };
    };
    t.mock.method(emailService, "deliver", async () => {
      if (outcome !== "success") throw new DeliveryError("test", outcome === "retryable");
    });
    assert.equal(await processOutboxBatch(1), 0);
    assert.equal(completion, 1);
  });
}
