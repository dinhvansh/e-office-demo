import assert from "node:assert/strict";
import test from "node:test";
import { workflowStateService } from "../src/modules/workflows/workflowState.service";

test("document state transition scopes both read and write to the tenant", async () => {
  const calls: Array<Record<string, unknown>> = [];
  const db = {
    documents: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) => { calls.push(where); return { status: "draft" }; },
      updateMany: async ({ where }: { where: Record<string, unknown> }) => { calls.push(where); return { count: 1 }; },
    },
  };

  await workflowStateService.transitionDocument(db as never, { tenantId: 7, documentId: 41, status: "pending_approval" });
  assert.deepEqual(calls, [{ id: 41, tenant_id: 7 }, { id: 41, tenant_id: 7 }]);
});

test("signing-pair transition rejects a cross-tenant or mismatched document binding before mutation", async () => {
  let documentTouched = false;
  let requestUpdated = false;
  const db = {
    sign_requests: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        assert.deepEqual(where, { id: 51, tenant_id: 7, document_id: 41 });
        return null;
      },
      updateMany: async () => { requestUpdated = true; return { count: 1 }; },
    },
    documents: {
      findFirst: async () => { documentTouched = true; return { status: "draft" }; },
      updateMany: async () => { documentTouched = true; return { count: 1 }; },
    },
  };

  await assert.rejects(
    workflowStateService.transitionSigningPair(db as never, {
      tenantId: 7,
      documentId: 41,
      signRequestId: 51,
      documentStatus: "in_progress",
      signRequestStatus: "in_progress",
    }),
    (error: unknown) => (error as { code?: string }).code === "SIGN_REQUEST_NOT_FOUND",
  );
  assert.equal(documentTouched, false);
  assert.equal(requestUpdated, false);
});

test("USB signing-pair transition rejects a foreign sign request before artifact state mutation", async () => {
  let documentTouched = false;
  const db = {
    sign_requests: { findFirst: async () => null, updateMany: async () => ({ count: 0 }) },
    documents: {
      findFirst: async () => { documentTouched = true; return { status: "in_progress" }; },
      updateMany: async () => { documentTouched = true; return { count: 1 }; },
    },
  };

  await assert.rejects(
    workflowStateService.transitionUsbTokenSigningPair(db as never, {
      tenantId: 7,
      documentId: 41,
      signRequestId: 51,
      documentStatus: "completed",
      signRequestStatus: "completed",
      signedFilePath: "storage/7/final.pdf",
      hash: "sha256",
      artifactMetadata: { origin: "usb_token_pades" },
    }),
    (error: unknown) => (error as { code?: string }).code === "SIGN_REQUEST_NOT_FOUND",
  );
  assert.equal(documentTouched, false);
});
