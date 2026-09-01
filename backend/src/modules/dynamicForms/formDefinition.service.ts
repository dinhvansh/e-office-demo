import { ConfigVersionStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { canonicalizeJson, asInputJson } from "./canonicalJson";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";
import { compileFormSchema } from "./formSchema.compiler";
import { evaluateForm } from "./formRuntime.engine";

const CODE_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;

function uniqueConflict(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export const formDefinitionService = {
  async findByDocumentType(tenantId: number, documentTypeId: number) {
    const documentType = await prisma.document_types.findFirst({ where: { id: documentTypeId, tenant_id: tenantId }, select: { id: true } });
    if (!documentType) throw ApiError.notFound("Document type not found", "DOCUMENT_TYPE_NOT_FOUND");
    return prisma.form_definitions.findUnique({
      where: { tenant_id_document_type_id: { tenant_id: tenantId, document_type_id: documentTypeId } },
      include: { versions: { orderBy: { version_no: "desc" } } },
    });
  },

  async getVersion(tenantId: number, versionId: number) {
    const version = await prisma.form_definition_versions.findFirst({
      where: { id: versionId, tenant_id: tenantId },
      include: { form_definition: true },
    });
    if (!version) throw ApiError.notFound("Form version not found", "FORM_VERSION_NOT_FOUND");
    return version;
  },

  async dependencies(tenantId: number, versionId: number) {
    const version = await this.getVersion(tenantId, versionId);
    const definition = version.definition_json as { sections?: Array<{ fields?: Array<{ key?: string; review_status?: string; children?: Array<{ key?: string; review_status?: string }> }> }> };
    const reviewRequired = (definition.sections ?? []).flatMap((section) => (section.fields ?? []).flatMap((field) => [
      ...(field.review_status === "NEEDS_REVIEW" && field.key ? [field.key] : []),
      ...(field.children ?? []).flatMap((child) => child.review_status === "NEEDS_REVIEW" && child.key ? [child.key] : []),
    ])).sort();
    const compiled = version.compiled_schema_json as { field_catalog?: Array<{ key: string; type: string }>; computed_order?: string[] } | null;
    return {
      version_id: version.id,
      definition_hash: version.definition_hash,
      compiled: Boolean(compiled),
      dependency_manifest: version.dependency_manifest_json,
      field_catalog: compiled?.field_catalog ?? [],
      computed_order: compiled?.computed_order ?? [],
      review_required_fields: reviewRequired,
    };
  },

  async preview(tenantId: number, versionId: number, sampleData: unknown) {
    const version = await this.getVersion(tenantId, versionId);
    const compiled = compileFormSchema(version.definition_json);
    const evaluation = evaluateForm({ compiledSchema: compiled.compiledSchema, userInput: sampleData });
    return {
      version: { id: version.id, lock_version: version.lock_version, definition_hash: version.definition_hash },
      definition: (compiled.compiledSchema as { definition: unknown }).definition,
      user_input: evaluation.userInput,
      computed: evaluation.computed,
      valid: evaluation.valid,
      issues: evaluation.issues,
      compiled_hash: compiled.compiledHash,
      dependency_hash: compiled.dependencyHash,
      dependency_manifest: compiled.dependencyManifest,
    };
  },

  async create(tenantId: number, documentTypeId: number, actorId: number, input: { code: string; name: string }) {
    const code = input.code.trim().toLowerCase();
    const name = input.name.trim();
    if (!CODE_PATTERN.test(code)) throw ApiError.badRequest("Form code is invalid", "FORM_CODE_INVALID");
    if (!name || name.length > 200) throw ApiError.badRequest("Form name is invalid", "FORM_NAME_INVALID");
    try {
      return await prisma.$transaction(async (tx) => {
        const [documentType, actor] = await Promise.all([
          tx.document_types.findFirst({ where: { id: documentTypeId, tenant_id: tenantId }, select: { id: true } }),
          tx.users.findFirst({ where: { id: actorId, tenant_id: tenantId, status: "active" }, select: { id: true } }),
        ]);
        if (!documentType) throw ApiError.notFound("Document type not found", "DOCUMENT_TYPE_NOT_FOUND");
        if (!actor) throw ApiError.forbidden("Active tenant actor is required", "TENANT_ACTOR_REQUIRED");
        const definition = await tx.form_definitions.create({ data: { tenant_id: tenantId, document_type_id: documentTypeId, code, name } });
        await dynamicFormAuditService.record(tx, {
          tenantId,
          aggregateType: "form_definition",
          aggregateId: definition.id,
          event: "form_definition.created",
          actorId,
          metadata: { document_type_id: documentTypeId, code },
        });
        return definition;
      });
    } catch (error) {
      if (uniqueConflict(error)) throw ApiError.conflict("This Document Type already has a Form Definition", "FORM_DEFINITION_EXISTS");
      throw error;
    }
  },

  async createVersion(tenantId: number, formDefinitionId: number, actorId: number, definitionJson: unknown) {
    const canonical = canonicalizeJson(definitionJson);
    try {
      return await prisma.$transaction(async (tx) => {
        const [definition, actor] = await Promise.all([
          tx.form_definitions.findFirst({ where: { id: formDefinitionId, tenant_id: tenantId }, select: { id: true } }),
          tx.users.findFirst({ where: { id: actorId, tenant_id: tenantId, status: "active" }, select: { id: true } }),
        ]);
        if (!definition) throw ApiError.notFound("Form Definition not found", "FORM_DEFINITION_NOT_FOUND");
        if (!actor) throw ApiError.forbidden("Active tenant actor is required", "TENANT_ACTOR_REQUIRED");
        const latest = await tx.form_definition_versions.aggregate({
          where: { tenant_id: tenantId, form_definition_id: formDefinitionId },
          _max: { version_no: true },
        });
        const version = await tx.form_definition_versions.create({
          data: {
            tenant_id: tenantId,
            form_definition_id: formDefinitionId,
            version_no: (latest._max.version_no ?? 0) + 1,
            definition_json: asInputJson(canonical.value),
            definition_hash: canonical.hash,
          },
        });
        await dynamicFormAuditService.record(tx, {
          tenantId,
          aggregateType: "form_definition_version",
          aggregateId: version.id,
          event: "form_definition.version_created",
          actorId,
          afterHash: version.definition_hash,
          metadata: { form_definition_id: formDefinitionId, version_no: version.version_no },
        });
        return version;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (uniqueConflict(error)) throw ApiError.conflict("A concurrent Form version was created; retry", "FORM_VERSION_CONFLICT");
      throw error;
    }
  },

  async updateDraftVersion(input: {
    tenantId: number;
    versionId: number;
    actorId: number;
    expectedLockVersion: number;
    definitionJson: unknown;
  }) {
    const canonical = canonicalizeJson(input.definitionJson);
    return prisma.$transaction(async (tx) => {
      const actor = await tx.users.findFirst({ where: { id: input.actorId, tenant_id: input.tenantId, status: "active" }, select: { id: true } });
      if (!actor) throw ApiError.forbidden("Active tenant actor is required", "TENANT_ACTOR_REQUIRED");
      const before = await tx.form_definition_versions.findFirst({ where: { id: input.versionId, tenant_id: input.tenantId } });
      if (!before) throw ApiError.notFound("Form version not found", "FORM_VERSION_NOT_FOUND");
      if (before.status !== ConfigVersionStatus.DRAFT) throw ApiError.conflict("Published Form versions are immutable", "FORM_VERSION_IMMUTABLE");
      const changed = await tx.form_definition_versions.updateMany({
        where: { id: input.versionId, tenant_id: input.tenantId, status: ConfigVersionStatus.DRAFT, lock_version: input.expectedLockVersion },
        data: {
          definition_json: asInputJson(canonical.value),
          definition_hash: canonical.hash,
          compiled_schema_json: Prisma.DbNull,
          dependency_manifest_json: {},
          lock_version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw ApiError.conflict("Form version changed; reload before saving", "FORM_VERSION_LOCK_CONFLICT");
      const after = await tx.form_definition_versions.findFirstOrThrow({ where: { id: input.versionId, tenant_id: input.tenantId } });
      await dynamicFormAuditService.record(tx, {
        tenantId: input.tenantId,
        aggregateType: "form_definition_version",
        aggregateId: input.versionId,
        event: "form_definition.version_updated",
        actorId: input.actorId,
        beforeHash: before.definition_hash,
        afterHash: after.definition_hash,
        metadata: { expected_lock_version: input.expectedLockVersion, lock_version: after.lock_version },
      });
      return after;
    });
  },

  async storeCompiledDraft(input: {
    tenantId: number;
    versionId: number;
    actorId: number;
    expectedLockVersion: number;
    expectedDefinitionHash: string;
    compiledSchema: unknown;
    dependencyManifest: unknown;
  }) {
    const compiled = canonicalizeJson(input.compiledSchema);
    const dependencies = canonicalizeJson(input.dependencyManifest);
    return prisma.$transaction(async (tx) => {
      const actor = await tx.users.findFirst({ where: { id: input.actorId, tenant_id: input.tenantId, status: "active" }, select: { id: true } });
      if (!actor) throw ApiError.forbidden("Active tenant actor is required", "TENANT_ACTOR_REQUIRED");
      const changed = await tx.form_definition_versions.updateMany({
        where: {
          id: input.versionId,
          tenant_id: input.tenantId,
          status: ConfigVersionStatus.DRAFT,
          lock_version: input.expectedLockVersion,
          definition_hash: input.expectedDefinitionHash,
        },
        data: {
          compiled_schema_json: asInputJson(compiled.value),
          dependency_manifest_json: asInputJson(dependencies.value),
          lock_version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw ApiError.conflict("Form source changed during compile", "FORM_COMPILE_STALE");
      const version = await tx.form_definition_versions.findFirstOrThrow({ where: { id: input.versionId, tenant_id: input.tenantId } });
      await dynamicFormAuditService.record(tx, {
        tenantId: input.tenantId,
        aggregateType: "form_definition_version",
        aggregateId: input.versionId,
        event: "form_definition.version_compiled",
        actorId: input.actorId,
        beforeHash: input.expectedDefinitionHash,
        afterHash: compiled.hash,
        metadata: { definition_hash: input.expectedDefinitionHash, compiled_hash: compiled.hash },
      });
      return version;
    });
  },
};
