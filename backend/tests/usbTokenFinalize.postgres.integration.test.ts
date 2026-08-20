import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { WorkflowBlockStatus, WorkflowCompletionMode, WorkflowInstanceStatus, WorkflowInstanceStepStatus, WorkflowStepType, WorkflowTaskStatus } from "@prisma/client";
import { prisma } from "../src/config/prisma";
import { ApiError } from "../src/core/errors/api-error";
import { storageService } from "../src/core/storage/storage.service";
import { padesValidationService, type PadesValidationReport } from "../src/modules/signRequests/padesValidation.service";
import { usbTokenSigningFinalizeService } from "../src/modules/signRequests/usbTokenSigningFinalize.service";
import { usbTokenSigningSessionService } from "../src/modules/signRequests/usbTokenSigningSession.service";
import { DEFAULT_SIGNATURE_APPEARANCE } from "../src/modules/signRequests/signatureAppearance";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";
const hash = (bytes: Buffer) => crypto.createHash("sha256").update(bytes).digest("hex");

function report(
  level: "PAdES_BASELINE_B" | "PAdES_BASELINE_LT",
  result: Buffer,
  counts: { signatureCount: number; sourceSignatureCount: number } = { signatureCount: 1, sourceSignatureCount: 0 },
): PadesValidationReport {
  const lt = level === "PAdES_BASELINE_LT";
  return {
    schemaVersion: "1", ok: true, signatureCount: counts.signatureCount, sourceSignatureCount: counts.sourceSignatureCount,
    fingerprint: "A".repeat(40), fingerprintSha256: "B".repeat(64), subject: "CN=PR2 Test Signer",
    issuer: "CN=PR2 Test Root", serial: "01", signingTime: "2026-07-28T00:00:00.000Z",
    page: 1, x: 10, y: 10, width: 100, height: 40, resultSha256: hash(result),
    requestedPadesLevel: lt ? "PAdES_BASELINE_LT" : "PAdES_BASELINE_B", actualPadesLevel: level,
    cryptographicValidity: true, trustChainValidity: lt ? "VALID" : "NOT_CHECKED",
    revocationStatus: lt ? "GOOD" : "NOT_CHECKED", revocationSource: lt ? "CRL" : "NONE",
    timestampStatus: lt ? "VALID" : "NOT_PRESENT", warnings: [], warningsTruncated: false,
    errors: [], errorsTruncated: false, diagnostics: [], diagnosticsTruncated: false,
    signatures: Array.from({ length: counts.signatureCount }, (_, index) => ({
      id: `sig-${index + 1}`, actualPadesLevel: level, cryptographicValidity: true, adesIndication: "PASSED",
      adesSubIndication: "", trustChainValidity: lt ? "VALID" : "NOT_CHECKED",
      revocationStatus: lt ? "GOOD" : "NOT_CHECKED", revocationSource: lt ? "CRL" : "NONE",
      timestampStatus: lt ? "VALID" : "NOT_PRESENT",
    })),
    validationStatus: "cryptographically_valid",
  };
}

async function fixture(label: string) {
  const prefix = `usb-lt-it-${label}-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const tenant = await prisma.tenants.create({ data: { name: prefix, domain: `${prefix}.test`, status: "active" } });
  const user = await prisma.users.create({ data: { tenant_id: tenant.id, email: `${prefix}@example.test`, password_hash: "test-only", full_name: "PR2 Signer", status: "active" } });
  const document = await prisma.documents.create({ data: { tenant_id: tenant.id, owner_id: user.id, file_path: `${prefix}/source.pdf`, original_file_name: "source.pdf", title: prefix, status: "in_progress" } });
  const request = await prisma.sign_requests.create({ data: { tenant_id: tenant.id, document_id: document.id, title: prefix, workflow_type: "sequential", status: "in_progress" } });
  await prisma.documents.update({ where: { id: document.id }, data: { sign_request_id: request.id } });
  const currentSigner = await prisma.signers.create({ data: { sign_request_id: request.id, user_id: user.id, email: user.email, name: user.full_name, signing_order: 2, is_internal: true, status: "pending", signing_method: "usb_token" } });
  const priorSigner = await prisma.signers.create({ data: { sign_request_id: request.id, user_id: user.id, email: user.email, name: "Prior", signing_order: 1, is_internal: true, status: "signed", signing_method: "usb_token" } });
  const field = await prisma.sign_request_fields.create({ data: { sign_request_id: request.id, document_id: document.id, assigned_signer_id: currentSigner.id, type: "signature", page: 1, x: 10, y: 10, width: 100, height: 40 } });
  const source = Buffer.from("%PDF-1.7\nPR2 source\n");
  const raw = Buffer.from("%PDF-1.7\nPR2 source\nraw Agent signature\n");
  const sourceKey = `${prefix}/source.pdf`; const rawKey = `${prefix}/raw.pdf`;
  await storageService.put({ key: sourceKey, body: source, contentType: "application/pdf" });
  await storageService.put({ key: rawKey, body: raw, contentType: "application/pdf" });
  await prisma.documents.update({ where: { id: document.id }, data: { file_path: sourceKey } });
  const session = await prisma.usb_token_signing_sessions.create({ data: {
    tenant_id: tenant.id, document_id: document.id, sign_request_id: request.id, signer_id: currentSigner.id,
    field_id: field.id, initiated_by: user.id, status: "result_received", source_storage_key: sourceKey,
    source_sha256: hash(source), source_size_bytes: source.length,
    appearance_manifest: { field: { page_number: 1, pdf_x_pt: 10, pdf_y_pt: 10, pdf_width_pt: 100, pdf_height_pt: 40 } },
    appearance_manifest_sha256: "C".repeat(64), activation_token_hash: "D".repeat(64), expires_at: new Date(Date.now() + 60_000),
    result_storage_key: rawKey, result_sha256: hash(raw), result_size_bytes: raw.length,
    certificate_fingerprint: "A".repeat(40), certificate_serial: "01",
  } });
  return { prefix, tenant, user, document, request, currentSigner, priorSigner, session, source, raw, sourceKey, rawKey };
}

async function cleanup(f: Awaited<ReturnType<typeof fixture>>) {
  const sessions = await prisma.usb_token_signing_sessions.findMany({ where: { tenant_id: f.tenant.id }, select: { result_version_id: true } });
  await prisma.usb_token_signing_sessions.deleteMany({ where: { tenant_id: f.tenant.id } });
  await prisma.document_versions.deleteMany({ where: { document_id: f.document.id } });
  await prisma.audit_logs.deleteMany({ where: { document_id: f.document.id } });
  await prisma.outbox_events.deleteMany({ where: { tenant_id: f.tenant.id } });
  await prisma.sign_request_fields.deleteMany({ where: { sign_request_id: f.request.id } });
  await prisma.signers.deleteMany({ where: { sign_request_id: f.request.id } });
  await prisma.documents.update({ where: { id: f.document.id }, data: { sign_request_id: null } });
  await prisma.sign_requests.delete({ where: { id: f.request.id } });
  await prisma.documents.delete({ where: { id: f.document.id } });
  await prisma.users.delete({ where: { id: f.user.id } });
  await prisma.tenants.delete({ where: { id: f.tenant.id } });
  await storageService.delete(f.sourceKey).catch(() => undefined); await storageService.delete(f.rawKey).catch(() => undefined);
  void sessions;
}

test("USB Token finalization PostgreSQL concurrency and idempotency", { skip: !enabled }, async (suite) => {
  await prisma.$queryRaw`SELECT 1`;
  await suite.test("reload rotates the unused activation token without duplicating the session", async () => {
    const prefix = `usb-session-it-${process.pid}-${Date.now()}`;
    const tenant = await prisma.tenants.create({ data: { name: prefix, domain: `${prefix}.test`, status: "active" } });
    const user = await prisma.users.create({ data: { tenant_id: tenant.id, email: `${prefix}@example.test`, password_hash: "test-only", full_name: "Session Signer", status: "active" } });
    const pdf = await PDFDocument.create(); pdf.addPage([595, 842]);
    const source = Buffer.from(await pdf.save()); const sourceKey = `${prefix}/source.pdf`;
    await storageService.put({ key: sourceKey, body: source, contentType: "application/pdf" });
    const document = await prisma.documents.create({ data: { tenant_id: tenant.id, owner_id: user.id, file_path: sourceKey, original_file_name: "source.pdf", title: prefix, status: "in_progress" } });
    const request = await prisma.sign_requests.create({ data: { tenant_id: tenant.id, document_id: document.id, title: prefix, workflow_type: "sequential", status: "in_progress" } });
    await prisma.documents.update({ where: { id: document.id }, data: { sign_request_id: request.id } });
    const signer = await prisma.signers.create({ data: { sign_request_id: request.id, user_id: user.id, email: user.email, name: user.full_name, signing_order: 1, is_internal: true, status: "pending", signing_method: "usb_token" } });
    await prisma.sign_request_fields.create({ data: { sign_request_id: request.id, document_id: document.id, assigned_signer_id: signer.id, type: "signature", page: 1, x: 0.1, y: 0.1, width: 0.3, height: 0.1 } });
    try {
      const first = await usbTokenSigningSessionService.create({ signRequestId: request.id, tenantId: tenant.id, userId: user.id, appearance: DEFAULT_SIGNATURE_APPEARANCE });
      const resumed = await usbTokenSigningSessionService.create({ signRequestId: request.id, tenantId: tenant.id, userId: user.id, appearance: DEFAULT_SIGNATURE_APPEARANCE });
      assert.equal(resumed.session.id, first.session.id);
      assert.equal(resumed.reused, true);
      assert.ok(first.activationToken);
      assert.ok(resumed.activationToken);
      assert.notEqual(resumed.activationToken, first.activationToken);
      assert.equal(await prisma.usb_token_signing_sessions.count({ where: { signer_id: signer.id } }), 1);
    } finally {
      await prisma.usb_token_signing_sessions.deleteMany({ where: { signer_id: signer.id } });
      await prisma.sign_request_fields.deleteMany({ where: { sign_request_id: request.id } });
      await prisma.signers.deleteMany({ where: { sign_request_id: request.id } });
      await prisma.documents.update({ where: { id: document.id }, data: { sign_request_id: null } });
      await prisma.sign_requests.delete({ where: { id: request.id } });
      await prisma.documents.delete({ where: { id: document.id } });
      await prisma.users.delete({ where: { id: user.id } });
      await prisma.tenants.delete({ where: { id: tenant.id } });
      await storageService.delete(sourceKey).catch(() => undefined);
    }
  });
  const originalValidate = padesValidationService.validate.bind(padesValidationService);
  const originalAugment = padesValidationService.augmentToLt.bind(padesValidationService);
  const originalValidateFinal = padesValidationService.validateFinal.bind(padesValidationService);
  const originalMode = process.env.PADES_LT_ENRICHMENT_MODE;
  const originalTsaUrl = process.env.PADES_TSA_URL;
  const originalTruststore = process.env.PADES_TRUSTSTORE_PATH;
  const requiredLt = () => {
    process.env.PADES_LT_ENRICHMENT_MODE = "REQUIRED";
    process.env.PADES_TSA_URL = "https://tsa.example.test/rfc3161";
    process.env.PADES_TRUSTSTORE_PATH = "/run/secrets/pades/test-truststore.jks";
  };
  requiredLt();
  await suite.test("concurrent finalize commits one version and retry is idempotent", async () => {
    const f = await fixture("concurrent"); const finalBytes = Buffer.concat([f.raw, Buffer.from("LT revision")]);
    let release!: () => void; const hold = new Promise<void>((resolve) => { release = resolve; }); let entered!: () => void;
    const augmentEntered = new Promise<void>((resolve) => { entered = resolve; });
    padesValidationService.validate = async () => report("PAdES_BASELINE_B", f.raw);
    padesValidationService.augmentToLt = async () => { entered(); await hold; return finalBytes; };
    padesValidationService.validateFinal = async () => report("PAdES_BASELINE_LT", finalBytes);
    try {
      const first = usbTokenSigningFinalizeService.finalize({ signRequestId: f.request.id, tenantId: f.tenant.id, userId: f.user.id });
      await augmentEntered;
      await assert.rejects(() => usbTokenSigningFinalizeService.finalize({ signRequestId: f.request.id, tenantId: f.tenant.id, userId: f.user.id }), (error: unknown) => (error as { code?: string }).code === "CONCURRENT_FINALIZE");
      release(); const completed = await first; assert.equal(completed.idempotent, false);
      const retry = await usbTokenSigningFinalizeService.finalize({ signRequestId: f.request.id, tenantId: f.tenant.id, userId: f.user.id });
      assert.equal(retry.idempotent, true);
      assert.equal(await prisma.document_versions.count({ where: { document_id: f.document.id } }), 1);
      assert.equal(await prisma.outbox_events.count({ where: { deduplication_key: `usb-token-completed:${f.request.id}` } }), 0);
      assert.equal(await prisma.outbox_events.count({ where: { event_type: "SIGN_COMPLETED", tenant_id: f.tenant.id } }), 1);
      const version = await prisma.document_versions.findFirstOrThrow({ where: { document_id: f.document.id } });
      assert.notEqual(version.sha256, f.session.result_sha256); assert.equal(version.sha256, hash(finalBytes));
    } finally { release?.(); await cleanup(f); }
  });
  await suite.test("state change during enrichment returns stable conflict and leaves no effective version", async () => {
    const f = await fixture("state-change"); const finalBytes = Buffer.concat([f.raw, Buffer.from("LT revision")]);
    padesValidationService.validate = async () => report("PAdES_BASELINE_B", f.raw);
    padesValidationService.augmentToLt = async () => { await prisma.signers.update({ where: { id: f.priorSigner.id }, data: { status: "pending" } }); return finalBytes; };
    padesValidationService.validateFinal = async () => report("PAdES_BASELINE_LT", finalBytes);
    try {
      await assert.rejects(() => usbTokenSigningFinalizeService.finalize({ signRequestId: f.request.id, tenantId: f.tenant.id, userId: f.user.id }), (error: unknown) => (error as { code?: string }).code === "PADES_LT_CONCURRENT_STATE_CHANGED");
      assert.equal(await prisma.document_versions.count({ where: { document_id: f.document.id } }), 0);
      assert.equal((await prisma.documents.findUniqueOrThrow({ where: { id: f.document.id } })).signed_file_path, null);
      assert.equal((await prisma.usb_token_signing_sessions.findUniqueOrThrow({ where: { id: f.session.id } })).status, "validation_failed");
      assert.equal(await storageService.exists(f.rawKey), true);
    } finally { await cleanup(f); }
  });
  await suite.test("failed enrichment retries from the raw artifact without a duplicate version", async () => {
    const f = await fixture("retry-raw"); const finalBytes = Buffer.concat([f.raw, Buffer.from("LT revision")]);
    let attempts = 0;
    padesValidationService.validate = async () => report("PAdES_BASELINE_B", f.raw);
    padesValidationService.augmentToLt = async () => {
      attempts += 1;
      if (attempts === 1) throw ApiError.badRequest("fixture timeout", "PADES_TSA_READ_TIMEOUT");
      return finalBytes;
    };
    padesValidationService.validateFinal = async () => report("PAdES_BASELINE_LT", finalBytes);
    try {
      await assert.rejects(() => usbTokenSigningFinalizeService.finalize({ signRequestId: f.request.id, tenantId: f.tenant.id, userId: f.user.id }),
        (error: unknown) => (error as { code?: string }).code === "PADES_TSA_READ_TIMEOUT");
      assert.equal(await prisma.document_versions.count({ where: { document_id: f.document.id } }), 0);
      assert.equal(await storageService.exists(f.rawKey), true);
      const completed = await usbTokenSigningFinalizeService.finalize({ signRequestId: f.request.id, tenantId: f.tenant.id, userId: f.user.id });
      assert.equal(completed.idempotent, false);
      assert.equal(attempts, 2);
      assert.equal(await prisma.document_versions.count({ where: { document_id: f.document.id } }), 1);
      const session = await prisma.usb_token_signing_sessions.findUniqueOrThrow({ where: { id: f.session.id } });
      const metadata = JSON.parse(session.validation_summary || "{}");
      assert.equal(metadata.enrichmentAttemptCount, 2);
      assert.equal(session.status, "imported");
    } finally { await cleanup(f); }
  });
  await suite.test("optional enrichment failure imports the valid raw B-B result without a second token operation", async () => {
    const f = await fixture("optional-fallback");
    process.env.PADES_LT_ENRICHMENT_MODE = "OPTIONAL";
    process.env.PADES_TSA_URL = "https://tsa.example.test/rfc3161";
    process.env.PADES_TRUSTSTORE_PATH = "/run/secrets/pades/test-truststore.jks";
    let augmentCalls = 0;
    padesValidationService.validate = async () => report("PAdES_BASELINE_B", f.raw);
    padesValidationService.augmentToLt = async () => { augmentCalls += 1; throw ApiError.badRequest("fixture timeout", "PADES_TSA_READ_TIMEOUT"); };
    try {
      const completed = await usbTokenSigningFinalizeService.finalize({ signRequestId: f.request.id, tenantId: f.tenant.id, userId: f.user.id });
      assert.equal(completed.idempotent, false); assert.equal(augmentCalls, 1);
      const version = await prisma.document_versions.findFirstOrThrow({ where: { document_id: f.document.id } });
      assert.equal(version.sha256, f.session.result_sha256);
      const session = await prisma.usb_token_signing_sessions.findUniqueOrThrow({ where: { id: f.session.id } });
      const metadata = JSON.parse(session.validation_summary || "{}");
      assert.equal(session.status, "imported"); assert.equal(metadata.ltEnrichmentStatus, "FALLBACK_TO_RAW");
      assert.equal(metadata.lastEnrichmentErrorCode, "PADES_TSA_READ_TIMEOUT");
    } finally { await cleanup(f); requiredLt(); }
  });
  await suite.test("optional mode without LT configuration imports raw B-B and does not call enrichment", async () => {
    const f = await fixture("optional-not-configured");
    process.env.PADES_LT_ENRICHMENT_MODE = "OPTIONAL"; delete process.env.PADES_TSA_URL; delete process.env.PADES_TRUSTSTORE_PATH;
    padesValidationService.validate = async () => report("PAdES_BASELINE_B", f.raw);
    padesValidationService.augmentToLt = async () => { throw new Error("must not call optional enrichment without configuration"); };
    try {
      await usbTokenSigningFinalizeService.finalize({ signRequestId: f.request.id, tenantId: f.tenant.id, userId: f.user.id });
      const version = await prisma.document_versions.findFirstOrThrow({ where: { document_id: f.document.id } });
      assert.equal(version.sha256, f.session.result_sha256);
      const session = await prisma.usb_token_signing_sessions.findUniqueOrThrow({ where: { id: f.session.id } });
      assert.equal(JSON.parse(session.validation_summary || "{}").ltEnrichmentStatus, "NOT_CONFIGURED");
    } finally { await cleanup(f); requiredLt(); }
  });
  await suite.test("source revision number mismatch fails closed before importing a version", async () => {
    const f = await fixture("stale-source-version");
    await prisma.usb_token_signing_sessions.update({ where: { id: f.session.id }, data: { source_version_no: 7 } });
    try {
      await assert.rejects(
        () => usbTokenSigningFinalizeService.finalize({ signRequestId: f.request.id, tenantId: f.tenant.id, userId: f.user.id }),
        (error: unknown) => (error as { code?: string }).code === "SOURCE_REVISION_CHANGED",
      );
      assert.equal(await prisma.document_versions.count({ where: { document_id: f.document.id } }), 0);
      assert.equal((await prisma.usb_token_signing_sessions.findUniqueOrThrow({ where: { id: f.session.id } })).status, "validation_failed");
    } finally { await cleanup(f); }
  });
  await suite.test("two parallel USB tasks append immutable PDF revisions through one signing lane", async () => {
    const prefix = `usb-chain-it-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const sourcePdf = await PDFDocument.create(); sourcePdf.addPage([595, 842]);
    const source = Buffer.from(await sourcePdf.save());
    const sourceKey = `${prefix}/source.pdf`;
    const rawAKey = `${prefix}/raw-a.pdf`;
    const rawBKey = `${prefix}/raw-b.pdf`;
    const rawA = Buffer.concat([source, Buffer.from("\n% USB-SIGNATURE-A\n")]);
    const rawB = Buffer.concat([rawA, Buffer.from("\n% USB-SIGNATURE-B\n")]);
    const tenant = await prisma.tenants.create({ data: { name: prefix, domain: `${prefix}.test`, status: "active" } });
    const userA = await prisma.users.create({ data: { tenant_id: tenant.id, email: `${prefix}-a@example.test`, password_hash: "test-only", full_name: "USB Signer A", status: "active" } });
    const userB = await prisma.users.create({ data: { tenant_id: tenant.id, email: `${prefix}-b@example.test`, password_hash: "test-only", full_name: "USB Signer B", status: "active" } });
    await storageService.put({ key: sourceKey, body: source, contentType: "application/pdf" });
    const document = await prisma.documents.create({ data: { tenant_id: tenant.id, owner_id: userA.id, file_path: sourceKey, original_file_name: "source.pdf", title: prefix, status: "pending_signature" } });
    const signRequest = await prisma.sign_requests.create({ data: { tenant_id: tenant.id, document_id: document.id, title: prefix, workflow_type: "sequential", status: "in_progress" } });
    await prisma.documents.update({ where: { id: document.id }, data: { sign_request_id: signRequest.id } });
    const workflow = await prisma.workflows.create({ data: { tenant_id: tenant.id, name: prefix, is_template: false, is_active: true } });
    const instance = await prisma.workflow_instances.create({ data: {
      tenant_id: tenant.id, document_id: document.id, workflow_id: workflow.id, status: "in_progress",
      runtime_status: WorkflowInstanceStatus.ACTIVE, created_by: userA.id,
    } });
    const block = await prisma.workflow_instance_blocks.create({ data: {
      tenant_id: tenant.id, workflow_instance_id: instance.id, block_order: 1, name: "Hai USB song song",
      completion_mode: WorkflowCompletionMode.ALL, eligible_count: 2, status: WorkflowBlockStatus.ACTIVE, activated_at: new Date(),
    } });
    const branches: Array<{ user: typeof userA; signerId: number; taskId: number }> = [];
    for (const [index, user] of [userA, userB].entries()) {
      const order = index + 1;
      const step = await prisma.workflow_instance_steps.create({ data: {
        tenant_id: tenant.id, workflow_instance_id: instance.id, workflow_instance_block_id: block.id,
        step_type: WorkflowStepType.USB_TOKEN_SIGN, step_order: order, order_in_block: order,
        name: `USB ${order}`, status: WorkflowInstanceStepStatus.ACTIVE,
        completion_mode: WorkflowCompletionMode.ALL, eligible_count: 1, activated_at: new Date(),
      } });
      const participant = await prisma.workflow_instance_participants.create({ data: {
        tenant_id: tenant.id, workflow_instance_id: instance.id, workflow_instance_step_id: step.id,
        participant_type: "INTERNAL_USER", user_id: user.id, role_label: `USB ${order}`,
      } });
      const task = await prisma.workflow_tasks.create({ data: {
        tenant_id: tenant.id, workflow_instance_id: instance.id, workflow_instance_step_id: step.id,
        workflow_instance_participant_id: participant.id, status: WorkflowTaskStatus.ACTIVE,
        activated_at: new Date(), sign_request_id: signRequest.id,
      } });
      const signer = await prisma.signers.create({ data: {
        sign_request_id: signRequest.id, workflow_task_id: task.id, user_id: user.id, email: user.email,
        name: user.full_name, signing_order: order, is_internal: true, status: "pending", signing_method: "usb_token",
      } });
      await prisma.sign_request_fields.create({ data: {
        sign_request_id: signRequest.id, document_id: document.id, assigned_signer_id: signer.id,
        type: "signature", page: 1, x: 0.1, y: 0.1 + index * 0.15, width: 0.3, height: 0.1,
      } });
      branches.push({ user, signerId: signer.id, taskId: task.id });
    }

    const previousMode = process.env.PADES_LT_ENRICHMENT_MODE;
    process.env.PADES_LT_ENRICHMENT_MODE = "DISABLED";
    padesValidationService.validate = async ({ sourceBytes, resultBytes }) => {
      const actualSource = Buffer.from(sourceBytes);
      const actualResult = Buffer.from(resultBytes);
      if (hash(actualSource) === hash(source) && hash(actualResult) === hash(rawA)) {
        return report("PAdES_BASELINE_B", rawA, { signatureCount: 1, sourceSignatureCount: 0 });
      }
      if (hash(actualSource) === hash(rawA) && hash(actualResult) === hash(rawB)) {
        return report("PAdES_BASELINE_B", rawB, { signatureCount: 2, sourceSignatureCount: 1 });
      }
      throw ApiError.badRequest("Unexpected revision chain", "PADES_CHAIN_INVALID");
    };

    try {
      const sessionA = await usbTokenSigningSessionService.create({ signRequestId: signRequest.id, tenantId: tenant.id, userId: userA.id, appearance: DEFAULT_SIGNATURE_APPEARANCE });
      assert.equal(sessionA.session.source_version_no, 0);
      assert.equal(sessionA.session.source_sha256, hash(source));
      await assert.rejects(
        () => usbTokenSigningSessionService.create({ signRequestId: signRequest.id, tenantId: tenant.id, userId: userB.id, appearance: DEFAULT_SIGNATURE_APPEARANCE }),
        (error: unknown) => (error as { code?: string }).code === "USB_SIGNING_LANE_BUSY",
      );
      await storageService.put({ key: rawAKey, body: rawA, contentType: "application/pdf" });
      await prisma.usb_token_signing_sessions.update({ where: { id: sessionA.session.id }, data: {
        status: "result_received", result_storage_key: rawAKey, result_sha256: hash(rawA), result_size_bytes: rawA.byteLength,
        result_received_at: new Date(), certificate_fingerprint: "A".repeat(40), certificate_serial: "01",
      } });
      await usbTokenSigningFinalizeService.finalize({ signRequestId: signRequest.id, tenantId: tenant.id, userId: userA.id });

      const firstVersion = await prisma.document_versions.findFirstOrThrow({ where: { document_id: document.id, version_no: 1 } });
      assert.equal(firstVersion.source_sha256, hash(source));
      assert.equal(firstVersion.sha256, hash(rawA));
      assert.equal((await prisma.workflow_tasks.findUniqueOrThrow({ where: { id: branches[0].taskId } })).status, WorkflowTaskStatus.COMPLETED);
      assert.equal((await prisma.workflow_instances.findUniqueOrThrow({ where: { id: instance.id } })).runtime_status, WorkflowInstanceStatus.ACTIVE);

      const sessionB = await usbTokenSigningSessionService.create({ signRequestId: signRequest.id, tenantId: tenant.id, userId: userB.id, appearance: DEFAULT_SIGNATURE_APPEARANCE });
      assert.equal(sessionB.session.source_version_no, 1);
      assert.equal(sessionB.session.source_sha256, firstVersion.sha256);
      assert.equal(sessionB.session.source_storage_key, firstVersion.file_path);
      await storageService.put({ key: rawBKey, body: rawB, contentType: "application/pdf" });
      await prisma.usb_token_signing_sessions.update({ where: { id: sessionB.session.id }, data: {
        status: "result_received", result_storage_key: rawBKey, result_sha256: hash(rawB), result_size_bytes: rawB.byteLength,
        result_received_at: new Date(), certificate_fingerprint: "B".repeat(40), certificate_serial: "02",
      } });
      await usbTokenSigningFinalizeService.finalize({ signRequestId: signRequest.id, tenantId: tenant.id, userId: userB.id });

      const versions = await prisma.document_versions.findMany({ where: { document_id: document.id }, orderBy: { version_no: "asc" } });
      assert.equal(versions.length, 2);
      assert.deepEqual(versions.map((version) => version.version_no), [1, 2]);
      assert.equal(versions[1].source_sha256, versions[0].sha256);
      assert.equal(versions[1].sha256, hash(rawB));
      const finalDocument = await prisma.documents.findUniqueOrThrow({ where: { id: document.id } });
      assert.equal(finalDocument.signed_file_path, versions[1].file_path);
      assert.equal(finalDocument.hash, versions[1].sha256);
      assert.equal((await prisma.workflow_instances.findUniqueOrThrow({ where: { id: instance.id } })).runtime_status, WorkflowInstanceStatus.COMPLETED);
      assert.equal((await prisma.workflow_tasks.count({ where: { workflow_instance_id: instance.id, status: WorkflowTaskStatus.COMPLETED } })), 2);
      assert.equal((await prisma.signers.count({ where: { sign_request_id: signRequest.id, status: "signed" } })), 2);
      const importedSessionB = await prisma.usb_token_signing_sessions.findUniqueOrThrow({ where: { id: sessionB.session.id } });
      const validationB = JSON.parse(importedSessionB.validation_summary || "{}") as { report?: { signature_count?: number; source_signature_count?: number } };
      assert.equal(validationB.report?.signature_count, 2);
      assert.equal(validationB.report?.source_signature_count, 1);
      const finalBytes = Buffer.from(await storageService.get(versions[1].file_path).then(async (stream) => {
        const chunks: Buffer[] = [];
        for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        return Buffer.concat(chunks);
      }));
      assert.equal(hash(finalBytes), hash(rawB));
      assert.match(finalBytes.toString("latin1"), /USB-SIGNATURE-A/);
      assert.match(finalBytes.toString("latin1"), /USB-SIGNATURE-B/);
    } finally {
      padesValidationService.validate = originalValidate;
      if (previousMode === undefined) delete process.env.PADES_LT_ENRICHMENT_MODE; else process.env.PADES_LT_ENRICHMENT_MODE = previousMode;
      const versionFiles = await prisma.document_versions.findMany({ where: { document_id: document.id }, select: { file_path: true } });
      await prisma.usb_token_signing_sessions.deleteMany({ where: { tenant_id: tenant.id } });
      await prisma.document_versions.deleteMany({ where: { document_id: document.id } });
      await prisma.audit_logs.deleteMany({ where: { document_id: document.id } });
      await prisma.outbox_events.deleteMany({ where: { tenant_id: tenant.id } });
      await prisma.sign_request_fields.deleteMany({ where: { sign_request_id: signRequest.id } });
      await prisma.signers.deleteMany({ where: { sign_request_id: signRequest.id } });
      await prisma.workflow_tasks.deleteMany({ where: { workflow_instance_id: instance.id } });
      await prisma.workflow_instance_participants.deleteMany({ where: { workflow_instance_id: instance.id } });
      await prisma.workflow_instance_steps.deleteMany({ where: { workflow_instance_id: instance.id } });
      await prisma.workflow_instance_blocks.deleteMany({ where: { workflow_instance_id: instance.id } });
      await prisma.workflow_instances.delete({ where: { id: instance.id } });
      await prisma.workflows.delete({ where: { id: workflow.id } });
      await prisma.documents.update({ where: { id: document.id }, data: { sign_request_id: null } });
      await prisma.sign_requests.delete({ where: { id: signRequest.id } });
      await prisma.documents.delete({ where: { id: document.id } });
      await prisma.users.deleteMany({ where: { id: { in: [userA.id, userB.id] } } });
      await prisma.tenants.delete({ where: { id: tenant.id } });
      for (const key of [sourceKey, rawAKey, rawBKey, ...versionFiles.map((item) => item.file_path)]) await storageService.delete(key).catch(() => undefined);
    }
    requiredLt();
  });
  padesValidationService.validate = originalValidate; padesValidationService.augmentToLt = originalAugment; padesValidationService.validateFinal = originalValidateFinal;
  if (originalMode === undefined) delete process.env.PADES_LT_ENRICHMENT_MODE; else process.env.PADES_LT_ENRICHMENT_MODE = originalMode;
  if (originalTsaUrl === undefined) delete process.env.PADES_TSA_URL; else process.env.PADES_TSA_URL = originalTsaUrl;
  if (originalTruststore === undefined) delete process.env.PADES_TRUSTSTORE_PATH; else process.env.PADES_TRUSTSTORE_PATH = originalTruststore;
  await prisma.$disconnect();
});
