import assert from "node:assert/strict";
import crypto from "node:crypto";
import test, { afterEach } from "node:test";
import { Readable } from "node:stream";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Request, Response } from "express";
import { ApiError } from "../src/core/errors/api-error";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";
import { storageService } from "../src/core/storage/storage.service";
import { PublicSignController } from "../src/modules/public/publicSign.controller";
import { PublicSigningCommandService } from "../src/modules/public/publicSigningCommand.service";
import { createSigningSession, SIGNING_SESSION_COOKIE } from "../src/modules/public/signingSession.service";
import { signersService } from "../src/modules/signers/signers.service";

const originalFindUnique = prisma.signers.findUnique;
const originalStorageGet = storageService.get;
const originalSendOtp = signersService.sendOtp;
const originalUpdateMany = prisma.signers.updateMany;
const originalTaskFindFirst = prisma.workflow_tasks.findFirst;
const originalTaskFindMany = prisma.workflow_tasks.findMany;

const replaceFindUnique = (value: unknown) => {
  (prisma.signers as unknown as { findUnique: unknown }).findUnique = value;
};

const replaceStorageGet = (value: unknown) => {
  (storageService as unknown as { get: unknown }).get = value;
};

afterEach(() => {
  replaceFindUnique(originalFindUnique);
  replaceStorageGet(originalStorageGet);
  (signersService as unknown as { sendOtp: unknown }).sendOtp = originalSendOtp;
  (prisma.signers as unknown as { updateMany: unknown }).updateMany = originalUpdateMany;
  (prisma.workflow_tasks as unknown as { findFirst: unknown }).findFirst = originalTaskFindFirst;
  (prisma.workflow_tasks as unknown as { findMany: unknown }).findMany = originalTaskFindMany;
});

const signer = {
  id: 10,
  signing_token: "invitation-token",
  sign_request_id: 20,
  otp: "otp-hash",
  otp_verified_at: null,
  otp_attempt_count: 0,
  status: "pending",
  sign_request: {
    id: 20,
    workflow_type: "parallel",
    tenant_id: 1,
    status: "in_progress",
    deadline: new Date(Date.now() + 60_000),
    archived_at: null,
    document_id: 30,
    document: { id: 30, file_path: "documents/original.pdf", original_file_name: "original.pdf", status: "in_progress", archived_at: null },
  },
};

function response() {
  const headers = new Map<string, string>();
  let body: unknown;
  return {
    headers,
    get body() { return body; },
    setHeader(name: string, value: string) { headers.set(name, value); },
    send(value: unknown) { body = value; },
    json(value: unknown) { body = value; },
  };
}

const controllerRequest = (cookie?: string) => ({
  params: { token: "invitation-token" },
  headers: cookie ? { cookie } : {},
}) as unknown as Request;

test("an invitation token cannot fetch the original PDF before OTP verification", async () => {
  let storageReads = 0;
  replaceFindUnique(async () => signer);
  replaceStorageGet(async () => { storageReads += 1; return Readable.from(Buffer.from("pdf")); });

  await assert.rejects(new PublicSignController().getDocument(controllerRequest(), response() as unknown as Response), (error: unknown) =>
    error instanceof ApiError && error.code === "SIGNING_SESSION_INVALID",
  );
  assert.equal(storageReads, 0);
});

test("a verified signing session can fetch the original PDF", async () => {
  replaceFindUnique(async () => signer);
  replaceStorageGet(async () => Readable.from(Buffer.from("pdf")));
  const res = response();
  const session = createSigningSession(signer.id, signer.sign_request_id, signer.otp);

  await new PublicSignController().getDocument(controllerRequest(`${SIGNING_SESSION_COOKIE}=${encodeURIComponent(session)}`), res as unknown as Response);
  assert.deepEqual(res.body, Buffer.from("pdf"));
  assert.equal(res.headers.get("Content-Type"), "application/pdf");
});

test("a verified signing session receives source bytes without delivery mutation", async () => {
  replaceFindUnique(async () => ({
    ...signer,
    sign_request: {
      ...signer.sign_request,
      document: { ...signer.sign_request.document, tenant_id: 1, status: "in_progress" },
    },
  }));
  replaceStorageGet(async () => Readable.from(Buffer.from("canonical-pdf")));
  const res = response();
  const session = createSigningSession(signer.id, signer.sign_request_id, signer.otp);

  await new PublicSignController().getDocument(controllerRequest(`${SIGNING_SESSION_COOKIE}=${encodeURIComponent(session)}`), res as unknown as Response);

  assert.deepEqual(res.body, Buffer.from("canonical-pdf"));
});

test("public signed download streams the stored Final PDF bytes unchanged", async () => {
  const canonicalBytes = Buffer.from("canonical-pdf");
  replaceFindUnique(async () => ({
    ...signer,
    sign_request: {
      ...signer.sign_request,
      document: {
        ...signer.sign_request.document,
        tenant_id: 1,
        status: "completed",
        document_number: "DOC-30",
        signed_file_path: "storage/1/signed_30.pdf",
        hash: crypto.createHash("sha256").update(canonicalBytes).digest("hex"),
      },
    },
  }));
  replaceStorageGet(async () => Readable.from(canonicalBytes));
  const res = response();

  await new PublicSignController().downloadSignedPdf(controllerRequest(), res as unknown as Response);

  assert.deepEqual(res.body, canonicalBytes);
  assert.equal(res.headers.get("Content-Length"), Buffer.byteLength("canonical-pdf"));
  assert.equal(crypto.createHash("sha256").update(res.body as Buffer).digest("hex"),
    crypto.createHash("sha256").update(canonicalBytes).digest("hex"));
});

test("public signed download remains blocked while Runtime V2 has an active next task", async () => {
  let storageReads = 0;
  replaceFindUnique(async () => ({
    ...signer,
    workflow_task_id: 99,
    sign_request: {
      ...signer.sign_request,
      document: {
        ...signer.sign_request.document,
        status: "pending_approval",
        signed_file_path: "storage/1/stale.pdf",
      },
    },
  }));
  (prisma.workflow_tasks as unknown as { findFirst: unknown }).findFirst = async () => ({
    workflow_instance_id: 3,
    workflow_instance: { runtime_status: "ACTIVE" },
  });
  (prisma.workflow_tasks as unknown as { findMany: unknown }).findMany = async () => [{
    workflow_instance_step: { step_order: 3, name: "Final approval", step_type: "APPROVAL" },
    participant: { role_label: null, external_name: null, user: { full_name: "Manager", email: "manager@example.test" } },
  }];
  replaceStorageGet(async () => { storageReads += 1; return Readable.from(Buffer.from("stale")); });

  await assert.rejects(
    new PublicSignController().downloadSignedPdf(controllerRequest(), response() as unknown as Response),
    (error: unknown) => error instanceof ApiError && error.code === "WORKFLOW_NOT_COMPLETED",
  );
  assert.equal(storageReads, 0);
});

test("an expired signing session cannot fetch the original PDF", async () => {
  let storageReads = 0;
  replaceFindUnique(async () => signer);
  replaceStorageGet(async () => { storageReads += 1; return Readable.from(Buffer.from("pdf")); });
  const expired = jwt.sign(
    { signerId: signer.id, signRequestId: signer.sign_request_id, otpFingerprint: signer.otp, purpose: "external_signing" },
    env.JWT_SECRET,
    { expiresIn: -1 },
  );

  await assert.rejects(new PublicSignController().getDocument(controllerRequest(`${SIGNING_SESSION_COOKIE}=${encodeURIComponent(expired)}`), response() as unknown as Response), (error: unknown) =>
    error instanceof ApiError && error.code === "SIGNING_SESSION_EXPIRED",
  );
  assert.equal(storageReads, 0);
});

test("a post-sign session cannot submit another signature", async () => {
  replaceFindUnique(async () => ({ ...signer, status: "signed" }));
  const session = createSigningSession(signer.id, signer.sign_request_id, signer.otp);

  await assert.rejects(new PublicSigningCommandService().submit({
    invitationToken: signer.signing_token,
    signingSession: session,
    otp: "123456",
    fieldValues: [],
  }), (error: unknown) => error instanceof ApiError && error.statusCode === 400);
});

test("a completed signer sees the completion page after refresh without another OTP", async () => {
  replaceFindUnique(async () => ({
    ...signer,
    status: "signed",
    signed_at: new Date("2026-07-20T10:38:48.250Z"),
  }));
  const res = response();

  await new PublicSignController().getSigningPage(controllerRequest(), res as unknown as Response);

  assert.deepEqual(res.body, {
    success: true,
    data: {
      already_signed: true,
      signed_at: new Date("2026-07-20T10:38:48.250Z"),
      message: "You have already signed this document",
      signer: {
        id: signer.id,
        name: undefined,
        email: undefined,
        role: undefined,
        status: "signed",
      },
      sign_request: {
        id: signer.sign_request.id,
        title: undefined,
        message: undefined,
        deadline: signer.sign_request.deadline,
        created_at: undefined,
      },
      document: {
        id: signer.sign_request.document.id,
        title: undefined,
        original_file_name: signer.sign_request.document.original_file_name,
        document_number: undefined,
        created_at: undefined,
      },
      completion: {
        workflow_complete: false,
        artifact_ready: false,
        artifact_status: "waiting_workflow",
        next_step: null,
      },
    },
  });
});

test("OTP verification reports the stable OTP_INVALID code", async () => {
  replaceFindUnique(async () => ({
    ...signer,
    otp: await bcrypt.hash("123456", 4),
    otp_expire: new Date(Date.now() + 60_000),
  }));
  (prisma.signers as unknown as { updateMany: unknown }).updateMany = async () => ({ count: 1 });

  await assert.rejects(new PublicSignController().verifyOtp({
    params: { token: signer.signing_token },
    body: { otp: "000000" },
  } as unknown as Request, response() as unknown as Response), (error: unknown) => error instanceof ApiError && error.code === "OTP_INVALID");
});

test("OTP verification creates a short-lived signing session for a valid OTP", async () => {
  replaceFindUnique(async () => ({
    ...signer,
    otp: await bcrypt.hash("123456", 4),
    otp_expire: new Date(Date.now() + 60_000),
  }));
  (prisma.signers as unknown as { updateMany: unknown }).updateMany = async () => ({ count: 1 });
  const res = response();

  await new PublicSignController().verifyOtp({
    params: { token: signer.signing_token },
    body: { otp: "123456" },
  } as unknown as Request, res as unknown as Response);

  assert.deepEqual(res.body, { success: true, data: { verified: true, message: "OTP verified successfully" } });
  assert.match(res.headers.get("Set-Cookie") || "", new RegExp(`${SIGNING_SESSION_COOKIE}=`));
});

test("expired OTP verification returns the stable OTP_EXPIRED code", async () => {
  replaceFindUnique(async () => ({
    ...signer,
    otp: await bcrypt.hash("123456", 4),
    otp_expire: new Date(Date.now() - 60_000),
  }));

  await assert.rejects(new PublicSignController().verifyOtp({
    params: { token: signer.signing_token },
    body: { otp: "123456" },
  } as unknown as Request, response() as unknown as Response), (error: unknown) => error instanceof ApiError && error.code === "OTP_EXPIRED");
});

test("OTP resend resolves the recipient from the signing token without exposing delivery details", async () => {
  replaceFindUnique(async () => ({ ...signer, email: "signer@example.test" }));
  (signersService as unknown as { sendOtp: unknown }).sendOtp = async () => ({
    otp: "123456",
    expiresAt: new Date("2026-07-14T10:00:00.000Z"),
    cooldownSeconds: 30,
  });
  const res = response();

  await new PublicSignController().sendOtp({
    params: { token: signer.signing_token },
    body: {},
  } as unknown as Request, res as unknown as Response);

  assert.deepEqual(res.body, { success: true, data: { otp_sent: true, otp_expires_at: "2026-07-14T10:00:00.000Z", resend_cooldown_seconds: 30 } });
});

for (const [name, override, expectedCode] of [
  ["cancelled request", { sign_request: { ...signer.sign_request, status: "cancelled" } }, "SIGNING_REQUEST_EXPIRED"],
  ["archived request", { sign_request: { ...signer.sign_request, archived_at: new Date() } }, "SIGNING_REQUEST_ARCHIVED"],
  ["expired deadline", { sign_request: { ...signer.sign_request, deadline: new Date(Date.now() - 1_000) } }, "SIGNING_REQUEST_EXPIRED"],
  ["completed signer", { status: "completed" }, "SIGNING_REQUEST_EXPIRED"],
] as const) {
  test(`OTP cannot be sent for a ${name}`, async () => {
    replaceFindUnique(async () => ({ ...signer, ...override }));
    await assert.rejects(new PublicSignController().sendOtp({
      params: { token: signer.signing_token },
      body: {},
    } as unknown as Request, response() as unknown as Response), (error: unknown) => error instanceof ApiError && error.code === expectedCode);
  });
}

test("OTP verification is blocked after the persisted attempt ceiling", async () => {
  replaceFindUnique(async () => ({
    ...signer,
    otp: await bcrypt.hash("123456", 4),
    otp_expire: new Date(Date.now() + 60_000),
    otp_attempt_count: 5,
  }));

  await assert.rejects(new PublicSignController().verifyOtp({
    params: { token: signer.signing_token },
    body: { otp: "123456" },
  } as unknown as Request, response() as unknown as Response), (error: unknown) => error instanceof ApiError && error.code === "OTP_ATTEMPTS_EXCEEDED");
});

test("a verified OTP cannot be replayed to mint another signing session", async () => {
  replaceFindUnique(async () => ({
    ...signer,
    otp: await bcrypt.hash("123456", 4),
    otp_expire: new Date(Date.now() + 60_000),
    otp_verified_at: new Date(),
  }));

  await assert.rejects(new PublicSignController().verifyOtp({
    params: { token: signer.signing_token },
    body: { otp: "123456" },
  } as unknown as Request, response() as unknown as Response), (error: unknown) => error instanceof ApiError && error.code === "OTP_ALREADY_USED");
});
