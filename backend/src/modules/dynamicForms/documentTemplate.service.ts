import crypto from "node:crypto";
import { ConfigVersionStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { storageService } from "../../core/storage/storage.service";
import { readStoredFile } from "../../core/storage/fileStorage";
import { ApiError } from "../../core/errors/api-error";
import { inspectDocx, validatePinnedDocx, validatePlaceholderBindings, type PlaceholderManifest } from "./docxSecurity";
import { canonicalizeJson, asInputJson } from "./canonicalJson";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";
import { buildTemplateFirstDefinition } from "./templateFirst";
import { evaluateForm } from "./formRuntime.engine";
import { referenceDataService } from "./referenceData.service";
import { canonicalFormSnapshot } from "./canonicalJson";
import { renderWatermarkedPreview } from "./documentGeneration.worker";
import { env } from "../../config/env";

function uniqueConflict(error: unknown) { return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"; }

function requireFileName(name: string) {
  const normalized = name.trim().replace(/[\\/]/g, "_");
  if (!normalized.toLowerCase().endsWith(".docx") || normalized.length > 200) throw ApiError.badRequest("A valid .docx file name is required", "DOCX_FILE_NAME_INVALID");
  return normalized;
}

export const documentTemplateService = {
  async getByDocumentType(tenantId: number, documentTypeId: number) {
    const documentType = await prisma.document_types.findFirst({ where: { id: documentTypeId, tenant_id: tenantId }, select: { id: true } });
    if (!documentType) throw ApiError.notFound("Document type not found", "DOCUMENT_TYPE_NOT_FOUND");
    return prisma.document_templates.findUnique({
      where: { tenant_id_document_type_id: { tenant_id: tenantId, document_type_id: documentTypeId } },
      include: { versions: { orderBy: { version_no: "desc" } } },
    });
  },

  async getVersion(tenantId: number, versionId: number) {
    const version = await prisma.document_template_versions.findFirst({
      where: { id: versionId, tenant_id: tenantId },
      include: { template: { select: { id: true, document_type_id: true, code: true, name: true } } },
    });
    if (!version) throw ApiError.notFound("Template version not found", "TEMPLATE_VERSION_NOT_FOUND");
    return version;
  },

  async uploadVersion(input: { tenantId: number; documentTypeId: number; actorId: number; fileName: string; base64: string }) {
    const fileName = requireFileName(input.fileName);
    const buffer = Buffer.from(input.base64, "base64");
    if (!buffer.length || buffer.toString("base64").replace(/=+$/, "") !== input.base64.replace(/\s/g, "").replace(/=+$/, "")) throw ApiError.badRequest("DOCX base64 is invalid", "DOCX_BASE64_INVALID");
    const inspection = await inspectDocx(buffer);
    const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
    const storageKey = `storage/${input.tenantId}/document-templates/${sha256}.docx`;
    await storageService.put({ key: storageKey, body: buffer, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    const readBack = await readStoredFile(storageService, storageKey).catch(() => Buffer.alloc(0));
    if (readBack.length !== buffer.length || crypto.createHash("sha256").update(readBack).digest("hex") !== sha256) {
      await storageService.delete(storageKey).catch(() => undefined);
      throw ApiError.internal("DOCX storage verification failed", "DOCX_STORAGE_VERIFY_FAILED");
    }
    try {
      return await prisma.$transaction(async (tx) => {
        const [documentType, actor] = await Promise.all([
          tx.document_types.findFirst({ where: { id: input.documentTypeId, tenant_id: input.tenantId }, select: { id: true, code: true, name: true } }),
          tx.users.findFirst({ where: { id: input.actorId, tenant_id: input.tenantId, status: "active" }, select: { id: true } }),
        ]);
        if (!documentType) throw ApiError.notFound("Document type not found", "DOCUMENT_TYPE_NOT_FOUND");
        if (!actor) throw ApiError.forbidden("Active tenant actor is required", "TENANT_ACTOR_REQUIRED");
        const template = await tx.document_templates.upsert({
          where: { tenant_id_document_type_id: { tenant_id: input.tenantId, document_type_id: input.documentTypeId } },
          update: {},
          create: { tenant_id: input.tenantId, document_type_id: input.documentTypeId, code: `template_${documentType.code.toLowerCase().replace(/[^a-z0-9_]/g, "_")}`, name: documentType.name },
        });
        const latest = await tx.document_template_versions.aggregate({ where: { tenant_id: input.tenantId, template_id: template.id }, _max: { version_no: true } });
        const version = await tx.document_template_versions.create({
          data: {
            tenant_id: input.tenantId,
            template_id: template.id,
            version_no: (latest._max.version_no ?? 0) + 1,
            source_storage_key: storageKey,
            source_sha256: sha256,
            source_size: buffer.length,
            placeholder_manifest_json: asInputJson(canonicalizeJson({ ...inspection.placeholderManifest, security: { entry_count: inspection.entryCount, total_uncompressed_bytes: inspection.totalUncompressedBytes } }).value),
          },
        });
        await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "document_template_version", aggregateId: version.id, event: "document_template.version_uploaded", actorId: input.actorId, afterHash: sha256, metadata: { template_id: template.id, version_no: version.version_no, file_name: fileName, size_bytes: buffer.length } });
        return version;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (uniqueConflict(error)) throw ApiError.conflict("A concurrent Template version was created; retry", "TEMPLATE_VERSION_CONFLICT");
      throw error;
    }
  },

  async bindDraft(input: { tenantId: number; versionId: number; actorId: number; expectedLockVersion: number; bindingConfig?: unknown; generationConfig?: unknown }) {
    return prisma.$transaction(async (tx) => {
      const version = await tx.document_template_versions.findFirst({ where: { id: input.versionId, tenant_id: input.tenantId }, include: { template: true } });
      if (!version) throw ApiError.notFound("Template version not found", "TEMPLATE_VERSION_NOT_FOUND");
      if (version.status !== ConfigVersionStatus.DRAFT) throw ApiError.conflict("Published Template versions are immutable", "TEMPLATE_VERSION_IMMUTABLE");
      const form = await tx.form_definitions.findUnique({
        where: { tenant_id_document_type_id: { tenant_id: input.tenantId, document_type_id: version.template.document_type_id } },
        include: { versions: { where: { compiled_schema_json: { not: Prisma.DbNull } }, orderBy: { version_no: "desc" }, take: 1 } },
      });
      const manifest = version.placeholder_manifest_json as unknown as PlaceholderManifest;
      const compiled = form?.versions[0]?.compiled_schema_json as { field_catalog?: Array<{ key: string; type: string }> } | null | undefined;
      validatePlaceholderBindings(manifest, compiled?.field_catalog ?? []);
      const binding = canonicalizeJson(input.bindingConfig ?? { mode: "FIELD_KEY" });
      const generation = canonicalizeJson(input.generationConfig ?? { locale: "vi-VN", date_format: "dd/MM/yyyy" });
      const updated = await tx.document_template_versions.updateMany({ where: { id: input.versionId, tenant_id: input.tenantId, status: ConfigVersionStatus.DRAFT, lock_version: input.expectedLockVersion }, data: { binding_config_json: asInputJson(binding.value), generation_config_json: asInputJson(generation.value), lock_version: { increment: 1 } } });
      if (updated.count !== 1) throw ApiError.conflict("Template version changed; reload before saving", "TEMPLATE_VERSION_LOCK_CONFLICT");
      const result = await tx.document_template_versions.findFirstOrThrow({ where: { id: input.versionId, tenant_id: input.tenantId } });
      await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "document_template_version", aggregateId: input.versionId, event: "document_template.version_bound", actorId: input.actorId, beforeHash: version.source_sha256, afterHash: canonicalizeJson({ binding: binding.value, generation: generation.value }).hash, metadata: { form_schema_version_id: form?.versions[0]?.id ?? null } });
      return result;
    });
  },

  async preview(input: { tenantId: number; versionId: number; releaseId: number; sampleData: unknown; systemContext?: unknown }) {
    if (env.DOCX_TEMPLATE_ENABLED !== "true") throw ApiError.notFound("DOCX generation is not enabled", "DOCX_GENERATION_DISABLED");
    const release = await prisma.document_type_releases.findFirst({
      where: { id: input.releaseId, tenant_id: input.tenantId, template_version_id: input.versionId },
      include: { form_schema_version: true, template_version: true },
    });
    if (!release?.form_schema_version || !release.template_version) throw ApiError.badRequest("Release must pin this Template and a compiled Form Schema", "TEMPLATE_PREVIEW_RELEASE_INVALID");
    if (!release.form_schema_version.compiled_schema_json) throw ApiError.badRequest("Pinned Form Schema is not compiled", "FORM_SCHEMA_NOT_COMPILED");
    if (!release.template_version.binding_config_json || !release.template_version.generation_config_json) throw ApiError.badRequest("Template must be bound before preview", "FORM_TEMPLATE_NOT_BOUND");
    validatePinnedDocx(release.template_version, release.form_schema_version.compiled_schema_json);
    const evaluation = evaluateForm({ compiledSchema: release.form_schema_version.compiled_schema_json, userInput: input.sampleData });
    const resolved = await referenceDataService.resolveForRelease({ tenantId: input.tenantId, releaseId: release.id, compiledSchema: release.form_schema_version.compiled_schema_json, userInput: evaluation.userInput });
    const issues = [...evaluation.issues, ...resolved.issues];
    if (issues.length) throw ApiError.badRequest("Template sample data is invalid", "TEMPLATE_PREVIEW_DATA_INVALID", { issues });
    const snapshot = canonicalFormSnapshot({ userInput: evaluation.userInput, computed: evaluation.computed, references: resolved.references, systemContext: input.systemContext ?? {} });
    const source = await readStoredFile(storageService, release.template_version.source_storage_key);
    if (source.length !== release.template_version.source_size || crypto.createHash("sha256").update(source).digest("hex") !== release.template_version.source_sha256) throw ApiError.conflict("Template source verification failed", "TEMPLATE_SOURCE_VERIFY_FAILED");
    const preview = await renderWatermarkedPreview(source, snapshot.canonical);
    return { ...preview, canonicalDataHash: snapshot.hash, templateHash: release.template_version.source_sha256 };
  },

  async generateFormDraft(input: { tenantId: number; versionId: number; actorId: number; idempotencyKey: string }) {
    return prisma.$transaction(async (tx) => {
      const existingAudit = await tx.dynamic_form_audit_events.findFirst({
        where: {
          tenant_id: input.tenantId,
          aggregate_type: "form_definition_version",
          event: "form_definition.generated_from_template",
          metadata_json: { path: ["idempotency_key"], equals: input.idempotencyKey },
        },
        select: { aggregate_id: true, metadata_json: true },
      });
      if (existingAudit) {
        const metadata = existingAudit.metadata_json as { template_version_id?: number };
        if (metadata.template_version_id !== input.versionId) throw ApiError.conflict("Idempotency key was already used for another Template version", "IDEMPOTENCY_KEY_REUSED");
        const existingVersionId = Number(existingAudit.aggregate_id);
        const existing = await tx.form_definition_versions.findFirst({
          where: { id: Number.isSafeInteger(existingVersionId) && existingVersionId > 0 ? existingVersionId : -1, tenant_id: input.tenantId },
          include: { form_definition: true },
        });
        if (existing) return { form_definition: existing.form_definition, form_version: existing, generated_definition: existing.definition_json };
      }

      const [templateVersion, actor] = await Promise.all([
        tx.document_template_versions.findFirst({
          where: { id: input.versionId, tenant_id: input.tenantId },
          include: { template: { include: { document_type: { select: { id: true, code: true, name: true } } } } },
        }),
        tx.users.findFirst({ where: { id: input.actorId, tenant_id: input.tenantId, status: "active" }, select: { id: true } }),
      ]);
      if (!templateVersion) throw ApiError.notFound("Template version not found", "TEMPLATE_VERSION_NOT_FOUND");
      if (templateVersion.status !== ConfigVersionStatus.DRAFT) throw ApiError.conflict("Generate a Form draft from an editable Template version", "TEMPLATE_VERSION_IMMUTABLE");
      if (!actor) throw ApiError.forbidden("Active tenant actor is required", "TENANT_ACTOR_REQUIRED");

      let formDefinition = await tx.form_definitions.findUnique({
        where: { tenant_id_document_type_id: { tenant_id: input.tenantId, document_type_id: templateVersion.template.document_type_id } },
        include: { versions: { where: { status: ConfigVersionStatus.DRAFT }, select: { id: true }, take: 1 } },
      });
      if (formDefinition?.versions.length) throw ApiError.conflict("An editable Form draft already exists for this Document Type", "FORM_DRAFT_EXISTS");
      if (!formDefinition) {
        formDefinition = await tx.form_definitions.create({
          data: {
            tenant_id: input.tenantId,
            document_type_id: templateVersion.template.document_type_id,
            code: `form_${templateVersion.template.document_type.code.toLowerCase().replace(/[^a-z0-9_]/g, "_")}`,
            name: templateVersion.template.document_type.name,
          },
          include: { versions: { where: { status: ConfigVersionStatus.DRAFT }, select: { id: true }, take: 1 } },
        });
      }

      const manifest = templateVersion.placeholder_manifest_json as unknown as PlaceholderManifest;
      const definition = buildTemplateFirstDefinition(manifest);
      const canonical = canonicalizeJson(definition);
      const latest = await tx.form_definition_versions.aggregate({
        where: { tenant_id: input.tenantId, form_definition_id: formDefinition.id },
        _max: { version_no: true },
      });
      const version = await tx.form_definition_versions.create({
        data: {
          tenant_id: input.tenantId,
          form_definition_id: formDefinition.id,
          version_no: (latest._max.version_no ?? 0) + 1,
          definition_json: asInputJson(canonical.value),
          definition_hash: canonical.hash,
        },
      });
      await dynamicFormAuditService.record(tx, {
        tenantId: input.tenantId,
        aggregateType: "form_definition_version",
        aggregateId: version.id,
        event: "form_definition.generated_from_template",
        actorId: input.actorId,
        afterHash: canonical.hash,
        metadata: {
          idempotency_key: input.idempotencyKey,
          template_version_id: templateVersion.id,
          template_hash: templateVersion.source_sha256,
          form_definition_id: formDefinition.id,
          version_no: version.version_no,
        },
      });
      return { form_definition: formDefinition, form_version: version, generated_definition: definition };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },
};
