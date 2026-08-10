import crypto from "node:crypto";
import { Request, Response } from "express";
import Busboy from "busboy";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { storageService } from "../../core/storage/storage.service";
import { auditService } from "../audit/audit.service";

const AGENT_TTL_MS = 5 * 60 * 1000;
const MAX_PDF_BYTES = 25 * 1024 * 1024;
const FAILURE_CODES = new Set(["TOKEN_NOT_FOUND", "TOKEN_REMOVED", "MIDDLEWARE_NOT_FOUND", "MIDDLEWARE_TIMEOUT", "CERTIFICATE_NOT_FOUND", "CERTIFICATE_INVALID", "CERTIFICATE_EXPIRED", "CERTIFICATE_NOT_YET_VALID", "PRIVATE_KEY_NOT_FOUND", "PRIVATE_KEY_UNAVAILABLE", "PRIVATE_KEY_OPERATION_FAILED", "KEY_USAGE_INVALID", "DEVELOPMENT_CERTIFICATE_BLOCKED", "PROVIDER_UNAVAILABLE", "PIN_CANCELLED", "PIN_INVALID", "TOKEN_LOCKED", "DOWNLOAD_FAILED", "SOURCE_HASH_MISMATCH", "SOURCE_SIZE_MISMATCH", "SOURCE_INVALID_PDF", "SIGNING_FAILED", "LOCAL_VALIDATION_FAILED", "SIGNATURE_INVALID", "CERTIFICATE_MISMATCH", "BYTE_RANGE_INVALID", "FIELD_MISMATCH", "PREVIOUS_SIGNATURE_INVALID", "UPLOAD_FAILED", "USER_CANCELLED", "SESSION_EXPIRED", "PROTOCOL_ERROR"]);
const EXPLICIT_RETRY_CODES = new Set(["TOKEN_NOT_FOUND", "TOKEN_REMOVED", "CERTIFICATE_NOT_FOUND", "PRIVATE_KEY_NOT_FOUND", "PRIVATE_KEY_UNAVAILABLE", "PIN_CANCELLED", "PIN_INVALID", "MIDDLEWARE_NOT_FOUND", "MIDDLEWARE_TIMEOUT", "PROVIDER_UNAVAILABLE"]);
export const isExplicitAgentRetryCode = (code: string) => EXPLICIT_RETRY_CODES.has(code);

function sha256(value: Uint8Array | string) { return crypto.createHash("sha256").update(value).digest("hex"); }
function safeEqual(left: string, right: string) {
  const a = Buffer.from(left, "hex"); const b = Buffer.from(right, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function bearer(req: Request) {
  const value = req.header("authorization");
  if (!value?.startsWith("Bearer ") || value.length > 512) throw ApiError.unauthorized("Agent token is required", "AGENT_TOKEN_REQUIRED");
  return value.slice(7);
}
function id(req: Request) {
  const value = String(req.params.sessionId || "");
  if (!/^[a-z0-9]{20,40}$/i.test(value)) throw ApiError.notFound("Signing session not found", "USB_TOKEN_SESSION_NOT_FOUND");
  return value;
}
function stringHeader(req: Request, name: string, max: number) {
  const value = req.header(name);
  if (!value || value.length > max) throw ApiError.badRequest(`Missing or invalid ${name}`, "AGENT_UPLOAD_INVALID");
  return value;
}
function decodedHeader(req: Request, name: string, maxBytes: number) { const raw = req.header(name); if (!raw) return undefined; if (raw.length > maxBytes * 2 || !/^[A-Za-z0-9+/]*={0,2}$/.test(raw)) throw ApiError.badRequest(`Invalid ${name}`, "AGENT_UPLOAD_INVALID"); const value = Buffer.from(raw, "base64").toString("utf8").replace(/[\r\n\t]/g, " ").trim(); return value.slice(0, maxBytes); }

export class UsbTokenAgentController {
  activate = async (req: Request, res: Response) => {
    const sessionId = id(req);
    const activationToken = typeof req.body?.activation_token === "string" ? req.body.activation_token : "";
    if (!/^[A-Za-z0-9_-]{40,96}$/.test(activationToken)) throw ApiError.unauthorized("Activation denied", "ACTIVATION_DENIED");
    const now = new Date(); const token = crypto.randomBytes(32).toString("base64url");
    const updated = await prisma.usb_token_signing_sessions.updateMany({
      where: { id: sessionId, status: "issued", expires_at: { gt: now }, activated_at: null, activation_token_hash: sha256(activationToken) },
      data: { status: "activated", activated_at: now, activation_token_hash: sha256(crypto.randomBytes(32)), agent_token_hash: sha256(token), agent_token_expires_at: new Date(Math.min(now.getTime() + AGENT_TTL_MS, now.getTime() + 10 * 60 * 1000)), version: { increment: 1 } },
    });
    if (updated.count !== 1) throw ApiError.unauthorized("Activation denied", "ACTIVATION_DENIED");
    res.set("Cache-Control", "no-store").json({ success: true, data: { agent_token: token, expires_in_seconds: AGENT_TTL_MS / 1000, protocol_version: "1" } });
  };

  // The authenticated E-Office user already created this high-entropy,
  // tenant/user/task-bound session. The loopback command carries only that
  // reference; the Agent exchanges it once for its short-lived bearer token.
  activateBackground = async (req: Request, res: Response) => {
    const sessionId = id(req);
    const now = new Date(); const token = crypto.randomBytes(32).toString("base64url");
    const updated = await prisma.usb_token_signing_sessions.updateMany({
      where: { id: sessionId, status: "issued", expires_at: { gt: now }, activated_at: null },
      data: { status: "activated", activated_at: now, activation_token_hash: sha256(crypto.randomBytes(32)), agent_token_hash: sha256(token), agent_token_expires_at: new Date(Math.min(now.getTime() + AGENT_TTL_MS, now.getTime() + 10 * 60 * 1000)), version: { increment: 1 } },
    });
    if (updated.count !== 1) throw ApiError.unauthorized("Background activation denied", "ACTIVATION_DENIED");
    res.set("Cache-Control", "no-store").json({ success: true, data: { agent_token: token, expires_in_seconds: AGENT_TTL_MS / 1000, protocol_version: "1" } });
  };

  private async session(req: Request) {
    const sessionId = id(req); const tokenHash = sha256(bearer(req)); const now = new Date();
    const session = await prisma.usb_token_signing_sessions.findUnique({ where: { id: sessionId }, include: { document: true, signer: true } });
    if (!session || !session.agent_token_hash || !session.agent_token_expires_at || session.agent_token_expires_at <= now || session.expires_at <= now || !["activated", "uploading", "result_received"].includes(session.status) || !safeEqual(session.agent_token_hash, tokenHash)) {
      throw ApiError.unauthorized("Agent session is invalid or expired", "AGENT_TOKEN_INVALID");
    }
    return session;
  }

  manifest = async (req: Request, res: Response) => {
    const session = await this.session(req); const manifest = session.appearance_manifest as Record<string, unknown>;
    const field = manifest.field as Record<string, unknown>; const appearance = manifest.appearance as Record<string, unknown>;
    const signatureMetadata = manifest.signature_metadata as Record<string, unknown> | undefined;
    res.set("Cache-Control", "no-store").json({ success: true, data: {
      sessionId: session.id, documentId: session.document_id, documentName: session.document.original_file_name || session.document.title || "document.pdf",
      sourceSha256: session.source_sha256, sourceSizeBytes: session.source_size_bytes, expiresAt: session.expires_at,
      field: { fieldId: field.id, pageNumber: field.page_number, x: field.x_pct, y: field.y_pct, width: field.width_pct, height: field.height_pct, pageWidth: field.page_width_pt, pageHeight: field.page_height_pt, pageRotation: field.page_rotation, coordinateSystem: manifest.coordinate_system },
      appearance, signatureMetadata: signatureMetadata || {}, expectedSigner: { name: session.signer.name || null, role: session.signer.role || null }, protocolVersion: "1",
    } });
  };

  source = async (req: Request, res: Response) => {
    const session = await this.session(req);
    if (session.source_size_bytes > MAX_PDF_BYTES) throw ApiError.badRequest("Source PDF exceeds agent limit", "PDF_TOO_LARGE");
    const stream = await storageService.get(session.source_storage_key);
    res.status(200).set({ "Content-Type": "application/pdf", "Content-Length": String(session.source_size_bytes), "X-Content-SHA256": session.source_sha256, "Cache-Control": "no-store" });
    req.on("aborted", () => stream.destroy()); res.on("close", () => { if (!res.writableEnded) stream.destroy(); }); stream.pipe(res);
  };

  result = async (req: Request, res: Response) => {
    const session = await this.session(req);
    if (!req.is("multipart/form-data")) throw ApiError.badRequest("multipart/form-data is required", "AGENT_UPLOAD_INVALID");
    if (req.header("x-protocol-version") !== "1") throw ApiError.badRequest("Unsupported Agent protocol", "AGENT_PROTOCOL_UNSUPPORTED");
    const claimedSource = stringHeader(req, "x-source-sha256", 64).toLowerCase(); const claimedResult = stringHeader(req, "x-result-sha256", 64).toLowerCase(); const claimedSize = Number(stringHeader(req, "x-result-size", 16));
    if (!/^[a-f0-9]{64}$/.test(claimedSource) || !/^[a-f0-9]{64}$/.test(claimedResult) || claimedSource !== session.source_sha256) throw ApiError.badRequest("Hash metadata is invalid", "AGENT_UPLOAD_INVALID");
    const bytes = await this.readPdf(req);
    const resultHash = sha256(bytes);
    if (resultHash !== claimedResult) throw ApiError.badRequest("Result hash mismatch", "RESULT_HASH_MISMATCH");
    if (!Number.isSafeInteger(claimedSize) || claimedSize !== bytes.length) throw ApiError.badRequest("Result size mismatch", "RESULT_SIZE_MISMATCH");
    if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw ApiError.badRequest("Uploaded result is not a PDF", "RESULT_PDF_REQUIRED");
    if (session.status === "result_received") {
      if (session.result_sha256 === resultHash && session.result_size_bytes === bytes.length) return res.json({ success: true, data: { status: "result_received", idempotent: true } });
      throw ApiError.conflict("A different result already exists", "RESULT_ALREADY_RECEIVED");
    }
    const key = `storage/tenants/${session.tenant_id}/usb-token-results/${session.id}/${resultHash}.pdf`;
    await storageService.put({ key, body: bytes, contentType: "application/pdf" });
    const saved = await prisma.usb_token_signing_sessions.updateMany({ where: { id: session.id, status: { in: ["activated", "uploading"] }, version: session.version }, data: { status: "result_received", result_storage_key: key, result_sha256: resultHash, result_size_bytes: bytes.length, result_received_at: new Date(), certificate_subject: decodedHeader(req, "x-certificate-subject-b64", 500), certificate_issuer: decodedHeader(req, "x-certificate-issuer-b64", 500), certificate_serial: req.header("x-certificate-serial")?.slice(0, 256), certificate_fingerprint: req.header("x-certificate-fingerprint")?.slice(0, 128), version: { increment: 1 } } });
    if (saved.count !== 1) throw ApiError.conflict("Signing session changed during upload", "SESSION_CONCURRENT_UPDATE");
    await auditService.record({ tenantId: session.tenant_id, documentId: session.document_id, userId: session.initiated_by, event: "usb_token.result_received", ip: req.ip, ua: req.get("user-agent") });
    res.status(201).json({ success: true, data: { status: "result_received", resultSha256: resultHash, resultSizeBytes: bytes.length } });
  };

  fail = async (req: Request, res: Response) => {
    const session = await this.session(req); const code = typeof req.body?.code === "string" ? req.body.code : "";
    if (session.status === "result_received") throw ApiError.conflict("A valid result has already been received", "RESULT_ALREADY_RECEIVED");
    const message = typeof req.body?.message === "string" ? req.body.message.replace(/[\r\n\t]/g, " ").trim().slice(0, 500) : undefined;
    if (!FAILURE_CODES.has(code)) throw ApiError.badRequest("Unknown agent failure code", "AGENT_FAILURE_INVALID");
    const retryable = isExplicitAgentRetryCode(code);
    await prisma.usb_token_signing_sessions.update({
      where: { id: session.id },
      data: retryable
        ? {
            status: "issued", activated_at: null, agent_token_hash: null, agent_token_expires_at: null,
            activation_token_hash: sha256(crypto.randomBytes(32)),
            error_code: code, error_message: message, attempt_count: { increment: 1 }, version: { increment: 1 },
          }
        : { status: "failed", failed_at: new Date(), error_code: code, error_message: message, attempt_count: { increment: 1 }, version: { increment: 1 } },
    });
    res.json({ success: true, data: { status: retryable ? "issued" : "failed", retryable } });
  };

  private readPdf(req: Request): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = []; let size = 0; let fileSeen = false; let done = false;
      const fail = (error: Error) => { if (!done) { done = true; reject(error); } };
      const busboy = Busboy({ headers: req.headers, limits: { files: 1, fileSize: MAX_PDF_BYTES, fields: 0 } });
      busboy.on("file", (name, file, info) => {
        if (name !== "signedPdf" || info.mimeType !== "application/pdf" || fileSeen) { file.resume(); return fail(ApiError.badRequest("Invalid signed PDF part", "AGENT_UPLOAD_INVALID")); }
        fileSeen = true; file.on("data", (chunk: Buffer) => { size += chunk.length; if (size <= MAX_PDF_BYTES) chunks.push(chunk); }); file.on("limit", () => fail(ApiError.badRequest("PDF exceeds upload limit", "PDF_TOO_LARGE")));
      });
      busboy.on("error", fail); busboy.on("finish", () => { if (!done) { done = true; if (!fileSeen) return reject(ApiError.badRequest("signedPdf part is required", "AGENT_UPLOAD_INVALID")); resolve(Buffer.concat(chunks, size)); } }); req.pipe(busboy);
    });
  }
}

export const usbTokenAgentController = new UsbTokenAgentController();
