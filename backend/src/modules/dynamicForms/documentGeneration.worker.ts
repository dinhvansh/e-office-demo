import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import { degrees, PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { DocumentGenerationPurpose, DocumentGenerationStatus, FormInstanceStatus } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { storageService } from "../../core/storage/storage.service";
import { readStoredFile } from "../../core/storage/fileStorage";
import { DeliveryError } from "../outbox/deliveryError";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";
import { documentGenerationCleanupService } from "./documentGenerationCleanup.service";

const LEASE_MS = 5 * 60 * 1000;
const CONVERSION_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_BYTES = 50 * 1024 * 1024;

type GenerationEvent = { tenant_id?: number; form_instance_id?: number; generation_run_id?: number; template_version_id?: number; purpose?: string; expected_canonical_data_hash?: string; expected_template_hash?: string; expected_converter_profile_hash?: string };

function deepMerge(left: unknown, right: unknown): unknown {
  if (!left || !right || Array.isArray(left) || Array.isArray(right) || typeof left !== "object" || typeof right !== "object") return right ?? left;
  const output: Record<string, unknown> = { ...(left as Record<string, unknown>) };
  for (const [key, value] of Object.entries(right as Record<string, unknown>)) output[key] = key in output ? deepMerge(output[key], value) : value;
  return output;
}

export function templateData(snapshot: unknown) {
  const zones = snapshot as { user_input?: unknown; computed?: unknown; references?: unknown; system_context?: Record<string, unknown> };
  let data = deepMerge(zones.user_input ?? {}, zones.computed ?? {});
  data = deepMerge(data, zones.references ?? {});
  const context = zones.system_context ?? {};
  return deepMerge(data, {
    system: context.system ?? {}, creator: context.creator ?? {}, document: context.document ?? {},
  }) as Record<string, unknown>;
}

function withDottedKeys(data: Record<string, unknown>) {
  const output: Record<string, unknown> = { ...data };
  const visit = (value: unknown, prefix: string) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      const pathKey = prefix ? `${prefix}.${key}` : key;
      output[pathKey] = child;
      visit(child, pathKey);
    }
  };
  visit(data, "");
  return output;
}

export function mergeDocx(source: Buffer, data: Record<string, unknown>) {
  try {
    const template = new Docxtemplater(new PizZip(source), {
      paragraphLoop: true, linebreaks: true, nullGetter: () => "", errorLogging: false,
      delimiters: { start: "{{", end: "}}" },
    });
    template.render(withDottedKeys(data));
    return template.getZip().generate({ type: "nodebuffer", compression: "DEFLATE" }) as Buffer;
  } catch (error) {
    throw new DeliveryError(error instanceof Error ? `DOCX merge failed: ${error.message.slice(0, 200)}` : "DOCX merge failed", false);
  }
}

async function convertWithLibreOffice(docx: Buffer) {
  const temp = await mkdtemp(path.join(os.tmpdir(), "eoffice-docx-"));
  const sourcePath = path.join(temp, "source.docx");
  const profilePath = path.join(temp, "profile");
  try {
    await writeFile(sourcePath, docx, { flag: "wx" });
    await new Promise<void>((resolve, reject) => {
      const child = spawn(env.LIBREOFFICE_BIN, [
        "--headless", "--nologo", "--nodefault", "--nolockcheck", "--norestore",
        `-env:UserInstallation=${pathToFileURL(profilePath).href}`,
        "--convert-to", "pdf", "--outdir", temp, sourcePath,
      ], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
      let stderr = "";
      child.stderr.on("data", (chunk) => { stderr = `${stderr}${String(chunk)}`.slice(-2_000); });
      const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new DeliveryError("DOCX conversion timed out", true)); }, CONVERSION_TIMEOUT_MS);
      child.once("error", (error) => { clearTimeout(timer); reject(new DeliveryError(`DOCX converter unavailable: ${error.message}`, true)); });
      child.once("exit", (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new DeliveryError(`DOCX conversion failed (${code}): ${stderr.slice(0, 500)}`, true)); });
    });
    return await readFile(path.join(temp, "source.pdf"));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function watermarkPreview(bytes: Buffer) {
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: false });
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (const page of pdf.getPages()) {
    const { width, height } = page.getSize();
    page.drawText("E-OFFICE PREVIEW", { x: width * 0.12, y: height * 0.48, size: Math.max(28, width / 14), font, color: rgb(0.75, 0.75, 0.75), opacity: 0.35, rotate: degrees(35) });
  }
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

async function verifiedPdf(bytes: Buffer) {
  if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-")) || bytes.length === 0 || bytes.length > MAX_OUTPUT_BYTES) throw new DeliveryError("Converter output is not an allowed PDF", false);
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: false });
  const pages = pdf.getPageCount();
  if (pages < 1) throw new DeliveryError("Converter output has no pages", false);
  return { pageCount: pages, sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
}

export async function renderWatermarkedPreview(sourceDocx: Buffer, canonicalSnapshot: unknown) {
  const merged = mergeDocx(sourceDocx, templateData(canonicalSnapshot));
  const converted = await convertWithLibreOffice(merged);
  const bytes = await watermarkPreview(converted);
  const verification = await verifiedPdf(bytes);
  return { bytes, ...verification };
}

function activeLease(tenantId: number, runId: number, owner: string) {
  return {
    id: runId, tenant_id: tenantId, lease_owner: owner,
    status: DocumentGenerationStatus.PROCESSING, lease_expires_at: { gt: new Date() },
  };
}

function requireLease(result: { count: number }) {
  if (result.count !== 1) throw new DeliveryError("Generation lease no longer active", true);
}

export const documentGenerationWorker = {
  async process(eventTenantId: number | null, payload: GenerationEvent) {
    if (eventTenantId === null || payload.tenant_id !== eventTenantId || !payload.generation_run_id || !payload.form_instance_id || !payload.template_version_id) throw new DeliveryError("Invalid document generation event", false);
    const workerId = crypto.randomUUID();
    const now = new Date();
    const claimed = await prisma.document_generation_runs.updateMany({
      where: {
        id: payload.generation_run_id, tenant_id: eventTenantId,
        OR: [
          { status: { in: [DocumentGenerationStatus.PENDING, DocumentGenerationStatus.RETRYABLE_FAILED] } },
          { status: DocumentGenerationStatus.PROCESSING, lease_expires_at: { lt: now } },
        ],
      },
      data: { status: DocumentGenerationStatus.PROCESSING, lease_owner: workerId, lease_expires_at: new Date(now.getTime() + LEASE_MS), started_at: now, attempt_count: { increment: 1 }, last_error_code: null, last_error_message_sanitized: null },
    });
    if (claimed.count !== 1) {
      const existing = await prisma.document_generation_runs.findFirst({ where: { id: payload.generation_run_id, tenant_id: eventTenantId }, select: { status: true } });
      if (existing?.status === DocumentGenerationStatus.READY || existing?.status === DocumentGenerationStatus.SUPERSEDED) return;
      throw new DeliveryError("Generation run is not claimable", true);
    }
    const run = await prisma.document_generation_runs.findFirst({
      where: activeLease(eventTenantId, payload.generation_run_id, workerId),
      include: { form_instance: true, template_version: true },
    });
    if (!run) throw new DeliveryError("Generation lease no longer active", true);
    if (run.form_instance_id !== payload.form_instance_id || run.template_version_id !== payload.template_version_id
      || run.input_canonical_hash !== payload.expected_canonical_data_hash || run.template_hash !== payload.expected_template_hash
      || run.converter_profile_hash !== payload.expected_converter_profile_hash || run.purpose !== payload.purpose) {
      await this.fail(eventTenantId, workerId, payload.generation_run_id, "GENERATION_EVENT_MISMATCH", "Generation event does not match the pinned run", false);
      throw new DeliveryError("Generation event does not match the pinned run", false);
    }
    if (run.form_instance.data_hash !== run.input_canonical_hash) {
      requireLease(await prisma.document_generation_runs.updateMany({ where: activeLease(eventTenantId, run.id, workerId), data: { status: DocumentGenerationStatus.SUPERSEDED, lease_owner: null, lease_expires_at: null, completed_at: new Date() } }));
      return;
    }
    const attemptSegment = `attempt-${run.attempt_count}-${run.started_at?.getTime() ?? now.getTime()}`;
    const sourceKey = `storage/${eventTenantId}/document-generation/${run.generation_key}/${attemptSegment}/source.docx`;
    const outputKey = `storage/${eventTenantId}/document-generation/${run.generation_key}/${attemptSegment}/${run.purpose.toLowerCase()}.pdf`;
    const previousKeys = [run.source_docx_key, run.output_pdf_key].filter((key): key is string => Boolean(key) && key !== sourceKey && key !== outputKey);
    await prisma.$transaction(async (tx) => {
      const planned = await tx.document_generation_runs.updateMany({ where: activeLease(eventTenantId, run.id, workerId), data: { source_docx_key: sourceKey, output_pdf_key: outputKey, output_pdf_sha256: null, output_size: null, output_mime_type: null, output_page_count: null } });
      if (planned.count !== 1) throw new DeliveryError("Generation lease changed before storage planning", true);
      const staleCleanup = documentGenerationCleanupService.cleanupEvent(run, "STALE_ATTEMPT_REPLACED", previousKeys);
      if (staleCleanup) await tx.outbox_events.createMany({ data: [staleCleanup], skipDuplicates: true });
    });
    const createdStorageKeys = [sourceKey, outputKey];
    try {
      const source = await readStoredFile(storageService, run.template_version.source_storage_key);
      if (crypto.createHash("sha256").update(source).digest("hex") !== run.template_hash) throw new DeliveryError("Pinned DOCX source hash mismatch", false);
      const merged = mergeDocx(source, templateData(run.form_instance.canonical_data_json));
      await storageService.put({ key: sourceKey, body: merged, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
      let output = await convertWithLibreOffice(merged);
      if (run.purpose === DocumentGenerationPurpose.PREVIEW) output = await watermarkPreview(output);
      const verification = await verifiedPdf(output);
      await storageService.put({ key: outputKey, body: output, contentType: "application/pdf" });
      const readBack = await readStoredFile(storageService, outputKey);
      const readBackVerification = await verifiedPdf(readBack);
      if (readBack.length !== output.length || readBackVerification.sha256 !== verification.sha256) throw new DeliveryError("Generated PDF storage verification failed", true);
      await prisma.$transaction(async (tx) => {
        const current = await tx.form_instances.findFirst({ where: { id: run.form_instance_id, tenant_id: eventTenantId }, select: { data_hash: true } });
        if (!current || current.data_hash !== run.input_canonical_hash) {
          requireLease(await tx.document_generation_runs.updateMany({ where: activeLease(eventTenantId, run.id, workerId), data: { status: DocumentGenerationStatus.SUPERSEDED, lease_owner: null, lease_expires_at: null, completed_at: new Date() } }));
          const cleanup = documentGenerationCleanupService.cleanupEvent(run, "SUPERSEDED_AFTER_CONVERSION", createdStorageKeys);
          if (cleanup) await tx.outbox_events.createMany({ data: [cleanup], skipDuplicates: true });
          return;
        }
        requireLease(await tx.document_generation_runs.updateMany({ where: activeLease(eventTenantId, run.id, workerId), data: { status: DocumentGenerationStatus.READY, source_docx_key: sourceKey, output_pdf_key: outputKey, output_pdf_sha256: verification.sha256, output_size: output.length, output_mime_type: "application/pdf", output_page_count: verification.pageCount, watermark_applied: run.purpose === DocumentGenerationPurpose.PREVIEW, lease_owner: null, lease_expires_at: null, completed_at: new Date() } }));
        if (run.purpose === DocumentGenerationPurpose.OFFICIAL) await tx.form_instances.updateMany({ where: { id: run.form_instance_id, tenant_id: eventTenantId, status: { in: [FormInstanceStatus.GENERATION_PENDING, FormInstanceStatus.GENERATING] }, data_hash: run.input_canonical_hash }, data: { status: FormInstanceStatus.READY } });
        await dynamicFormAuditService.record(tx, { tenantId: eventTenantId, aggregateType: "document_generation_run", aggregateId: run.id, event: "document.generation_completed", afterHash: verification.sha256, metadata: { purpose: run.purpose, page_count: verification.pageCount, size_bytes: output.length } });
        await tx.outbox_events.createMany({ data: [{ tenant_id: eventTenantId, aggregate_type: "document_generation_run", aggregate_id: String(run.id), event_type: "DOCUMENT_GENERATED", payload: { form_instance_id: run.form_instance_id, generation_run_id: run.id, purpose: run.purpose, output_sha256: verification.sha256, page_count: verification.pageCount, size_bytes: output.length }, deduplication_key: `document-generated:${run.id}:${verification.sha256}` }], skipDuplicates: true });
      });
    } catch (error) {
      const retryable = error instanceof DeliveryError ? error.retryable : true;
      await this.fail(eventTenantId, workerId, run.id, retryable ? "GENERATION_RETRYABLE_FAILED" : "GENERATION_PERMANENT_FAILED", "Document generation failed", retryable, createdStorageKeys);
      throw error instanceof DeliveryError ? error : new DeliveryError("Document generation failed", true);
    }
  },

  async fail(tenantId: number, workerId: string, runId: number, code: string, message: string, retryable: boolean, cleanupKeys: string[] = []) {
    const run = await prisma.document_generation_runs.findFirst({ where: activeLease(tenantId, runId, workerId), select: { input_canonical_hash: true, id: true, tenant_id: true, generation_key: true, attempt_count: true, purpose: true, form_instance_id: true, source_docx_key: true, output_pdf_key: true, form_instance: { select: { owner_id: true } } } });
    if (!run) return;
    const permanent = !retryable || run.attempt_count >= 5;
    await prisma.$transaction(async (tx) => {
      const failed = await tx.document_generation_runs.updateMany({ where: activeLease(tenantId, runId, workerId), data: { status: permanent ? DocumentGenerationStatus.PERMANENT_FAILED : DocumentGenerationStatus.RETRYABLE_FAILED, lease_owner: null, lease_expires_at: null, last_error_code: code, last_error_message_sanitized: message.replace(/[\r\n\t]+/g, " ").slice(0, 500) } });
      if (failed.count !== 1) return;
      if (permanent && run.purpose === DocumentGenerationPurpose.OFFICIAL) await tx.form_instances.updateMany({ where: { id: run.form_instance_id, tenant_id: tenantId, data_hash: run.input_canonical_hash, status: { in: [FormInstanceStatus.GENERATION_PENDING, FormInstanceStatus.GENERATING] } }, data: { status: FormInstanceStatus.GENERATION_FAILED } });
      const cleanup = documentGenerationCleanupService.cleanupEvent(run, permanent ? "GENERATION_PERMANENT_FAILED" : "GENERATION_RETRYABLE_FAILED", cleanupKeys.length ? cleanupKeys : undefined);
      if (cleanup) await tx.outbox_events.createMany({ data: [cleanup], skipDuplicates: true });
      await dynamicFormAuditService.record(tx, { tenantId, aggregateType: "document_generation_run", aggregateId: runId, event: "document.generation_failed", metadata: { error_code: code, retryable: !permanent } });
      if (permanent) await tx.outbox_events.createMany({ data: [{ tenant_id: tenantId, aggregate_type: "document_generation_run", aggregate_id: String(runId), event_type: "DOCUMENT_GENERATION_FAILED", payload: { owner_id: run.form_instance.owner_id, form_instance_id: run.form_instance_id, generation_run_id: runId, purpose: run.purpose, error_code: code }, deduplication_key: `document-generation-failed:${runId}:${code}` }], skipDuplicates: true });
    });
  },
};
