import crypto from "node:crypto";
import { DocumentGenerationPurpose, DocumentGenerationStatus, FormInstanceStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { storageService } from "../../core/storage/storage.service";
import { DeliveryError } from "../outbox/deliveryError";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";

type CleanupPayload = {
  tenant_id?: number;
  generation_run_id?: number;
  storage_keys?: unknown;
  reason?: string;
};

const TERMINAL_CLEANUP_STATUSES = new Set<DocumentGenerationStatus>([
  DocumentGenerationStatus.RETRYABLE_FAILED,
  DocumentGenerationStatus.PERMANENT_FAILED,
  DocumentGenerationStatus.SUPERSEDED,
  DocumentGenerationStatus.CANCELLED,
]);

function generationPrefix(tenantId: number, generationKey: string) {
  return `storage/${tenantId}/document-generation/${generationKey}/`;
}

export function validateGenerationCleanupKeys(tenantId: number, generationKey: string, keys: unknown): string[] {
  if (!Array.isArray(keys) || !keys.length || !keys.every((key) => typeof key === "string")) throw new DeliveryError("Generation cleanup requires storage keys", false);
  const unique = [...new Set(keys as string[])];
  const prefix = generationPrefix(tenantId, generationKey);
  if (unique.length > 10 || unique.some((key) => !key.startsWith(prefix) || key.includes("..") || key.includes("\\"))) {
    throw new DeliveryError("Generation cleanup contains an unsafe storage key", false);
  }
  return unique;
}

function cleanupEvent(run: { id: number; tenant_id: number; generation_key: string; attempt_count: number; source_docx_key: string | null; output_pdf_key: string | null }, reason: string, storageKeys?: string[]) {
  const keys = storageKeys ?? [run.source_docx_key, run.output_pdf_key].filter((key): key is string => Boolean(key));
  if (!keys.length) return null;
  const storageKeyHash = crypto.createHash("sha256").update([...keys].sort().join("\0")).digest("hex").slice(0, 16);
  return {
    tenant_id: run.tenant_id,
    aggregate_type: "document_generation_run",
    aggregate_id: String(run.id),
    event_type: "DOCUMENT_GENERATION_CLEANUP_REQUESTED",
    payload: { tenant_id: run.tenant_id, generation_run_id: run.id, storage_keys: keys, reason },
    deduplication_key: `document-generation-cleanup:${run.id}:${run.attempt_count}:${reason}:${storageKeyHash}`,
  } satisfies Prisma.outbox_eventsUncheckedCreateInput;
}

export const documentGenerationCleanupService = {
  cleanupEvent,

  async process(eventTenantId: number | null, payload: CleanupPayload) {
    if (eventTenantId === null || payload.tenant_id !== eventTenantId || !payload.generation_run_id || typeof payload.reason !== "string") {
      throw new DeliveryError("Invalid generation cleanup event", false);
    }
    const run = await prisma.document_generation_runs.findFirst({ where: { id: payload.generation_run_id, tenant_id: eventTenantId } });
    if (!run) return;
    const keys = validateGenerationCleanupKeys(eventTenantId, run.generation_key, payload.storage_keys);
    const expiredPreview = run.purpose === DocumentGenerationPurpose.PREVIEW && run.expires_at !== null && run.expires_at <= new Date();
    const terminal = TERMINAL_CLEANUP_STATUSES.has(run.status);
    const previewRefresh = payload.reason === "PREVIEW_REFRESH" && run.purpose === DocumentGenerationPurpose.PREVIEW
      && keys.every((key) => key !== run.source_docx_key && key !== run.output_pdf_key);
    const detachedAttempt = keys.every((key) => key !== run.source_docx_key && key !== run.output_pdf_key);
    if (!terminal && !expiredPreview && !previewRefresh && !detachedAttempt) throw new DeliveryError("Generation cleanup cannot delete an active or official READY artifact", false);

    for (const key of keys) await storageService.delete(key);
    await prisma.$transaction(async (tx) => {
      const current = await tx.document_generation_runs.findFirst({ where: { id: run.id, tenant_id: eventTenantId } });
      if (!current) return;
      const stillExpiredPreview = current.purpose === DocumentGenerationPurpose.PREVIEW && current.expires_at !== null && current.expires_at <= new Date();
      const stillTerminal = TERMINAL_CLEANUP_STATUSES.has(current.status);
      const stillPreviewRefresh = payload.reason === "PREVIEW_REFRESH" && current.purpose === DocumentGenerationPurpose.PREVIEW
        && keys.every((key) => key !== current.source_docx_key && key !== current.output_pdf_key);
      const stillDetachedAttempt = keys.every((key) => key !== current.source_docx_key && key !== current.output_pdf_key);
      if (!stillTerminal && !stillExpiredPreview && !stillPreviewRefresh && !stillDetachedAttempt) throw new DeliveryError("Generation state changed before cleanup commit", true);
      await tx.document_generation_runs.update({
        where: { id: current.id },
        data: {
          ...(stillExpiredPreview && current.status === DocumentGenerationStatus.READY ? { status: DocumentGenerationStatus.CANCELLED, completed_at: new Date() } : {}),
          ...(current.source_docx_key && keys.includes(current.source_docx_key) ? { source_docx_key: null } : {}),
          ...(current.output_pdf_key && keys.includes(current.output_pdf_key) ? { output_pdf_key: null, output_pdf_sha256: null, output_size: null, output_mime_type: null, output_page_count: null } : {}),
        },
      });
      await dynamicFormAuditService.record(tx, { tenantId: eventTenantId, aggregateType: "document_generation_run", aggregateId: current.id, event: "document.generation_cleaned", metadata: { reason: payload.reason, storage_key_count: keys.length } });
    });
  },

  async enqueueDueReconciliation(limit = 100) {
    const now = new Date();
    const [cleanupRuns, staleRuns, readyOfficialRuns] = await Promise.all([
      prisma.document_generation_runs.findMany({
        where: {
          OR: [
            { purpose: DocumentGenerationPurpose.PREVIEW, status: DocumentGenerationStatus.READY, expires_at: { lte: now } },
            { status: { in: [DocumentGenerationStatus.RETRYABLE_FAILED, DocumentGenerationStatus.PERMANENT_FAILED, DocumentGenerationStatus.SUPERSEDED, DocumentGenerationStatus.CANCELLED] }, OR: [{ source_docx_key: { not: null } }, { output_pdf_key: { not: null } }] },
          ],
        },
        take: limit,
        orderBy: { created_at: "asc" },
      }),
      prisma.document_generation_runs.findMany({ where: { status: DocumentGenerationStatus.PROCESSING, lease_expires_at: { lt: now } }, take: limit, orderBy: { lease_expires_at: "asc" } }),
      prisma.document_generation_runs.findMany({
        where: { purpose: DocumentGenerationPurpose.OFFICIAL, status: DocumentGenerationStatus.READY, form_instance: { status: { in: [FormInstanceStatus.GENERATION_PENDING, FormInstanceStatus.GENERATING, FormInstanceStatus.GENERATION_FAILED] } } },
        include: { form_instance: { select: { id: true, data_hash: true, status: true } } },
        take: limit,
        orderBy: { completed_at: "asc" },
      }),
    ]);

    const events: Prisma.outbox_eventsUncheckedCreateInput[] = [];
    for (const run of cleanupRuns) {
      const event = cleanupEvent(run, run.purpose === DocumentGenerationPurpose.PREVIEW && run.status === DocumentGenerationStatus.READY ? "PREVIEW_EXPIRED" : `TERMINAL_${run.status}`);
      if (event) events.push(event);
    }
    for (const run of staleRuns) {
      events.push({
        tenant_id: run.tenant_id,
        aggregate_type: "document_generation_run",
        aggregate_id: String(run.id),
        event_type: "DOCUMENT_GENERATION_REQUESTED",
        payload: { tenant_id: run.tenant_id, form_instance_id: run.form_instance_id, generation_run_id: run.id, template_version_id: run.template_version_id, purpose: run.purpose, expected_canonical_data_hash: run.input_canonical_hash, expected_template_hash: run.template_hash, expected_converter_profile_hash: run.converter_profile_hash },
        deduplication_key: `document-generation-reconcile:${run.id}:${run.lease_expires_at?.getTime() ?? 0}`,
      });
    }
    if (events.length) await prisma.outbox_events.createMany({ data: events, skipDuplicates: true });

    let recovered = 0;
    for (const run of readyOfficialRuns) {
      await prisma.$transaction(async (tx) => {
        if (run.form_instance.data_hash !== run.input_canonical_hash) {
          const changed = await tx.document_generation_runs.updateMany({ where: { id: run.id, tenant_id: run.tenant_id, status: DocumentGenerationStatus.READY }, data: { status: DocumentGenerationStatus.SUPERSEDED } });
          if (changed.count) {
            const event = cleanupEvent(run, "READY_DATA_HASH_MISMATCH");
            if (event) await tx.outbox_events.createMany({ data: [event], skipDuplicates: true });
          }
          return;
        }
        const changed = await tx.form_instances.updateMany({ where: { id: run.form_instance.id, tenant_id: run.tenant_id, status: { in: [FormInstanceStatus.GENERATION_PENDING, FormInstanceStatus.GENERATING, FormInstanceStatus.GENERATION_FAILED] }, data_hash: run.input_canonical_hash }, data: { status: FormInstanceStatus.READY } });
        if (changed.count) {
          recovered += 1;
          await dynamicFormAuditService.record(tx, { tenantId: run.tenant_id, aggregateType: "form_instance", aggregateId: run.form_instance.id, event: "document.generation_reconciled", afterHash: run.output_pdf_sha256, metadata: { generation_run_id: run.id } });
        }
      });
    }
    return { cleanup_events: cleanupRuns.length, stale_events: staleRuns.length, recovered_instances: recovered };
  },
};
