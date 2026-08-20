import crypto from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { readStoredFile } from "../../core/storage/fileStorage";
import { storageService } from "../../core/storage/storage.service";
import { normalizeStoredFieldBox, pctToPdfBox } from "./coordinate.helper";
import { canSignerActInOrder } from "./signingOrder.policy";
import { canUseUsbTokenForRequest, signerSigningMethod } from "./signingMethod.policy";
import sharp from "sharp";
import { parseSignatureAppearance, resolveActualAppearanceType, type SignatureAppearanceConfig } from "./signatureAppearance";
import { workflowRuntimeService } from "../workflows/workflowRuntime.service";

const ACTIVE_STATUSES = ["issued", "activated", "uploading", "received", "validating"];
const SESSION_TTL_MS = 10 * 60 * 1000;
const DEFAULT_USB_SIGNATURE_REASON = "Ký xác nhận tài liệu trên E-Office";

type CanonicalValue = null | boolean | number | string | CanonicalValue[] | { [key: string]: CanonicalValue };

function canonicalize(value: CanonicalValue): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(",")}}`;
}

function sha256(value: string | Uint8Array): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

type SourceVersion = { version_no: number; file_path: string; sha256: string | null } | null;

function sourceVersionNo(latest: SourceVersion, storageKey: string, sourceHash: string): number {
  if (!latest) return 0;
  return latest.file_path === storageKey && latest.sha256 === sourceHash ? latest.version_no : -1;
}

export function buildUsbSignatureMetadata() {
  return { reason: DEFAULT_USB_SIGNATURE_REASON };
}

export class UsbTokenSigningSessionService {
  async create(input: { signRequestId: number; tenantId: number; userId: number; appearance: SignatureAppearanceConfig }) {
    await this.expireSessions({ tenantId: input.tenantId, signRequestId: input.signRequestId, initiatedBy: input.userId });
    // Enforce the workflow snapshot before exposing even a previously-created
    // session. The browser never chooses this method.
    const preparation = await this.prepareSession(input);
    const occupiedLane = await prisma.usb_token_signing_sessions.findFirst({
      where: { tenant_id: input.tenantId, sign_request_id: input.signRequestId, status: { in: ACTIVE_STATUSES } },
      orderBy: { created_at: "asc" },
    });
    if (occupiedLane && occupiedLane.signer_id !== preparation.signer.id) {
      throw ApiError.conflict("Another USB signer is appending the current PDF revision", "USB_SIGNING_LANE_BUSY");
    }
    const existing = await prisma.usb_token_signing_sessions.findFirst({
      where: { tenant_id: input.tenantId, sign_request_id: input.signRequestId, initiated_by: input.userId, status: { in: ACTIVE_STATUSES } },
      orderBy: { created_at: "desc" },
    });
    if (existing) {
      if (existing.status !== "issued") return { session: existing, activationToken: null, reused: true };
      // An unused activation secret is intentionally not recoverable. Rotate it
      // atomically for the same authenticated signer so a reload/retry can
      // resume the same database session without creating a duplicate.
      const replacementToken = crypto.randomBytes(32).toString("base64url");
      const rotated = await prisma.usb_token_signing_sessions.updateMany({
        where: { id: existing.id, status: "issued", activated_at: null, version: existing.version, expires_at: { gt: new Date() } },
        data: { activation_token_hash: sha256(replacementToken), error_code: null, error_message: null, version: { increment: 1 } },
      });
      if (rotated.count === 1) {
        const session = await prisma.usb_token_signing_sessions.findUniqueOrThrow({ where: { id: existing.id } });
        return { session, activationToken: replacementToken, reused: true };
      }
      const active = await prisma.usb_token_signing_sessions.findFirst({
        where: { signer_id: preparation.signer.id, status: { in: ACTIVE_STATUSES } },
        orderBy: { created_at: "desc" },
      });
      if (active) return { session: active, activationToken: null, reused: true };
    }
    const activationToken = crypto.randomBytes(32).toString("base64url");
    try {
      const session = await prisma.$transaction(async (tx) => {
        if (preparation.signer.workflow_task_id) {
          await workflowRuntimeService.requireActiveTaskWithLock(tx, preparation.signer.workflow_task_id, input.tenantId, "USB_TOKEN_SIGN");
        }
        const currentDocument = await tx.documents.findFirst({
          where: { id: preparation.document.id, tenant_id: input.tenantId },
          select: { file_path: true, signed_file_path: true },
        });
        if (!currentDocument || (currentDocument.signed_file_path || currentDocument.file_path) !== preparation.sourceStorageKey) {
          throw ApiError.conflict("Document source revision changed", "SIGNING_SOURCE_STALE");
        }
        const latestVersion = await tx.document_versions.findFirst({
          where: { document_id: preparation.document.id },
          orderBy: { version_no: "desc" },
          select: { version_no: true, file_path: true, sha256: true },
        });
        if (sourceVersionNo(latestVersion, preparation.sourceStorageKey, preparation.sourceSha256) !== preparation.sourceVersionNo) {
          throw ApiError.conflict("Document source revision changed", "SIGNING_SOURCE_STALE");
        }
        await tx.usb_token_signing_sessions.updateMany({
          where: { sign_request_id: input.signRequestId, status: { in: ACTIVE_STATUSES }, expires_at: { lt: new Date() } },
          data: { status: "expired", version: { increment: 1 } },
        });
        const active = await tx.usb_token_signing_sessions.findFirst({
          where: { sign_request_id: input.signRequestId, status: { in: ACTIVE_STATUSES } },
          orderBy: { created_at: "desc" },
        });
        if (active) {
          if (active.signer_id !== preparation.signer.id) throw ApiError.conflict("Another USB signer is appending the current PDF revision", "USB_SIGNING_LANE_BUSY");
          return active;
        }
        return tx.usb_token_signing_sessions.create({
          data: {
            tenant_id: input.tenantId,
            document_id: preparation.document.id,
            sign_request_id: input.signRequestId,
            signer_id: preparation.signer.id,
            workflow_task_id: preparation.signer.workflow_task_id,
            field_id: preparation.field.id,
            initiated_by: input.userId,
            source_storage_key: preparation.sourceStorageKey,
            source_version_no: preparation.sourceVersionNo,
            source_sha256: preparation.sourceSha256,
            source_size_bytes: preparation.sourceBytes.byteLength,
            appearance_manifest: preparation.manifest as Prisma.InputJsonValue,
            appearance_manifest_sha256: preparation.manifestSha256,
            activation_token_hash: sha256(activationToken),
            expires_at: new Date(Date.now() + SESSION_TTL_MS),
          },
        });
      });
      // A concurrent request won the signer lock. Its activation secret is not
      // recoverable by design, so the caller must use the status/cancel flow.
      if (session.activation_token_hash !== sha256(activationToken)) return { session, activationToken: null, reused: true };
      return { session, activationToken, reused: false };
    } catch (error: unknown) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
        const active = await prisma.usb_token_signing_sessions.findFirst({ where: { sign_request_id: input.signRequestId, status: { in: ACTIVE_STATUSES } }, orderBy: { created_at: "desc" } });
        if (active?.signer_id === preparation.signer.id) return { session: active, activationToken: null, reused: true };
        if (active) throw ApiError.conflict("Another USB signer is appending the current PDF revision", "USB_SIGNING_LANE_BUSY");
      }
      throw error;
    }
  }

  async getStatus(signRequestId: number, tenantId: number, userId: number) {
    const signer = await this.findOwnedSigner(signRequestId, tenantId, userId);
    await this.expireSessions({ tenantId, signRequestId, signerId: signer.id });
    return prisma.usb_token_signing_sessions.findFirst({
      where: { tenant_id: tenantId, sign_request_id: signRequestId, initiated_by: userId },
      orderBy: { created_at: "desc" },
    });
  }

  private async findOwnedSigner(signRequestId: number, tenantId: number, userId: number) {
    const signRequest = await prisma.sign_requests.findFirst({
      where: { id: signRequestId, tenant_id: tenantId },
      include: { signers: true },
    });
    if (!signRequest) throw ApiError.notFound("Sign request not found", "SIGN_REQUEST_NOT_FOUND");
    const signer = signRequest.signers.find((item) => item.user_id === userId && item.is_internal);
    if (!signer) throw ApiError.forbidden("You are not the internal signer for this request", "SIGNER_NOT_FOUND");
    if (signerSigningMethod(signer.signing_method) !== "usb_token") {
      throw ApiError.conflict("This workflow task requires electronic signing", "SIGNING_METHOD_MISMATCH");
    }
    return signer;
  }

  async cancel(signRequestId: number, tenantId: number, userId: number) {
    const signer = await this.assertCurrentSigner(signRequestId, tenantId, userId);
    await this.expireSessions({ tenantId, signRequestId, signerId: signer.id });
    const cancelled = await prisma.usb_token_signing_sessions.updateMany({
      where: { tenant_id: tenantId, sign_request_id: signRequestId, signer_id: signer.id, status: { in: ACTIVE_STATUSES } },
      data: { status: "cancelled", cancelled_at: new Date(), version: { increment: 1 } },
    });
    if (cancelled.count === 0) throw ApiError.notFound("No active USB Token signing session", "USB_TOKEN_SESSION_NOT_FOUND");
    return this.getStatus(signRequestId, tenantId, userId);
  }

  private async assertCurrentSigner(signRequestId: number, tenantId: number, userId: number) {
    const signRequest = await prisma.sign_requests.findFirst({
      where: { id: signRequestId, tenant_id: tenantId, status: { in: ["pending", "in_progress"] } },
      include: { signers: { orderBy: { signing_order: "asc" } }, document: true },
    });
    if (!signRequest) throw ApiError.notFound("Active sign request not found", "SIGN_REQUEST_NOT_ACTIVE");
    const signer = signRequest.signers.find((item) => item.user_id === userId && item.is_internal);
    if (!signer) throw ApiError.forbidden("You are not the internal signer for this request", "SIGNER_NOT_FOUND");
    if (signerSigningMethod(signer.signing_method) !== "usb_token") {
      throw ApiError.conflict("This workflow task requires electronic signing", "SIGNING_METHOD_MISMATCH");
    }
    if (signer.status !== "pending") throw ApiError.conflict("Signer is not pending", "SIGNER_NOT_PENDING");
    if (!signer.workflow_task_id && !canSignerActInOrder(signRequest.workflow_type, signer.signing_order, signRequest.signers)) {
      throw ApiError.conflict("Signing order does not allow this signer yet", "SIGNING_ORDER_VIOLATION");
    }
    return signer;
  }

  private async prepareSession(input: { signRequestId: number; tenantId: number; userId: number; appearance: SignatureAppearanceConfig }) {
    const signRequest = await prisma.sign_requests.findFirst({
      where: { id: input.signRequestId, tenant_id: input.tenantId, status: { in: ["pending", "in_progress"] } },
      include: { signers: { orderBy: { signing_order: "asc" } }, document: true },
    });
    if (!signRequest) throw ApiError.notFound("Active sign request not found", "SIGN_REQUEST_NOT_ACTIVE");
    const signer = signRequest.signers.find((item) => item.user_id === input.userId && item.is_internal);
    if (!signer) throw ApiError.forbidden("You are not the internal signer for this request", "SIGNER_NOT_FOUND");
    if (signerSigningMethod(signer.signing_method) !== "usb_token") {
      throw ApiError.conflict("This workflow task requires electronic signing", "SIGNING_METHOD_MISMATCH");
    }
    if (signer.status !== "pending") throw ApiError.conflict("Signer is not pending", "SIGNER_NOT_PENDING");
    if (!signer.workflow_task_id && !canSignerActInOrder(signRequest.workflow_type, signer.signing_order, signRequest.signers)) throw ApiError.conflict("Signing order does not allow this signer yet", "SIGNING_ORDER_VIOLATION");
    const methodDecision = canUseUsbTokenForRequest(signRequest.workflow_type, signRequest.signers);
    if ("code" in methodDecision) throw ApiError.conflict(methodDecision.message, methodDecision.code);

    const fields = await prisma.sign_request_fields.findMany({ where: { sign_request_id: input.signRequestId, assigned_signer_id: signer.id, type: "signature" }, orderBy: { id: "asc" } });
    if (fields.length !== 1) throw ApiError.badRequest("USB Token signing requires exactly one assigned signature field", "USB_TOKEN_FIELD_CONFIGURATION_REQUIRED");
    const field = fields[0];
    const appearance = await this.resolveAppearance(input.tenantId, input.userId, input.appearance);
    const sourceStorageKey = signRequest.document.signed_file_path || signRequest.document.file_path;
    if (!sourceStorageKey.toLowerCase().endsWith(".pdf")) throw ApiError.badRequest("USB Token signing is available only for PDF documents", "USB_TOKEN_PDF_REQUIRED");
    const sourceBytes = await readStoredFile(storageService, sourceStorageKey);
    if (!sourceBytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw ApiError.badRequest("Signing source is not a PDF", "USB_TOKEN_PDF_REQUIRED");
    const pdf = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
    const page = pdf.getPages()[field.page - 1];
    if (!page) throw ApiError.badRequest("Signature field page is invalid", "USB_TOKEN_FIELD_PAGE_INVALID");
    const normalized = normalizeStoredFieldBox(field);
    if (normalized.widthPct <= 0 || normalized.heightPct <= 0) throw ApiError.badRequest("Signature field bounds are invalid", "USB_TOKEN_FIELD_BOUNDS_INVALID");
    const pageSize = page.getSize();
    const pdfBox = pctToPdfBox(normalized, pageSize.width, pageSize.height);
    const sourceSha256 = sha256(sourceBytes);
    const latestVersion = await prisma.document_versions.findFirst({
      where: { document_id: signRequest.document_id },
      orderBy: { version_no: "desc" },
      select: { version_no: true, file_path: true, sha256: true },
    });
    const sourceVersion = sourceVersionNo(latestVersion, sourceStorageKey, sourceSha256);
    if (sourceVersion < 0) throw ApiError.conflict("Document source revision changed", "SIGNING_SOURCE_STALE");
    const manifest: CanonicalValue = {
      appearance: appearance as CanonicalValue,
      coordinate_system: "normalized_top_left_v1",
      document_id: signRequest.document_id,
      field: {
        height_pct: normalized.heightPct,
        id: field.id,
        page_height_pt: pageSize.height,
        page_number: field.page,
        page_rotation: page.getRotation().angle,
        page_width_pt: pageSize.width,
        pdf_height_pt: pdfBox.height,
        pdf_width_pt: pdfBox.width,
        pdf_x_pt: pdfBox.x,
        pdf_y_pt: pdfBox.y,
        type: field.type,
        width_pct: normalized.widthPct,
        x_pct: normalized.xPct,
        y_pct: normalized.yPct,
      },
      sign_request_id: input.signRequestId,
      signature_metadata: buildUsbSignatureMetadata(),
      signer_id: signer.id,
      source_sha256: sourceSha256,
      source_version_no: sourceVersion,
      tenant_id: input.tenantId,
    };
    return { signer, document: signRequest.document, field, sourceStorageKey, sourceVersionNo: sourceVersion, sourceBytes, sourceSha256, manifest, manifestSha256: sha256(canonicalize(manifest)) };
  }

  private async resolveAppearance(tenantId: number, userId: number, value: unknown) {
    const config = parseSignatureAppearance(value);
    const user = await prisma.users.findFirst({
      where: { id: userId, tenant_id: tenantId },
      include: { position: { select: { name: true } } },
    });
    if (!user) throw ApiError.forbidden("Signer profile is unavailable", "SIGNER_PROFILE_NOT_FOUND");

    const images: Buffer[] = [];
    const selectedKeys = [
      config.useSignerImage ? user.signature_image_path : null,
      config.useSeal ? user.seal_image_path : null,
    ].filter((key): key is string => Boolean(key));
    for (const key of selectedKeys) {
      try {
        if (!key.startsWith(`storage/${tenantId}/profiles/${userId}/`)) continue;
        const source = await readStoredFile(storageService, key);
        const metadata = await sharp(source, { failOn: "error" }).metadata();
        if (metadata.format !== "png" || !metadata.width || !metadata.height || metadata.width > 1200 || metadata.height > 1200) continue;
        images.push(await sharp(source).resize(600, 240, { fit: "contain", withoutEnlargement: true }).png().toBuffer());
      } catch {
        // A missing/corrupt optional profile image must never block signing.
      }
    }
    let image: Buffer | undefined;
    if (images.length === 1) image = images[0];
    if (images.length > 1) {
      image = await sharp({
        create: { width: 1200, height: 240, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } },
      }).composite([
        { input: images[0], left: 0, top: 0 },
        { input: images[1], left: 600, top: 0 },
      ]).png().toBuffer();
    }
    const actualType = resolveActualAppearanceType(config.appearanceType, Boolean(image));
    return {
      appearance_type: actualType,
      requested_appearance_type: config.appearanceType,
      layout: config.layout,
      label: config.customLabel || "ĐÃ KÝ SỐ",
      show_signer_name: config.showSignerName,
      signer_name: config.showSignerName ? (user.full_name || undefined) : undefined,
      signer_position: config.showPosition ? (user.position?.name || undefined) : undefined,
      show_signing_time: config.showSigningTime,
      show_issuer: config.showIssuer,
      ...(actualType !== "TEXT_ONLY" && actualType !== "INVISIBLE" && image
        ? { signature_image_data: `data:image/png;base64,${image.toString("base64")}` }
        : {}),
    };
  }

  private async expireSessions(where: { tenantId: number; signRequestId: number; initiatedBy?: number; signerId?: number }) {
    await prisma.usb_token_signing_sessions.updateMany({
      where: {
        tenant_id: where.tenantId,
        sign_request_id: where.signRequestId,
        ...(where.initiatedBy ? { initiated_by: where.initiatedBy } : {}),
        ...(where.signerId ? { signer_id: where.signerId } : {}),
        status: { in: ACTIVE_STATUSES },
        expires_at: { lt: new Date() },
      },
      data: { status: "expired", version: { increment: 1 } },
    });
  }
}

export const usbTokenSigningSessionService = new UsbTokenSigningSessionService();

export function toUsbTokenSessionDTO(session: {
  id: string; status: string; expires_at: Date; field_id: number; signer_id: number; appearance_manifest_sha256: string; created_at: Date; updated_at: Date; activated_at: Date | null; completed_at: Date | null; failed_at: Date | null; cancelled_at: Date | null; error_code: string | null; validation_status?: string | null; signing_time?: Date | null; result_version_id?: number | null; certificate_subject?: string | null; certificate_issuer?: string | null; certificate_fingerprint?: string | null;
}) {
  const short = (value?: string | null) => value ? `${value.slice(0, 12)}${value.length > 12 ? "…" : ""}` : null;
  return {
    id: session.id,
    status: session.status,
    field_id: session.field_id,
    signer_id: session.signer_id,
    appearance_manifest_sha256: session.appearance_manifest_sha256,
    expires_at: session.expires_at,
    created_at: session.created_at,
    updated_at: session.updated_at,
    activated_at: session.activated_at,
    completed_at: session.completed_at,
    failed_at: session.failed_at,
    cancelled_at: session.cancelled_at,
    error_code: session.error_code,
    validation_status: session.validation_status ?? null,
    signing_method: "usb_token",
    signing_time: session.signing_time ?? null,
    result_version_id: session.result_version_id ?? null,
    certificate_subject: session.certificate_subject?.slice(0, 200) ?? null,
    certificate_issuer: session.certificate_issuer?.slice(0, 200) ?? null,
    certificate_fingerprint: short(session.certificate_fingerprint),
  };
}
