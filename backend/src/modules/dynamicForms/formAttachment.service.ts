import crypto from "node:crypto";
import { FormAttachmentCopyPolicy, FormAttachmentScanStatus, FormInstanceStatus } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { readStoredFile } from "../../core/storage/fileStorage";
import { storageService } from "../../core/storage/storage.service";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const ALLOWED_MIME = new Set(["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "image/png", "image/jpeg", "text/plain", "text/csv"]);

function decodeBase64(value: string) {
  const compact = value.replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) throw ApiError.badRequest("Attachment base64 is invalid", "FORM_ATTACHMENT_INVALID");
  const bytes = Buffer.from(compact, "base64");
  if (!bytes.length || bytes.length > MAX_ATTACHMENT_BYTES || bytes.toString("base64").replace(/=+$/, "") !== compact.replace(/=+$/, "")) throw ApiError.badRequest("Attachment size or base64 is invalid", "FORM_ATTACHMENT_INVALID");
  return bytes;
}

function cleanName(value: string) {
  const name = value.trim().replace(/[\\/\r\n\t]/g, "_");
  if (!name || name.length > 200 || name.includes("\0")) throw ApiError.badRequest("Attachment file name is invalid", "FORM_ATTACHMENT_INVALID");
  return name;
}

function verifyMagic(bytes: Buffer, mime: string) {
  const prefix = bytes.subarray(0, 8);
  if (mime === "application/pdf" && !prefix.subarray(0, 5).equals(Buffer.from("%PDF-"))) return false;
  if (["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"].includes(mime) && !(prefix[0] === 0x50 && prefix[1] === 0x4b)) return false;
  if (mime === "image/png" && !prefix.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return false;
  if (mime === "image/jpeg" && !(prefix[0] === 0xff && prefix[1] === 0xd8 && prefix[2] === 0xff)) return false;
  if (["text/plain", "text/csv"].includes(mime) && (bytes.includes(0) || bytes.subarray(0, 2).equals(Buffer.from("MZ")))) return false;
  return true;
}

export function inspectFormAttachment(input: { fileName: string; mimeType: string; base64: string }) {
  if (!ALLOWED_MIME.has(input.mimeType)) throw ApiError.badRequest("Attachment MIME type is not allowed", "FORM_ATTACHMENT_MIME_REJECTED");
  const bytes = decodeBase64(input.base64); const fileName = cleanName(input.fileName);
  if (!verifyMagic(bytes, input.mimeType)) throw ApiError.badRequest("Attachment content does not match its declared MIME type", "FORM_ATTACHMENT_SCAN_REJECTED");
  return { bytes, fileName, sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
}

async function requireEditable(tenantId: number, instanceId: number, actorId: number) {
  const instance = await prisma.form_instances.findFirst({ where: { id: instanceId, tenant_id: tenantId, owner_id: actorId }, include: { form_schema_version: true } });
  if (!instance) throw ApiError.notFound("Form Instance not found", "FORM_INSTANCE_NOT_FOUND");
  if (instance.status !== FormInstanceStatus.DRAFT) throw ApiError.conflict("Attachments can only change on a Draft Form Instance", "FORM_INSTANCE_IMMUTABLE");
  return instance;
}

export const formAttachmentService = {
  async list(tenantId: number, instanceId: number, actorId: number) {
    const instance = await prisma.form_instances.findFirst({ where: { id: instanceId, tenant_id: tenantId, owner_id: actorId }, select: { id: true } });
    if (!instance) throw ApiError.notFound("Form Instance not found", "FORM_INSTANCE_NOT_FOUND");
    return prisma.form_instance_attachments.findMany({ where: { tenant_id: tenantId, form_instance_id: instanceId, withdrawn_at: null }, orderBy: { created_at: "asc" } });
  },

  async upload(input: { tenantId: number; instanceId: number; actorId: number; fieldKey?: string; fileName: string; mimeType: string; base64: string; copyPolicy: FormAttachmentCopyPolicy }) {
    const instance = await requireEditable(input.tenantId, input.instanceId, input.actorId);
    const inspected = inspectFormAttachment(input); const { bytes, fileName } = inspected;
    const scanStatus = FormAttachmentScanStatus.CLEAN;
    if (input.fieldKey) {
      const schema = instance.form_schema_version.compiled_schema_json as { field_catalog?: Array<{ key: string; type: string }> };
      const field = schema?.field_catalog?.find((candidate) => candidate.key === input.fieldKey);
      if (!field || field.type !== "FILE") throw ApiError.badRequest("Attachment field key is not a FILE field in the pinned schema", "FORM_ATTACHMENT_FIELD_INVALID");
    }
    const sha256 = inspected.sha256;
    const storageKey = `storage/${input.tenantId}/form-attachments/${input.instanceId}/${sha256}/${crypto.randomUUID()}`;
    await storageService.put({ key: storageKey, body: bytes, contentType: input.mimeType });
    const readBack = await readStoredFile(storageService, storageKey).catch(() => Buffer.alloc(0));
    if (readBack.length !== bytes.length || crypto.createHash("sha256").update(readBack).digest("hex") !== sha256) { await storageService.delete(storageKey).catch(() => undefined); throw ApiError.internal("Attachment storage verification failed", "FORM_ATTACHMENT_STORAGE_FAILED"); }
    try {
      return await prisma.$transaction(async (tx) => {
        const current = await tx.form_instances.findFirst({ where: { id: input.instanceId, tenant_id: input.tenantId, owner_id: input.actorId, status: FormInstanceStatus.DRAFT }, select: { id: true } });
        if (!current) throw ApiError.conflict("Form Instance changed during attachment upload", "FORM_INSTANCE_IMMUTABLE");
        const attachment = await tx.form_instance_attachments.create({ data: { tenant_id: input.tenantId, form_instance_id: input.instanceId, field_key: input.fieldKey ?? null, storage_key: storageKey, file_name: fileName, mime_type: input.mimeType, size_bytes: bytes.length, sha256, scan_status: scanStatus, copy_policy: input.copyPolicy, created_by: input.actorId } });
        await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "form_instance_attachment", aggregateId: attachment.id, event: "form_instance.attachment_uploaded", actorId: input.actorId, afterHash: sha256, metadata: { form_instance_id: input.instanceId, field_key: input.fieldKey ?? null, copy_policy: input.copyPolicy, scan_status: scanStatus } });
        return attachment;
      });
    } catch (error) { await storageService.delete(storageKey).catch(() => undefined); throw error; }
  },

  async withdraw(tenantId: number, instanceId: number, attachmentId: number, actorId: number) {
    await requireEditable(tenantId, instanceId, actorId);
    return prisma.$transaction(async (tx) => {
      // A guarded write also invalidates an official-generation transaction that
      // already read the old attachment set at serializable isolation.
      const draft = await tx.form_instances.updateMany({
        where: { id: instanceId, tenant_id: tenantId, owner_id: actorId, status: FormInstanceStatus.DRAFT },
        data: { status: FormInstanceStatus.DRAFT },
      });
      if (draft.count !== 1) throw ApiError.conflict("Attachments can only change on a Draft Form Instance", "FORM_INSTANCE_IMMUTABLE");
      const attachment = await tx.form_instance_attachments.findFirst({ where: { id: attachmentId, tenant_id: tenantId, form_instance_id: instanceId, withdrawn_at: null } });
      if (!attachment) throw ApiError.notFound("Attachment not found", "FORM_ATTACHMENT_NOT_FOUND");
      await tx.form_instance_attachments.update({ where: { id: attachment.id }, data: { withdrawn_at: new Date() } });
      await dynamicFormAuditService.record(tx, { tenantId, aggregateType: "form_instance_attachment", aggregateId: attachment.id, event: "form_instance.attachment_withdrawn", actorId, beforeHash: attachment.sha256, metadata: { form_instance_id: instanceId } });
      const shared = await tx.form_instance_attachments.count({ where: { tenant_id: tenantId, storage_key: attachment.storage_key, id: { not: attachment.id }, withdrawn_at: null } });
      if (shared === 0) await tx.outbox_events.create({ data: { tenant_id: tenantId, aggregate_type: "form_instance_attachment", aggregate_id: String(attachment.id), event_type: "DOCUMENT_STORAGE_DELETE_REQUESTED", payload: { document_id: instanceId, storage_keys: [attachment.storage_key] }, deduplication_key: `form-attachment-delete:${attachment.id}` } });
      return { withdrawn: true };
    });
  },
};
