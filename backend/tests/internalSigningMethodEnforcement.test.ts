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
