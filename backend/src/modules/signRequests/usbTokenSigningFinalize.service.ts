import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { readStoredFile } from "../../core/storage/fileStorage";
import { storageService } from "../../core/storage/storage.service";
import { findNextWaitingSigningOrder, canSignerActInOrder } from "./signingOrder.policy";
import { classifyPadesError, getLtEnrichmentMode, hasLtEnrichmentConfiguration, padesValidationService, type PadesValidationReport } from "./padesValidation.service";
import { workflowStateService } from "../workflows/workflowState.service";
import { workflowRuntimeService } from "../workflows/workflowRuntime.service";

const sha256 = (bytes: Uint8Array) => crypto.createHash("sha256").update(bytes).digest("hex");
const complete = (status: string | null) => status === "signed" || status === "completed";
const retryableFinalizeStatuses = ["result_received", "validation_failed"] as const;
export const isFinalRequiredSigner = (currentSignerId: number, signers: Array<{ id: number; status: string }>) =>
  signers.filter((item) => item.id !== currentSignerId).every((item) => complete(item.status));
const parseSessionSummary = (value: string | null): Record<string, unknown> => {
  if (!value) return {};
  try { return JSON.parse(value) as Record<string, unknown>; } catch { return {}; }
};

export function canClaimUsbTokenFinalize(status: string): boolean {
  return retryableFinalizeStatuses.includes(status as (typeof retryableFinalizeStatuses)[number]);
}

type FinalizeInput = {
  signRequestId: number;
  tenantId: number;
  userId: number;
  ipAddress?: string;
  userAgent?: string;
};

function summary(report: PadesValidationReport): Prisma.InputJsonValue {
  return {
    schema_version: report.schemaVersion,
    validation_status: report.validationStatus,
    pades_level: report.actualPadesLevel,
    requested_pades_level: report.requestedPadesLevel,
    cryptographic_validity: report.cryptographicValidity,
    trust_chain_validity: report.trustChainValidity,
    revocation_status: report.revocationStatus,
    revocation_source: report.revocationSource,
    timestamp_status: report.timestampStatus,
    warnings: report.warnings,
    warnings_truncated: report.warningsTruncated,
    errors: report.errors,
    errors_truncated: report.errorsTruncated,
    signatures: report.signatures,
    diagnostics: report.diagnostics,
    diagnostics_truncated: report.diagnosticsTruncated,
    signature_count: report.signatureCount,
    source_signature_count: report.sourceSignatureCount,
    certificate_fingerprint_sha256: report.fingerprintSha256,
    field: { page: report.page, x: report.x, y: report.y, width: report.width, height: report.height },
  };
}

export class UsbTokenSigningFinalizeService {
  async finalize(input: FinalizeInput) {
    const session = await prisma.usb_token_signing_sessions.findFirst({
      where: { tenant_id: input.tenantId, sign_request_id: input.signRequestId, initiated_by: input.userId },
      orderBy: { created_at: "desc" },
      include: { document: true, signer: true, field: true, sign_request: { include: { signers: true } } },
    });
    if (!session) throw ApiError.notFound("USB Token signing session not found", "USB_TOKEN_SESSION_NOT_FOUND");
    const previousSummary = parseSessionSummary(session.validation_summary);
    const previousEnrichmentAttempts = Number(previousSummary.enrichmentAttemptCount || 0);
    if (session.status === "imported") return this.result(session.id, true);
    if (session.status === "validating") throw ApiError.conflict("Another finalize operation is running", "CONCURRENT_FINALIZE");
    if (!canClaimUsbTokenFinalize(session.status) || !session.result_storage_key || !session.result_sha256 || !session.result_size_bytes) {
      throw ApiError.conflict("Signed result has not been received", "RESULT_NOT_RECEIVED");
    }

    const claimed = await prisma.usb_token_signing_sessions.updateMany({
      where: { id: session.id, tenant_id: input.tenantId, status: { in: [...retryableFinalizeStatuses] }, version: session.version },
      data: { status: "validating", validation_started_at: new Date(), failed_at: null, error_code: null, error_message: null, version: { increment: 1 } },
    });
    if (claimed.count !== 1) {
      const current = await prisma.usb_token_signing_sessions.findUnique({ where: { id: session.id } });
      if (current?.status === "imported") return this.result(session.id, true);
      throw ApiError.conflict("Another finalize operation is running", "CONCURRENT_FINALIZE");
    }

    await prisma.audit_logs.create({
      data: { document_id: session.document_id, user_id: input.userId, event: "usb_token.validation_started", ip: input.ipAddress, ua: input.userAgent, metadata: { session_id: session.id, result_sha256: session.result_sha256 } },
    });

    let importedKey: string | undefined;
    let enrichmentAttempted = false;
    let enrichmentStatus: "DISABLED" | "NOT_CONFIGURED" | "SUCCEEDED" | "FALLBACK_TO_RAW" | "NOT_FINAL_SIGNER" = "NOT_FINAL_SIGNER";
    let enrichmentErrorCode: string | null = null;
    try {
      const currentSourceKey = session.document.signed_file_path || session.document.file_path;
      if (currentSourceKey !== session.source_storage_key) throw ApiError.conflict("Document source revision changed", "SOURCE_REVISION_CHANGED");
      const sourceVersion = await prisma.document_versions.findFirst({
        where: { document_id: session.document_id },
        orderBy: { version_no: "desc" },
        select: { version_no: true, file_path: true, sha256: true },
      });
      const currentSourceVersionNo = !sourceVersion ? 0
        : sourceVersion.file_path === session.source_storage_key && sourceVersion.sha256 === session.source_sha256
          ? sourceVersion.version_no : -1;
      if (currentSourceVersionNo !== session.source_version_no) throw ApiError.conflict("Document source revision changed", "SOURCE_REVISION_CHANGED");
      const [sourceBytes, resultBytes] = await Promise.all([
        readStoredFile(storageService, session.source_storage_key).catch(() => { throw ApiError.notFound("Source file is missing", "SOURCE_FILE_MISSING"); }),
        readStoredFile(storageService, session.result_storage_key).catch(() => { throw ApiError.notFound("Signed result is missing", "RESULT_FILE_MISSING"); }),
      ]);
      if (sourceBytes.byteLength !== session.source_size_bytes || sha256(sourceBytes) !== session.source_sha256) throw ApiError.conflict("Source revision changed", "SOURCE_REVISION_CHANGED");
      if (resultBytes.byteLength !== session.result_size_bytes) throw ApiError.badRequest("Result size mismatch", "RESULT_SIZE_MISMATCH");
      if (sha256(resultBytes) !== session.result_sha256) throw ApiError.badRequest("Result hash mismatch", "RESULT_HASH_MISMATCH");

      const manifest = session.appearance_manifest as Record<string, unknown>;
      const field = manifest.field as Record<string, unknown> | undefined;
      if (!field) throw ApiError.badRequest("Signature field manifest is invalid", "SIGNATURE_FIELD_MISMATCH");
      const expectedField = {
        page: Number(field.page_number),
        pdfX: Number(field.pdf_x_pt),
        pdfY: Number(field.pdf_y_pt),
        pdfWidth: Number(field.pdf_width_pt),
        pdfHeight: Number(field.pdf_height_pt),
      };
      if (Object.values(expectedField).some((value) => !Number.isFinite(value))) throw ApiError.badRequest("Signature field manifest is invalid", "SIGNATURE_FIELD_MISMATCH");

      const report = await padesValidationService.validate({
        sourceBytes,
        resultBytes,
        expectedResultSha256: session.result_sha256,
        expectedField,
        expectedCertificateFingerprint: session.certificate_fingerprint,
        expectedCertificateSubject: session.certificate_subject,
        expectedCertificateIssuer: session.certificate_issuer,
        expectedCertificateSerial: session.certificate_serial,
      });

      const ltMode = getLtEnrichmentMode();
      const finalSigner = ltMode !== "DISABLED"
        && session.sign_request.workflow_type === "sequential"
        && isFinalRequiredSigner(session.signer_id, session.sign_request.signers);
      const ltConfigured = hasLtEnrichmentConfiguration();
      let persistedReport = report;
      let persistedBytes = resultBytes;
      let persistedSha = session.result_sha256;
      if (ltMode === "DISABLED") {
        enrichmentStatus = "DISABLED";
      } else if (!finalSigner) {
        enrichmentStatus = "NOT_FINAL_SIGNER";
      } else if (!ltConfigured) {
        enrichmentStatus = "NOT_CONFIGURED";
        if (ltMode === "REQUIRED") throw ApiError.badRequest("PAdES LT configuration is required", "PADES_LT_CONFIG_INVALID");
      } else {
        enrichmentAttempted = true;
        try {
          persistedBytes = await padesValidationService.augmentToLt(resultBytes);
          persistedSha = sha256(persistedBytes);
          persistedReport = await padesValidationService.validateFinal({
            sourceBytes,
            resultBytes: persistedBytes,
            expectedResultSha256: persistedSha,
            expectedField,
            expectedCertificateFingerprint: session.certificate_fingerprint,
            expectedCertificateSubject: session.certificate_subject,
            expectedCertificateIssuer: session.certificate_issuer,
            expectedCertificateSerial: session.certificate_serial,
          });
          enrichmentStatus = "SUCCEEDED";
        } catch (error) {
          const code = error instanceof ApiError ? error.code : "PADES_LT_AUGMENTATION_FAILED";
          if (ltMode === "REQUIRED") {
            if (error instanceof ApiError) throw error;
            throw ApiError.badRequest("PAdES LT augmentation failed", code);
          }
          // The USB Token has already produced a valid B-B revision. Never ask the
          // signer to repeat the hardware operation because optional enrichment failed.
          persistedBytes = resultBytes;
          persistedSha = session.result_sha256;
          persistedReport = report;
          enrichmentStatus = "FALLBACK_TO_RAW";
          enrichmentErrorCode = code;
        }
      }
      const versionKey = `storage/tenants/${input.tenantId}/documents/${session.document_id}/versions/usb-token-${session.id}-${persistedSha}.pdf`;
      importedKey = versionKey;
      await storageService.put({ key: versionKey, body: persistedBytes, contentType: "application/pdf" }).catch(() => {
        throw ApiError.internal("Unable to store signed document version", "STORAGE_WRITE_FAILED");
      });
      const storedBytes = await readStoredFile(storageService, versionKey).catch(() => {
        throw ApiError.internal("Unable to verify stored document version", "STORAGE_WRITE_FAILED");
      });
      if (storedBytes.byteLength !== persistedBytes.byteLength || sha256(storedBytes) !== persistedSha) {
        await storageService.delete(versionKey).catch(() => undefined);
        throw ApiError.internal("Stored document verification failed", "STORAGE_WRITE_FAILED");
      }

      const finalized = await prisma.$transaction(async (tx) => {
        let current = await tx.usb_token_signing_sessions.findUnique({
          where: { id: session.id },
          include: { document: true, signer: true, sign_request: { include: { signers: { orderBy: { signing_order: "asc" } } } }, field: true },
        });
        if (!current || current.tenant_id !== input.tenantId || current.initiated_by !== input.userId) throw ApiError.forbidden("Signing session ownership changed", "SESSION_OWNERSHIP_CHANGED");
        if (current.status === "imported") return { versionId: current.result_version_id!, status: "imported", idempotent: true };
        if (current.workflow_task_id) {
          await workflowRuntimeService.requireActiveTaskWithLock(tx, current.workflow_task_id, input.tenantId, "USB_TOKEN_SIGN");
          current = await tx.usb_token_signing_sessions.findUnique({
            where: { id: session.id },
            include: { document: true, signer: true, sign_request: { include: { signers: { orderBy: { signing_order: "asc" } } } }, field: true },
          });
          if (!current || current.tenant_id !== input.tenantId || current.initiated_by !== input.userId) throw ApiError.forbidden("Signing session ownership changed", "SESSION_OWNERSHIP_CHANGED");
        }
        const runtimeBound = Boolean(current.workflow_task_id);
        if (current.status !== "validating" || current.result_sha256 !== session.result_sha256) throw ApiError.conflict("Finalize state changed", "CONCURRENT_FINALIZE");
        if ((current.document.signed_file_path || current.document.file_path) !== current.source_storage_key) throw ApiError.conflict("Document source revision changed", "SIGNING_SOURCE_STALE");
        if (!["pending", "in_progress"].includes(current.sign_request.status) || !["pending_signature", "in_progress"].includes(current.document.status || "")) {
          throw ApiError.conflict("Sign request is no longer active", "SIGN_REQUEST_NOT_ACTIVE");
        }
        if (current.signer.status !== "pending") throw ApiError.conflict("Signer is no longer pending", "SIGNER_ALREADY_COMPLETED");
        if (current.signer.signing_method !== "usb_token") throw ApiError.conflict("Signer method changed", "SIGNING_METHOD_CHANGED");
        if (current.field.sign_request_id !== current.sign_request_id || current.field.assigned_signer_id !== current.signer_id) throw ApiError.conflict("Signature field assignment changed", "SIGNATURE_FIELD_MISMATCH");
        const currentFinalSigner = ltMode !== "DISABLED"
          && current.sign_request.workflow_type === "sequential"
          && isFinalRequiredSigner(current.signer_id, current.sign_request.signers);
        if (currentFinalSigner !== finalSigner) throw ApiError.conflict("Signing state changed during LT enrichment", "PADES_LT_CONCURRENT_STATE_CHANGED");
        if (!runtimeBound && !canSignerActInOrder(current.sign_request.workflow_type, current.signer.signing_order, current.sign_request.signers)) throw ApiError.conflict("Signing order changed", "SIGNING_ORDER_CHANGED");

        const latest = await tx.document_versions.findFirst({
          where: { document_id: current.document_id },
          orderBy: { version_no: "desc" },
          select: { version_no: true, file_path: true, sha256: true },
        });
        const latestSourceVersionNo = !latest ? 0
          : latest.file_path === current.source_storage_key && latest.sha256 === current.source_sha256
            ? latest.version_no : -1;
        if (latestSourceVersionNo !== current.source_version_no) throw ApiError.conflict("Document source revision changed", "SIGNING_SOURCE_STALE");
        const versionNo = (latest?.version_no || 0) + 1;
        const createdVersion = await tx.document_versions.create({
          data: {
            document_id: current.document_id, version_no: versionNo, file_path: versionKey, file_size: persistedBytes.byteLength,
            uploaded_by: input.userId, comment: `USB Token PAdES signature, session ${current.id}`,
            sha256: persistedSha, signing_method: "usb_token", signer_id: current.signer_id,
            source_sha256: current.source_sha256,
            sign_request_id: current.sign_request_id, usb_token_session_id: current.id,
            certificate_fingerprint: persistedReport.fingerprint, signing_time: persistedReport.signingTime ? new Date(persistedReport.signingTime) : null,
            validation_status: persistedReport.validationStatus, validation_summary: {
              report: summary(persistedReport), rawUploadSha256: current.result_sha256, rawUploadSize: current.result_size_bytes,
              finalSha256: persistedSha, finalSize: persistedBytes.byteLength,
              requestedPadesLevel: persistedReport.requestedPadesLevel, actualPadesLevel: persistedReport.actualPadesLevel,
              timestampStatus: persistedReport.timestampStatus, revocationStatus: persistedReport.revocationStatus,
              revocationSource: persistedReport.revocationSource, ltEnrichmentMode: ltMode, ltEnrichmentStatus: enrichmentStatus,
              augmentationDeferred: enrichmentStatus === "NOT_FINAL_SIGNER", enrichmentAttemptCount: previousEnrichmentAttempts + (enrichmentAttempted ? 1 : 0),
              lastEnrichmentErrorCode: enrichmentErrorCode,
            },
          },
        });
        const signed = await tx.signers.updateMany({
          where: { id: current.signer_id, sign_request_id: current.sign_request_id, status: "pending", signing_method: "usb_token" },
          data: { status: "signed", signed_at: persistedReport.signingTime ? new Date(persistedReport.signingTime) : new Date(), signature_type: "certificate", ip_address: input.ipAddress, user_agent: input.userAgent },
        });
        if (signed.count !== 1) throw ApiError.conflict("Signer changed during finalize", "CONCURRENT_FINALIZE");

        const signers = await tx.signers.findMany({ where: { sign_request_id: current.sign_request_id }, orderBy: { signing_order: "asc" } });
        let nextOrder: number | null = null;
        if (current.signer.signing_order) {
          const currentOrder = signers.filter((item) => item.signing_order === current.signer.signing_order);
          const stepComplete = currentOrder.every((item) => complete(item.status));
          if (!runtimeBound && stepComplete && current.sign_request.workflow_type === "sequential") {
            nextOrder = findNextWaitingSigningOrder(signers);
            if (nextOrder !== null) {
              const activated = await tx.signers.updateMany({ where: { sign_request_id: current.sign_request_id, signing_order: nextOrder, status: "waiting_signing" }, data: { status: "pending" } });
              if (activated.count > 0) await tx.outbox_events.create({ data: { tenant_id: input.tenantId, aggregate_type: "sign_request", aggregate_id: String(current.sign_request_id), event_type: "SIGNER_ACTIVATED", payload: { sign_request_id: current.sign_request_id, signing_order: nextOrder }, deduplication_key: `signer-activated:${current.sign_request_id}:${nextOrder}` } });
            }
          }
        }
        const allSigned = (await tx.signers.findMany({ where: { sign_request_id: current.sign_request_id } })).every((item) => complete(item.status));
        const artifactMetadata = {
          origin: "usb_token_pades", storage_key: versionKey, sha256: persistedSha,
          size_bytes: persistedBytes.byteLength, content_type: "application/pdf", preserve_exact_bytes: true,
          certificate_fingerprint: persistedReport.fingerprint, validation_status: persistedReport.validationStatus,
          pades_level: persistedReport.actualPadesLevel, requested_pades_level: persistedReport.requestedPadesLevel,
          cryptographic_validity: persistedReport.cryptographicValidity, trust_chain_validity: persistedReport.trustChainValidity,
          revocation_status: persistedReport.revocationStatus, revocation_source: persistedReport.revocationSource,
          timestamp_status: persistedReport.timestampStatus, imported_at: new Date().toISOString(),
          raw_upload_sha256: current.result_sha256, raw_upload_size: current.result_size_bytes,
          final_sha256: persistedSha, final_size: persistedBytes.byteLength, lt_enrichment_mode: ltMode,
          lt_enrichment_status: enrichmentStatus, lt_enrichment_error_code: enrichmentErrorCode,
          augmentation_deferred: enrichmentStatus === "NOT_FINAL_SIGNER",
          certificate_applied: false, watermark_applied: false,
        } as Prisma.InputJsonValue;
        await workflowStateService.transitionUsbTokenSigningPair(tx, {
          tenantId: input.tenantId,
          documentId: current.document_id, signRequestId: current.sign_request_id,
          documentStatus: allSigned && !runtimeBound ? "completed" : "in_progress",
          signRequestStatus: allSigned && !runtimeBound ? "completed" : "in_progress",
          signedFilePath: versionKey, hash: persistedSha, artifactMetadata,
        });
        await tx.documents.update({ where: { id: current.document_id }, data: { version: versionNo } });
        await tx.usb_token_signing_sessions.update({
          where: { id: current.id },
          data: {
            status: "imported", result_version_id: createdVersion.id, imported_at: new Date(), completed_at: new Date(),
            validation_status: persistedReport.validationStatus, validation_summary: JSON.stringify({
              report: summary(persistedReport), rawUploadSha256: current.result_sha256, rawUploadSize: current.result_size_bytes,
              finalSha256: persistedSha, finalSize: persistedBytes.byteLength, ltEnrichmentMode: ltMode,
              ltEnrichmentStatus: enrichmentStatus, augmentationDeferred: enrichmentStatus === "NOT_FINAL_SIGNER",
              enrichmentAttemptCount: previousEnrichmentAttempts + (enrichmentAttempted ? 1 : 0), lastEnrichmentErrorCode: enrichmentErrorCode,
            }),
            certificate_subject: persistedReport.subject, certificate_issuer: persistedReport.issuer, certificate_serial: persistedReport.serial,
            certificate_fingerprint: persistedReport.fingerprint, signing_time: persistedReport.signingTime ? new Date(persistedReport.signingTime) : null,
            error_code: null, error_message: null, version: { increment: 1 },
          },
        });
        const auditMetadata = { session_id: current.id, signer_id: current.signer_id, sign_request_id: current.sign_request_id, source_version_no: current.source_version_no, result_version_no: versionNo, source_sha256: current.source_sha256, raw_sha256: current.result_sha256, final_sha256: persistedSha, result_size: persistedBytes.byteLength, certificate_fingerprint: persistedReport.fingerprint, validation_status: persistedReport.validationStatus, requested_pades_level: persistedReport.requestedPadesLevel, actual_pades_level: persistedReport.actualPadesLevel, revocation_source: persistedReport.revocationSource, lt_enrichment_mode: ltMode, lt_enrichment_status: enrichmentStatus, lt_enrichment_error_code: enrichmentErrorCode, version_id: createdVersion.id };
        await tx.audit_logs.createMany({ data: [
          { document_id: current.document_id, user_id: input.userId, event: "usb_token.validation_succeeded", ip: input.ipAddress, ua: input.userAgent, metadata: auditMetadata },
          { document_id: current.document_id, user_id: input.userId, event: "usb_token.result_imported", ip: input.ipAddress, ua: input.userAgent, metadata: auditMetadata },
          { document_id: current.document_id, user_id: input.userId, event: "usb_token.signer_completed", ip: input.ipAddress, ua: input.userAgent, metadata: auditMetadata },
          ...(nextOrder !== null ? [{ document_id: current.document_id, user_id: input.userId, event: "usb_token.next_signer_activated", ip: input.ipAddress, ua: input.userAgent, metadata: { ...auditMetadata, signing_order: nextOrder } }] : []),
          ...(allSigned && !runtimeBound ? [{ document_id: current.document_id, user_id: input.userId, event: "usb_token.workflow_completed", ip: input.ipAddress, ua: input.userAgent, metadata: auditMetadata }] : []),
        ] });
        await tx.outbox_events.create({ data: { tenant_id: input.tenantId, aggregate_type: "sign_request", aggregate_id: String(current.sign_request_id), event_type: "SIGNATURE_SUBMITTED", payload: { sign_request_id: current.sign_request_id, signer_id: current.signer_id, is_internal: true, signing_method: "usb_token" }, deduplication_key: `usb-token-signature-submitted:${current.id}` } });
        if (allSigned && !runtimeBound) await tx.outbox_events.create({ data: { tenant_id: input.tenantId, aggregate_type: "sign_request", aggregate_id: String(current.sign_request_id), event_type: "SIGN_COMPLETED", payload: { sign_request_id: current.sign_request_id, document_id: current.document_id, signing_method: "usb_token" }, deduplication_key: `usb-token-sign-completed:${current.sign_request_id}` } });
        if (current.workflow_task_id) await workflowRuntimeService.completeTaskInTransaction(tx, current.workflow_task_id, input.tenantId, `usb-session:${current.id}`);
        return { versionId: createdVersion.id, status: "imported", idempotent: false };
      });

      if (enrichmentStatus !== "SUCCEEDED" && session.result_storage_key !== versionKey) await storageService.delete(session.result_storage_key).catch(() => undefined);
      return { sessionId: session.id, ...finalized, validationStatus: persistedReport.validationStatus, signingMethod: "usb_token" };
    } catch (error) {
      if (importedKey) await storageService.delete(importedKey).catch(() => undefined);
      const errorCode = error instanceof ApiError ? error.code : "PADES_INVALID";
      const errorClass = classifyPadesError(errorCode);
      await prisma.usb_token_signing_sessions.updateMany({
        where: { id: session.id, status: "validating" },
        data: {
          status: "validation_failed", failed_at: new Date(),
          error_code: errorCode,
          error_message: error instanceof Error ? error.message.slice(0, 500) : "PAdES validation failed",
          validation_summary: JSON.stringify({
            ...previousSummary,
            rawUploadSha256: session.result_sha256,
            rawUploadSize: session.result_size_bytes,
            enrichmentAttemptCount: previousEnrichmentAttempts + (enrichmentAttempted ? 1 : 0),
            ...(enrichmentAttempted ? {
              lastEnrichmentErrorCode: errorCode,
              lastEnrichmentRetryable: errorClass.retryable,
              lastEnrichmentOperatorActionRequired: errorClass.operatorActionRequired,
            } : {}),
          }),
          version: { increment: 1 },
        },
      });
      await prisma.audit_logs.create({
        data: { document_id: session.document_id, user_id: input.userId, event: "usb_token.validation_failed", ip: input.ipAddress, ua: input.userAgent, metadata: { session_id: session.id, error_code: errorCode, ...errorClass } },
      }).catch(() => undefined);
      throw error;
    }
  }

  private async result(sessionId: string, idempotent: boolean) {
    const current = await prisma.usb_token_signing_sessions.findUnique({ where: { id: sessionId } });
    if (!current?.result_version_id) throw ApiError.conflict("Imported session has no document version", "VERSION_CREATE_FAILED");
    return { sessionId, versionId: current.result_version_id, status: "imported", idempotent, validationStatus: current.validation_status, signingMethod: "usb_token" };
  }
}

export const usbTokenSigningFinalizeService = new UsbTokenSigningFinalizeService();
