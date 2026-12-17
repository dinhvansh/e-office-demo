import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { ApiError } from "../src/core/errors/api-error";
import { prisma } from "../src/config/prisma";
import { internalSigningCommandService } from "../src/modules/signRequests/internalSigningCommand.service";
import { DEFAULT_SIGNATURE_APPEARANCE } from "../src/modules/signRequests/signatureAppearance";

const originalTransaction = prisma.$transaction;

afterEach(() => {
  (prisma as unknown as { $transaction: typeof prisma.$transaction }).$transaction = originalTransaction;
});

test("electronic signing command rejects a USB Token workflow snapshot", async () => {
  (prisma as unknown as { $transaction: (callback: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction = async (callback) => callback({});
  await assert.rejects(
    internalSigningCommandService.persistSignature({
      signRequestId: 1, tenantId: 1, userId: 1,
      signer: { id: 1, signing_order: 1, signing_method: "usb_token" },
      signRequest: { document_id: 1, workflow_type: "sequential" },
      completionConfig: null, signatureData: "data", finalSignatureData: "data",
      signatureType: "drawn", ipAddress: "127.0.0.1", userAgent: "test",
      appearance: DEFAULT_SIGNATURE_APPEARANCE,
    }),
    (error: unknown) => error instanceof ApiError && error.code === "SIGNING_METHOD_MISMATCH",
  );
});

test("a later internal signer advances the active task without restarting the signing phase", async t => {
  const { workflowRuntimeService } = await import("../src/modules/workflows/workflowRuntime.service");
  const lock = t.mock.method(workflowRuntimeService, "requireActiveTaskWithLock", async () => {});
  const complete = t.mock.method(workflowRuntimeService, "completeTaskInTransaction", async () => {});
  const events: string[] = [];
  let pending = true;
  const tx = {
    signers: {
      updateMany: async ({ where }: { where: Record<string, unknown> }) => {
        assert.equal(where.workflow_task_id, 81);
        assert.deepEqual(where.sign_request, { tenant_id: 7, document_id: 41 });
        assert.deepEqual(where.workflow_task, {
          tenant_id: 7, sign_request_id: 51, status: "ACTIVE",
          participant: { user_id: 2, user: { tenant_id: 7, status: "active" } },
        });
        assert.equal(lock.mock.callCount(), pending ? 1 : 2);
        if (!pending) return { count: 0 };
        pending = false;
        return { count: 1 };
      },
      findMany: async () => [{ status: "signed" }, { status: "signed" }],
    },
    sign_request_fields: { updateMany: async () => ({ count: 1 }) },
    sign_requests: {
      findFirst: async ({ where }: { where: unknown }) => {
        assert.deepEqual(where, {
          id: 51, tenant_id: 7, document_id: 41, status: "in_progress",
          document: { tenant_id: 7, status: "in_progress" },
        });
        return { id: 51 };
      },
    },
    audit_logs: { create: async () => events.push("audit") },
    outbox_events: { create: async ({ data }: { data: { event_type: string } }) => events.push(data.event_type) },
  };
  (prisma as unknown as { $transaction: (fn: (db: unknown) => Promise<void>) => Promise<void> }).$transaction = fn => fn(tx);
  const submit = () => internalSigningCommandService.persistSignature({
    signRequestId: 51, tenantId: 7, userId: 2,
    signer: { id: 52, signing_order: 2, signing_method: "electronic", workflow_task_id: 81 },
    signRequest: { document_id: 41, workflow_type: "sequential" },
    completionConfig: null, signatureData: "fixture", finalSignatureData: "fixture",
    signatureType: "typed", ipAddress: "127.0.0.1", userAgent: "test",
    appearance: DEFAULT_SIGNATURE_APPEARANCE,
  });
  await submit();
  await assert.rejects(submit(), (error: unknown) => error instanceof ApiError && error.code === "CONCURRENT_MODIFICATION");
  assert.equal(complete.mock.callCount(), 1);
  assert.deepEqual(events, ["audit", "SIGNATURE_SUBMITTED"]);
});
