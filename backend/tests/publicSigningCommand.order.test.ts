import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { ApiError } from "../src/core/errors/api-error";
import { prisma } from "../src/config/prisma";
import { PublicSigningCommandService } from "../src/modules/public/publicSigningCommand.service";
import { createSigningSession } from "../src/modules/public/signingSession.service";

const originalFindUnique = prisma.signers.findUnique;
const originalFindMany = prisma.signers.findMany;

function replace(target: object, key: string, value: unknown) {
  (target as Record<string, unknown>)[key] = value;
}

afterEach(() => {
  replace(prisma.signers, "findUnique", originalFindUnique);
  replace(prisma.signers, "findMany", originalFindMany);
});

test("an order-two public signer receives SIGNING_ORDER_VIOLATION before order one completes", async () => {
  const signer = {
    id: 20,
    sign_request_id: 10,
    signing_token: "order-two-token",
    signing_order: 2,
    otp: "otp-fingerprint",
    otp_expire: new Date(Date.now() + 60_000),
    status: "pending",
    sign_request: { workflow_type: "sequential", document_id: 30, tenant_id: 1 },
  };
  replace(prisma.signers, "findUnique", async () => signer);
  replace(prisma.signers, "findMany", async () => [
    { id: 11, signing_order: 1, status: "pending", name: "First signer", email: "first@example.test" },
    signer,
  ]);

  const session = createSigningSession(signer.id, signer.sign_request_id, signer.otp);
  await assert.rejects(new PublicSigningCommandService().submit({
    invitationToken: signer.signing_token,
    signingSession: session,
    otp: "123456",
    fieldValues: [],
  }), (error: unknown) => error instanceof ApiError && error.code === "SIGNING_ORDER_VIOLATION");
});

test("external submit checks persisted requirements on empty input and rolls back stale invitations", async t => {
  const bcrypt = await import("bcryptjs");
  const signer = {
    id: 20, sign_request_id: 10, signing_token: "synthetic-invitation", workflow_task_id: null,
    otp: await bcrypt.hash("123456", 4), otp_expire: new Date(Date.now() + 60_000), status: "pending",
    sign_request: { workflow_type: "parallel", document_id: 30, tenant_id: 1 },
  };
  const originalTransaction = prisma.$transaction;
  t.after(() => replace(prisma, "$transaction", originalTransaction));
  replace(prisma.signers, "findUnique", async () => signer);
  let filled = false;
  let attempted = false;
  const tx = {
    signers: {
      findUnique: async () => signer, findMany: async () => [signer],
      updateMany: async ({ where }: { where: Record<string, unknown> }) => {
        attempted = true;
        assert.equal(where.signing_token, signer.signing_token);
        assert.equal(where.otp, signer.otp);
        assert.deepEqual(where.sign_request, { tenant_id: 1 });
        assert.ok(where.otp_expire);
        return { count: 0 };
      },
    },
    sign_request_fields: { findMany: async () => [{ id: 4, type: "text", label: "Required" }] },
    sign_request_field_values: { findMany: async () => filled ? [{ field_id: 4, value: "ok" }] : [] },
  };
  let rolledBack = false;
  replace(prisma, "$transaction", async (run: (db: typeof tx) => Promise<unknown>) => {
    try { return await run(tx); } catch (error) { rolledBack = true; throw error; }
  });
  const submit = () => new PublicSigningCommandService().submit({
    invitationToken: signer.signing_token, signingSession: createSigningSession(signer.id, signer.sign_request_id, signer.otp),
    otp: "123456", fieldValues: [],
  });
  await assert.rejects(submit(), { code: "REQUIRED_FIELDS_MISSING" });
  assert.equal(attempted, false);
  filled = true;
  rolledBack = false;
  await assert.rejects(submit(), { code: "CONCURRENT_MODIFICATION" });
  assert.equal(attempted, true);
  assert.equal(rolledBack, true);
});
