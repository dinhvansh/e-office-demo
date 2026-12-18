import crypto from "node:crypto";
import { DocumentGenerationPurpose, FormInstanceStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { ApiError } from "../../core/errors/api-error";
import { asInputJson, canonicalFormSnapshot, canonicalizeJson } from "./canonicalJson";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";
import { attachmentIssues, evaluateForm } from "./formRuntime.engine";
import { storageService } from "../../core/storage/storage.service";
import { readStoredFile } from "../../core/storage/fileStorage";
import { documentGenerationCleanupService } from "./documentGenerationCleanup.service";
import { dynamicFormFeatureService } from "./dynamicFormFeature.service";
import { referenceDataService } from "./referenceData.service";
import { validatePinnedDocx } from "./docxSecurity";

const PREVIEW_TTL_MS = 24 * 60 * 60 * 1000;

export function converterProfile() {
  const profile = canonicalizeJson({
    engine: "libreoffice-writer",
    ...(env.DOCX_CONVERTER_SOCKET ? { isolation: "socket-v1" } : {}),
    profile_version: env.DOCX_CONVERTER_PROFILE_VERSION,
    output: "pdf",
    preview_watermark: "E-OFFICE PREVIEW",
  });
  return { manifest: profile.value, hash: profile.hash };
}

export function generationKey(input: { purpose: DocumentGenerationPurpose; instanceId: number; releaseId: number; dataHash: string; templateHash: string; converterProfileHash: string }) {
  return crypto.createHash("sha256").update(canonicalizeJson({
    purpose: input.purpose,
    form_instance_id: input.instanceId,
    release_id: input.releaseId,
    canonical_data_hash: input.dataHash,
    template_hash: input.templateHash,
    converter_profile_hash: input.converterProfileHash,
  }).serialized).digest("hex");
}

export const documentGenerationService = {
  async request(input: { tenantId: number; instanceId: number; actorId: number; expectedLockVersion: number; idempotencyKey: string; purpose: DocumentGenerationPurpose }) {
    if (env.DOCX_TEMPLATE_ENABLED !== "true" || !await dynamicFormFeatureService.isEnabled(input.tenantId)) {
      throw ApiError.notFound("DOCX generation is not enabled", "DOCX_GENERATION_DISABLED");
    }
    return prisma.$transaction(async (tx) => {
      const instance = await tx.form_instances.findFirst({
        where: { id: input.instanceId, tenant_id: input.tenantId },
        include: { form_schema_version: true, template_version: true },
      });
      if (!instance) throw ApiError.notFound("Form Instance not found", "FORM_INSTANCE_NOT_FOUND");
      if (instance.owner_id !== input.actorId) throw ApiError.forbidden("Form Instance access denied", "FORM_INSTANCE_ACCESS_DENIED");
      if (!instance.template_version || !instance.template_version_id) throw ApiError.badRequest("The pinned release has no DOCX Template", "FORM_TEMPLATE_REQUIRED");
      if (!instance.template_version.binding_config_json || !instance.template_version.generation_config_json) throw ApiError.badRequest("The pinned DOCX Template is not ready", "FORM_TEMPLATE_NOT_BOUND");
      validatePinnedDocx(instance.template_version, instance.form_schema_version.compiled_schema_json);
      const evaluation = evaluateForm({ compiledSchema: instance.form_schema_version.compiled_schema_json, userInput: instance.user_input_json });
      const resolvedReferences = await referenceDataService.resolveForRelease({ tenantId: input.tenantId, releaseId: instance.document_type_release_id, compiledSchema: instance.form_schema_version.compiled_schema_json, userInput: evaluation.userInput, db: tx });
      const validationIssues = [...evaluation.issues, ...resolvedReferences.issues];
      if (input.purpose === DocumentGenerationPurpose.OFFICIAL) {
        const schema = instance.form_schema_version.compiled_schema_json;
        if (attachmentIssues(schema, []).length) {
          const files = await tx.form_instance_attachments.findMany({
            where: { tenant_id: input.tenantId, form_instance_id: instance.id, withdrawn_at: null, scan_status: "CLEAN", copy_policy: { not: "REQUIRE_REUPLOAD" } },
            select: { field_key: true },
          });
          validationIssues.push(...attachmentIssues(schema, files));
        }
      }
      if (input.purpose === DocumentGenerationPurpose.OFFICIAL && validationIssues.length) {
        throw ApiError.badRequest("Form validation must pass before official generation", "FORM_VALIDATION_FAILED", { issues: validationIssues });
      }
      const snapshot = canonicalFormSnapshot({
        userInput: evaluation.userInput,
        computed: evaluation.computed,
        references: resolvedReferences.references,
        systemContext: instance.system_context_json,
      });
      const profile = converterProfile();
      const key = generationKey({ purpose: input.purpose, instanceId: instance.id, releaseId: instance.document_type_release_id, dataHash: snapshot.hash, templateHash: instance.template_version.source_sha256, converterProfileHash: profile.hash });
      const existing = await tx.document_generation_runs.findUnique({ where: { tenant_id_generation_key: { tenant_id: input.tenantId, generation_key: key } } });
      if (existing) {
        const expiredPreview = existing.purpose === DocumentGenerationPurpose.PREVIEW && existing.status === "READY" && existing.expires_at !== null && existing.expires_at <= new Date();
        if (expiredPreview) {
          if (instance.status !== FormInstanceStatus.DRAFT || instance.lock_version !== input.expectedLockVersion) throw ApiError.conflict("Form draft changed before preview refresh", "FORM_INSTANCE_LOCK_CONFLICT");
          const cleanup = documentGenerationCleanupService.cleanupEvent(existing, "PREVIEW_REFRESH");
          if (cleanup) await tx.outbox_events.createMany({ data: [cleanup], skipDuplicates: true });
          const refreshed = await tx.document_generation_runs.update({
            where: { id: existing.id },
            data: { status: "PENDING", lease_owner: null, lease_expires_at: null, source_docx_key: null, output_pdf_key: null, output_pdf_sha256: null, output_size: null, output_mime_type: null, output_page_count: null, watermark_applied: false, expires_at: new Date(Date.now() + PREVIEW_TTL_MS), completed_at: null, last_error_code: null, last_error_message_sanitized: null },
          });
          await tx.outbox_events.create({ data: { tenant_id: input.tenantId, aggregate_type: "document_generation_run", aggregate_id: String(existing.id), event_type: "DOCUMENT_GENERATION_REQUESTED", payload: { tenant_id: input.tenantId, form_instance_id: instance.id, generation_run_id: existing.id, template_version_id: instance.template_version_id, purpose: input.purpose, expected_canonical_data_hash: snapshot.hash, expected_template_hash: instance.template_version.source_sha256, expected_converter_profile_hash: profile.hash }, deduplication_key: `document-generation-preview-refresh:${existing.id}:${crypto.createHash("sha256").update(input.idempotencyKey).digest("hex")}` } });
          await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "document_generation_run", aggregateId: existing.id, event: "document.generation_requested", actorId: input.actorId, metadata: { preview_refresh: true } });
          return { run: refreshed, instance };
        }
        if (["PERMANENT_FAILED", "CANCELLED", "SUPERSEDED"].includes(existing.status)) throw ApiError.conflict("The deterministic generation run cannot be reused; retry the failed run or change the Form data", "FORM_GENERATION_RUN_NOT_REUSABLE");
        return { run: existing, instance };
      }
      if (instance.status !== FormInstanceStatus.DRAFT) throw ApiError.conflict("Only a Draft Form Instance can start generation", "FORM_INSTANCE_GENERATION_STATE_INVALID");
      if (instance.lock_version !== input.expectedLockVersion) throw ApiError.conflict("Form draft changed; reload before generation", "FORM_INSTANCE_LOCK_CONFLICT");
      const changed = await tx.form_instances.updateMany({
        where: { id: instance.id, tenant_id: input.tenantId, owner_id: input.actorId, status: FormInstanceStatus.DRAFT, lock_version: input.expectedLockVersion },
        data: {
          computed_json: asInputJson(snapshot.zones.computed), canonical_data_json: asInputJson(snapshot.canonical), data_hash: snapshot.hash,
          status: input.purpose === DocumentGenerationPurpose.OFFICIAL ? FormInstanceStatus.GENERATION_PENDING : FormInstanceStatus.DRAFT,
          lock_version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw ApiError.conflict("Form draft changed; reload before generation", "FORM_INSTANCE_LOCK_CONFLICT");
      const run = await tx.document_generation_runs.create({
        data: {
          tenant_id: input.tenantId, form_instance_id: instance.id, template_version_id: instance.template_version_id,
          purpose: input.purpose, input_canonical_hash: snapshot.hash, template_hash: instance.template_version.source_sha256,
          converter_profile_hash: profile.hash, generation_key: key,
          expires_at: input.purpose === DocumentGenerationPurpose.PREVIEW ? new Date(Date.now() + PREVIEW_TTL_MS) : null,
        },
      });
      await tx.outbox_events.create({
        data: {
          tenant_id: input.tenantId, aggregate_type: "document_generation_run", aggregate_id: String(run.id), event_type: "DOCUMENT_GENERATION_REQUESTED",
          payload: { tenant_id: input.tenantId, form_instance_id: instance.id, generation_run_id: run.id, template_version_id: instance.template_version_id, purpose: input.purpose, expected_canonical_data_hash: snapshot.hash, expected_template_hash: instance.template_version.source_sha256, expected_converter_profile_hash: profile.hash },
          deduplication_key: `document-generation:${input.tenantId}:${key}`,
        },
      });
      await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "document_generation_run", aggregateId: run.id, event: "document.generation_requested", actorId: input.actorId, afterHash: snapshot.hash, metadata: { form_instance_id: instance.id, purpose: input.purpose, idempotency_key_hash: crypto.createHash("sha256").update(input.idempotencyKey).digest("hex") } });
      return { run, instance: { ...instance, lock_version: instance.lock_version + 1, data_hash: snapshot.hash } };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },

  async status(tenantId: number, instanceId: number, actorId: number) {
    const instance = await prisma.form_instances.findFirst({ where: { id: instanceId, tenant_id: tenantId }, select: { id: true, owner_id: true } });
    if (!instance) throw ApiError.notFound("Form Instance not found", "FORM_INSTANCE_NOT_FOUND");
    if (instance.owner_id !== actorId) throw ApiError.forbidden("Form Instance access denied", "FORM_INSTANCE_ACCESS_DENIED");
    return prisma.document_generation_runs.findMany({ where: { tenant_id: tenantId, form_instance_id: instanceId }, orderBy: { created_at: "desc" } });
  },

  async artifact(input: { tenantId: number; instanceId: number; runId: number; actorId: number }) {
    const run = await prisma.document_generation_runs.findFirst({ where: { id: input.runId, tenant_id: input.tenantId, form_instance_id: input.instanceId }, include: { form_instance: { select: { owner_id: true } } } });
    if (!run || run.form_instance.owner_id !== input.actorId) throw ApiError.notFound("Generated artifact not found", "FORM_GENERATION_ARTIFACT_NOT_FOUND");
    if (run.status !== "READY" || !run.output_pdf_key || !run.output_pdf_sha256) throw ApiError.conflict("Generated PDF is not ready", "FORM_GENERATION_ARTIFACT_NOT_READY");
    if (run.purpose === "PREVIEW" && run.expires_at && run.expires_at <= new Date()) throw ApiError.notFound("Preview has expired", "FORM_GENERATION_PREVIEW_EXPIRED");
    const bytes = await readStoredFile(storageService, run.output_pdf_key);
    const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
    if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-")) || sha256 !== run.output_pdf_sha256) throw ApiError.internal("Generated artifact verification failed", "FORM_GENERATION_ARTIFACT_CORRUPT");
    return { bytes, sha256, purpose: run.purpose };
  },

  async retry(input: { tenantId: number; instanceId: number; runId: number; actorId: number; expectedLockVersion: number; idempotencyKey: string }) {
    if (env.DOCX_TEMPLATE_ENABLED !== "true" || !await dynamicFormFeatureService.isEnabled(input.tenantId)) throw ApiError.notFound("DOCX generation is not enabled", "DOCX_GENERATION_DISABLED");
    return prisma.$transaction(async (tx) => {
      const run = await tx.document_generation_runs.findFirst({ where: { id: input.runId, tenant_id: input.tenantId, form_instance_id: input.instanceId }, include: { form_instance: true } });
      if (!run || run.form_instance.owner_id !== input.actorId) throw ApiError.notFound("Generation run not found", "FORM_GENERATION_RUN_NOT_FOUND");
      if (!["PERMANENT_FAILED", "RETRYABLE_FAILED"].includes(run.status)) throw ApiError.conflict("Generation run is not retryable", "FORM_GENERATION_RETRY_INVALID");
      if (run.form_instance.lock_version !== input.expectedLockVersion || (run.form_instance.status !== FormInstanceStatus.GENERATION_FAILED && run.form_instance.status !== FormInstanceStatus.GENERATION_PENDING)) throw ApiError.conflict("Form Instance changed before retry", "FORM_INSTANCE_LOCK_CONFLICT");
      await tx.document_generation_runs.update({ where: { id: run.id }, data: { status: "PENDING", attempt_count: 0, lease_owner: null, lease_expires_at: null, last_error_code: null, last_error_message_sanitized: null, completed_at: null } });
      await tx.form_instances.updateMany({ where: { id: run.form_instance_id, tenant_id: input.tenantId, owner_id: input.actorId, lock_version: input.expectedLockVersion }, data: { status: run.purpose === "OFFICIAL" ? FormInstanceStatus.GENERATION_PENDING : FormInstanceStatus.DRAFT, lock_version: { increment: 1 } } });
      await tx.outbox_events.create({ data: { tenant_id: input.tenantId, aggregate_type: "document_generation_run", aggregate_id: String(run.id), event_type: "DOCUMENT_GENERATION_REQUESTED", payload: { tenant_id: input.tenantId, form_instance_id: run.form_instance_id, generation_run_id: run.id, template_version_id: run.template_version_id, purpose: run.purpose, expected_canonical_data_hash: run.input_canonical_hash, expected_template_hash: run.template_hash, expected_converter_profile_hash: run.converter_profile_hash }, deduplication_key: `document-generation-retry:${run.id}:${crypto.createHash("sha256").update(input.idempotencyKey).digest("hex")}` } });
      await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "document_generation_run", aggregateId: run.id, event: "document.generation_requested", actorId: input.actorId, metadata: { retry: true } });
      return { ...run, status: "PENDING", attempt_count: 0 };
    });
  },
};
