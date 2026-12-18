import {
  ConfigVersionStatus,
  DocumentCreationMode,
  DocumentTypeReleaseStatus,
  Prisma,
} from "@prisma/client";
import { prisma, type DbClient } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { canonicalizeJson, asInputJson } from "./canonicalJson";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";
import { dynamicFormFoundationRepository } from "./dynamicFormFoundation.repository";
import { compileFormWorkflowPlan } from "./formWorkflowPlan.compiler";
import { env } from "../../config/env";
import { approvedDestination } from "./integrationDestination";
import { compileIntegrationMapping, validateReleaseSources } from "./integrationMapping.compiler";
import { compileReferenceSourceConfig } from "./referenceData.compiler";
import { validatePinnedDocx } from "./docxSecurity";

const RELEASE_COMPILER_VERSION = "release-foundation-v1";

type DraftReleaseInput = {
  creationMode: DocumentCreationMode;
  baseWorkflowId?: number | null;
  formSchemaVersionId?: number | null;
  templateVersionId?: number | null;
  formWorkflowPlanVersionId?: number | null;
  integrationMappingVersionId?: number | null;
};

function isUniqueConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

async function requireTenantActor(db: DbClient, tenantId: number, actorId: number) {
  const actor = await db.users.findFirst({ where: { id: actorId, tenant_id: tenantId, status: "active" }, select: { id: true } });
  if (!actor) throw ApiError.forbidden("Active tenant actor is required", "TENANT_ACTOR_REQUIRED");
}

function workflowManifest(workflow: NonNullable<Awaited<ReturnType<typeof dynamicFormFoundationRepository.findRelease>>>["base_workflow"]) {
  if (!workflow) return null;
  return {
    id: workflow.id,
    blocks: [...workflow.blocks]
      .sort((a, b) => a.block_order - b.block_order)
      .map((block) => ({
        order: block.block_order,
        completion_mode: block.completion_mode,
        minimum_required: block.minimum_required,
        steps: [...block.steps]
          .sort((a, b) => a.order_in_block - b.order_in_block)
          .map((step) => ({
            id: step.id,
            order: step.order_in_block,
            type: step.step_type,
            completion_mode: step.completion_mode,
            minimum_required: step.minimum_required,
            assignments: [...step.assignments]
              .sort((a, b) => a.id - b.id)
              .map((assignment) => ({
                id: assignment.id,
                type: assignment.assignment_type,
                user_id: assignment.user_id,
                department_id: assignment.department_id,
                position_id: assignment.position_id,
                quantity: assignment.quantity,
              })),
          })),
      })),
  };
}

async function compileRelease(release: NonNullable<Awaited<ReturnType<typeof dynamicFormFoundationRepository.findRelease>>>, db: DbClient = prisma) {
  const isFormMode = release.creation_mode !== DocumentCreationMode.UPLOAD_ONLY;
  if (release.creation_mode === DocumentCreationMode.UPLOAD_ONLY) {
    if (release.form_schema_version_id || release.template_version_id || release.form_workflow_plan_version_id) {
      throw ApiError.badRequest("Upload-only releases cannot pin Form dependencies", "UPLOAD_ONLY_FORM_DEPENDENCY");
    }
  } else {
    if (!release.form_schema_version || !release.form_schema_version.compiled_schema_json) {
      throw ApiError.badRequest("A compiled Form Schema is required", "FORM_SCHEMA_REQUIRED");
    }
    if (!release.template_version) {
      throw ApiError.badRequest("A DOCX Template version is required", "DOCUMENT_TEMPLATE_REQUIRED");
    }
    validatePinnedDocx(release.template_version, release.form_schema_version.compiled_schema_json);
    if (!release.base_workflow || !release.base_workflow.is_active || release.base_workflow.blocks.length === 0) {
      throw ApiError.badRequest("An active base Workflow with blocks is required", "BASE_WORKFLOW_REQUIRED");
    }
  }
  let planCompilation: ReturnType<typeof compileFormWorkflowPlan> | null = null;
  let planVersion: Awaited<ReturnType<typeof db.form_workflow_plan_versions.findFirst>> = null;
  if (release.form_workflow_plan_version_id) {
    if (env.FORM_WORKFLOW_CONDITIONS_ENABLED !== "true") throw ApiError.badRequest("Form Workflow Plan Conditions are disabled", "FORM_WORKFLOW_PLAN_DISABLED");
    planVersion = await db.form_workflow_plan_versions.findFirst({ where: { id: release.form_workflow_plan_version_id, tenant_id: release.tenant_id } });
    if (!planVersion || planVersion.document_type_id !== release.document_type_id || planVersion.base_workflow_id !== release.base_workflow_id || planVersion.form_schema_version_id !== release.form_schema_version_id || !release.form_schema_version?.compiled_schema_json || !release.base_workflow) {
      throw ApiError.badRequest("Form Workflow Plan dependencies do not match the release", "FORM_WORKFLOW_PLAN_DEPENDENCY_INVALID");
    }
    const compiledSchema = release.form_schema_version.compiled_schema_json as { field_catalog?: Array<{ key: string; type: string; sensitive?: boolean }> };
    planCompilation = compileFormWorkflowPlan({ definition: planVersion.definition_json, fieldCatalog: compiledSchema.field_catalog ?? [], baseBlocks: release.base_workflow.blocks });
  }
  let integrationMapping: Awaited<ReturnType<typeof db.integration_mapping_versions.findFirst>> = null;
  let integrationCompilation: ReturnType<typeof compileIntegrationMapping> | null = null;
  const compiledFieldCatalog = (release.form_schema_version?.compiled_schema_json as { field_catalog?: Array<{ key: string; type: string; reference_source?: string }> } | null)?.field_catalog ?? [];
  const integrationReferenceSources = [...new Set(compiledFieldCatalog.filter((field) => field.type === "REFERENCE" && field.reference_source?.startsWith("ERP_")).map((field) => field.reference_source!))].sort();
  let referenceDataDependencies: Array<{ source_key: string; config_hash: string }> = [];
  if (release.integration_mapping_version_id) {
    if (env.ERP_INTEGRATION_ENABLED !== "true") throw ApiError.badRequest("ERP Integration is disabled", "ERP_INTEGRATION_DISABLED");
    integrationMapping = await db.integration_mapping_versions.findFirst({ where: { id: release.integration_mapping_version_id, tenant_id: release.tenant_id, document_type_id: release.document_type_id } });
    if (!integrationMapping) throw ApiError.badRequest("Integration Mapping does not match the release", "INTEGRATION_MAPPING_DEPENDENCY_INVALID");
    integrationCompilation = compileIntegrationMapping({ requestMapping: integrationMapping.request_mapping_json, responseMapping: integrationMapping.response_mapping_json, connectorContractVersion: integrationMapping.connector_contract_version });
    validateReleaseSources(integrationMapping.request_mapping_json, compiledFieldCatalog, integrationCompilation.references);
    if (integrationMapping.status === ConfigVersionStatus.RETIRED ||
        (integrationMapping.status === ConfigVersionStatus.PUBLISHED && integrationMapping.mapping_hash !== integrationCompilation.mappingHash)) {
      throw ApiError.conflict("Integration mapping is retired or changed", "INTEGRATION_MAPPING_VERSION_CONFLICT");
    }
    const connection = await db.integration_connections.findFirst({ where: { id: integrationMapping.integration_connection_id, tenant_id: release.tenant_id, status: "ACTIVE" } });
    if (!connection?.base_url) throw ApiError.badRequest("An active Integration Connection is required", "REFERENCE_DATA_CONNECTION_REQUIRED");
    approvedDestination({ tenantId: release.tenant_id, connectionId: connection.id, baseUrl: connection.base_url, credentialReference: connection.credential_reference });
    if (integrationReferenceSources.length) {
      referenceDataDependencies = integrationReferenceSources.map((sourceKey) => { const compiled = compileReferenceSourceConfig(connection.config_json, sourceKey); return { source_key: sourceKey, config_hash: compiled.config_hash }; });
    }
  }
  if (integrationReferenceSources.length && !integrationMapping) throw ApiError.badRequest("ERP Reference fields require a pinned Integration Mapping", "REFERENCE_DATA_MAPPING_REQUIRED");

  const manifest = {
    schema: "document-type-release-manifest/v1",
    tenant_id: release.tenant_id,
    document_type_id: release.document_type_id,
    version_no: release.version_no,
    creation_mode: release.creation_mode,
    form_schema: release.form_schema_version
      ? { id: release.form_schema_version.id, hash: release.form_schema_version.definition_hash }
      : null,
    template: release.template_version
      ? { id: release.template_version.id, hash: release.template_version.source_sha256 }
      : null,
    base_workflow: isFormMode ? workflowManifest(release.base_workflow) : null,
    form_workflow_plan: planVersion && planCompilation ? { id: planVersion.id, version_no: planVersion.version_no, hash: planCompilation.planHash, compiler_version: planCompilation.compilerVersion } : null,
    integration_mapping: integrationMapping && integrationCompilation ? { id: integrationMapping.id, version_no: integrationMapping.version_no, hash: integrationCompilation.mappingHash, contract_version: integrationMapping.connector_contract_version, reference_data: referenceDataDependencies } : null,
  };
  const compiled = canonicalizeJson(manifest);
  return { manifest: compiled.value, hash: compiled.hash, planVersion, planCompilation, integrationMapping, integrationCompilation };
}

export const documentTypeReleaseService = {
  async getConfiguration(tenantId: number, documentTypeId: number) {
    const documentType = await prisma.document_types.findFirst({ where: { id: documentTypeId, tenant_id: tenantId }, select: { id: true, code: true, name: true, is_active: true } });
    if (!documentType) throw ApiError.notFound("Document type not found", "DOCUMENT_TYPE_NOT_FOUND");
    const configuration = await dynamicFormFoundationRepository.findConfiguration(tenantId, documentTypeId);
    return { documentType, configuration };
  },

  list(tenantId: number, documentTypeId: number) {
    return prisma.document_type_releases.findMany({
      where: { tenant_id: tenantId, document_type_id: documentTypeId },
      orderBy: { version_no: "desc" },
    });
  },

  async get(tenantId: number, documentTypeId: number, releaseId: number) {
    const release = await dynamicFormFoundationRepository.findRelease(tenantId, releaseId);
    if (!release || release.document_type_id !== documentTypeId) throw ApiError.notFound("Release not found", "RELEASE_NOT_FOUND");
    return release;
  },

  async validateDraft(tenantId: number, documentTypeId: number, releaseId: number, expectedLockVersion: number) {
    const release = await dynamicFormFoundationRepository.findRelease(tenantId, releaseId);
    if (!release || release.document_type_id !== documentTypeId) throw ApiError.notFound("Release not found", "RELEASE_NOT_FOUND");
    if (release.status !== DocumentTypeReleaseStatus.DRAFT) throw ApiError.conflict("Only Draft releases can be validated", "RELEASE_IMMUTABLE");
    if (release.lock_version !== expectedLockVersion) throw ApiError.conflict("Release changed; reload before validating", "RELEASE_LOCK_CONFLICT");
    const compiled = await compileRelease(release);
    return { valid: true, releaseHash: compiled.hash, dependencyManifest: compiled.manifest, compilerVersion: RELEASE_COMPILER_VERSION };
  },

  async createDraft(tenantId: number, documentTypeId: number, actorId: number, input: DraftReleaseInput) {
    try {
      return await prisma.$transaction(async (tx) => {
        await requireTenantActor(tx, tenantId, actorId);
        const documentType = await tx.document_types.findFirst({ where: { id: documentTypeId, tenant_id: tenantId }, select: { id: true } });
        if (!documentType) throw ApiError.notFound("Document type not found", "DOCUMENT_TYPE_NOT_FOUND");
        const latest = await tx.document_type_releases.aggregate({
          where: { tenant_id: tenantId, document_type_id: documentTypeId },
          _max: { version_no: true },
        });
        const release = await tx.document_type_releases.create({
          data: {
            tenant_id: tenantId,
            document_type_id: documentTypeId,
            version_no: (latest._max.version_no ?? 0) + 1,
            creation_mode: input.creationMode,
            base_workflow_id: input.baseWorkflowId ?? null,
            form_schema_version_id: input.formSchemaVersionId ?? null,
            template_version_id: input.templateVersionId ?? null,
            form_workflow_plan_version_id: input.formWorkflowPlanVersionId ?? null,
            integration_mapping_version_id: input.integrationMappingVersionId ?? null,
          },
        });
        await tx.document_type_configurations.upsert({
          where: { tenant_id_document_type_id: { tenant_id: tenantId, document_type_id: documentTypeId } },
          update: {},
          create: { tenant_id: tenantId, document_type_id: documentTypeId },
        });
        await dynamicFormAuditService.record(tx, {
          tenantId,
          aggregateType: "document_type_release",
          aggregateId: release.id,
          event: "document_type.release_created",
          actorId,
          metadata: { document_type_id: documentTypeId, version_no: release.version_no, creation_mode: release.creation_mode },
        });
        return release;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (isUniqueConflict(error)) throw ApiError.conflict("A concurrent release draft was created; retry", "RELEASE_VERSION_CONFLICT");
      throw error;
    }
  },

  async clone(input: { tenantId: number; documentTypeId: number; sourceReleaseId: number; actorId: number; idempotencyKey: string }) {
    return prisma.$transaction(async (tx) => {
      await requireTenantActor(tx, input.tenantId, input.actorId);
      const existingAudit = await tx.dynamic_form_audit_events.findFirst({ where: { tenant_id: input.tenantId, aggregate_type: "document_type_release", event: "document_type.release_created", metadata_json: { path: ["idempotency_key"], equals: input.idempotencyKey } } });
      if (existingAudit) {
        const existing = await tx.document_type_releases.findFirst({ where: { id: Number(existingAudit.aggregate_id), tenant_id: input.tenantId, document_type_id: input.documentTypeId } });
        if (existing) return existing;
      }
      const source = await tx.document_type_releases.findFirst({ where: { id: input.sourceReleaseId, tenant_id: input.tenantId, document_type_id: input.documentTypeId } });
      if (!source || source.status === DocumentTypeReleaseStatus.DRAFT) throw ApiError.badRequest("Only a Published or Retired release can be cloned", "RELEASE_CLONE_SOURCE_INVALID");
      const latestRelease = await tx.document_type_releases.aggregate({ where: { tenant_id: input.tenantId, document_type_id: input.documentTypeId }, _max: { version_no: true } });
      let formSchemaVersionId = source.form_schema_version_id; let templateVersionId = source.template_version_id; let planVersionId = source.form_workflow_plan_version_id; let mappingVersionId = source.integration_mapping_version_id;
      if (source.form_schema_version_id) {
        const current = await tx.form_definition_versions.findFirstOrThrow({ where: { id: source.form_schema_version_id, tenant_id: input.tenantId } });
        const latest = await tx.form_definition_versions.aggregate({ where: { tenant_id: input.tenantId, form_definition_id: current.form_definition_id }, _max: { version_no: true } });
        const clone = await tx.form_definition_versions.create({ data: { tenant_id: input.tenantId, form_definition_id: current.form_definition_id, version_no: (latest._max.version_no ?? 0) + 1, definition_json: current.definition_json, compiled_schema_json: current.compiled_schema_json ?? Prisma.DbNull, definition_hash: current.definition_hash, dependency_manifest_json: current.dependency_manifest_json } }); formSchemaVersionId = clone.id;
      }
      if (source.template_version_id) {
        const current = await tx.document_template_versions.findFirstOrThrow({ where: { id: source.template_version_id, tenant_id: input.tenantId } });
        const latest = await tx.document_template_versions.aggregate({ where: { tenant_id: input.tenantId, template_id: current.template_id }, _max: { version_no: true } });
        const clone = await tx.document_template_versions.create({ data: { tenant_id: input.tenantId, template_id: current.template_id, version_no: (latest._max.version_no ?? 0) + 1, source_storage_key: current.source_storage_key, source_sha256: current.source_sha256, source_size: current.source_size, placeholder_manifest_json: asInputJson(current.placeholder_manifest_json), binding_config_json: current.binding_config_json === null ? Prisma.JsonNull : asInputJson(current.binding_config_json), generation_config_json: current.generation_config_json === null ? Prisma.JsonNull : asInputJson(current.generation_config_json) } }); templateVersionId = clone.id;
      }
      if (source.form_workflow_plan_version_id) {
        const current = await tx.form_workflow_plan_versions.findFirstOrThrow({ where: { id: source.form_workflow_plan_version_id, tenant_id: input.tenantId } });
        const latest = await tx.form_workflow_plan_versions.aggregate({ where: { tenant_id: input.tenantId, document_type_id: input.documentTypeId, base_workflow_id: current.base_workflow_id }, _max: { version_no: true } });
        const clone = await tx.form_workflow_plan_versions.create({ data: { tenant_id: input.tenantId, document_type_id: input.documentTypeId, base_workflow_id: current.base_workflow_id, form_schema_version_id: formSchemaVersionId!, version_no: (latest._max.version_no ?? 0) + 1, definition_json: current.definition_json, assignment_policy_json: current.assignment_policy_json } }); planVersionId = clone.id;
      }
      if (source.integration_mapping_version_id) {
        const current = await tx.integration_mapping_versions.findFirstOrThrow({ where: { id: source.integration_mapping_version_id, tenant_id: input.tenantId } });
        const latest = await tx.integration_mapping_versions.aggregate({ where: { tenant_id: input.tenantId, document_type_id: input.documentTypeId, integration_connection_id: current.integration_connection_id }, _max: { version_no: true } });
        const clone = await tx.integration_mapping_versions.create({ data: { tenant_id: input.tenantId, document_type_id: input.documentTypeId, integration_connection_id: current.integration_connection_id, version_no: (latest._max.version_no ?? 0) + 1, trigger: current.trigger, request_mapping_json: current.request_mapping_json, response_mapping_json: current.response_mapping_json, required_response_references_json: current.required_response_references_json, connector_contract_version: current.connector_contract_version } }); mappingVersionId = clone.id;
      }
      const release = await tx.document_type_releases.create({ data: { tenant_id: input.tenantId, document_type_id: input.documentTypeId, version_no: (latestRelease._max.version_no ?? 0) + 1, creation_mode: source.creation_mode, base_workflow_id: source.base_workflow_id, form_schema_version_id: formSchemaVersionId, template_version_id: templateVersionId, form_workflow_plan_version_id: planVersionId, integration_mapping_version_id: mappingVersionId } });
      await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "document_type_release", aggregateId: release.id, event: "document_type.release_created", actorId: input.actorId, metadata: { source_release_id: source.id, version_no: release.version_no, idempotency_key: input.idempotencyKey } });
      return release;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },

  async updateDraft(tenantId: number, releaseId: number, actorId: number, expectedLockVersion: number, input: Partial<DraftReleaseInput>) {
    return prisma.$transaction(async (tx) => {
      await requireTenantActor(tx, tenantId, actorId);
      const before = await tx.document_type_releases.findFirst({ where: { id: releaseId, tenant_id: tenantId } });
      if (!before) throw ApiError.notFound("Release not found", "RELEASE_NOT_FOUND");
      if (before.status !== DocumentTypeReleaseStatus.DRAFT) throw ApiError.conflict("Published releases are immutable", "RELEASE_IMMUTABLE");
      const updated = await tx.document_type_releases.updateMany({
        where: { id: releaseId, tenant_id: tenantId, status: DocumentTypeReleaseStatus.DRAFT, lock_version: expectedLockVersion },
        data: {
          ...(input.creationMode !== undefined ? { creation_mode: input.creationMode } : {}),
          ...(input.baseWorkflowId !== undefined ? { base_workflow_id: input.baseWorkflowId } : {}),
          ...(input.formSchemaVersionId !== undefined ? { form_schema_version_id: input.formSchemaVersionId } : {}),
          ...(input.templateVersionId !== undefined ? { template_version_id: input.templateVersionId } : {}),
          ...(input.formWorkflowPlanVersionId !== undefined ? { form_workflow_plan_version_id: input.formWorkflowPlanVersionId } : {}),
          ...(input.integrationMappingVersionId !== undefined ? { integration_mapping_version_id: input.integrationMappingVersionId } : {}),
          release_hash: null,
          compiler_version: null,
          dependency_manifest_json: {},
          lock_version: { increment: 1 },
        },
      });
      if (updated.count !== 1) throw ApiError.conflict("Release draft changed; reload before saving", "RELEASE_LOCK_CONFLICT");
      const after = await tx.document_type_releases.findFirstOrThrow({ where: { id: releaseId, tenant_id: tenantId } });
      await dynamicFormAuditService.record(tx, {
        tenantId,
        aggregateType: "document_type_release",
        aggregateId: releaseId,
        event: "document_type.release_updated",
        actorId,
        beforeHash: before.release_hash,
        afterHash: after.release_hash,
        metadata: { expected_lock_version: expectedLockVersion, lock_version: after.lock_version },
      });
      return after;
    });
  },

  async publish(input: {
    tenantId: number;
    documentTypeId: number;
    releaseId: number;
    actorId: number;
    expectedReleaseLockVersion: number;
    expectedConfigurationLockVersion: number;
    idempotencyKey: string;
  }) {
    return prisma.$transaction(async (tx) => {
      await requireTenantActor(tx, input.tenantId, input.actorId);
      const existingAudit = await tx.dynamic_form_audit_events.findFirst({
        where: {
          tenant_id: input.tenantId,
          aggregate_type: "document_type_release",
          aggregate_id: String(input.releaseId),
          event: "document_type.release_published",
          metadata_json: { path: ["idempotency_key"], equals: input.idempotencyKey },
        },
      });
      if (existingAudit) {
        const existing = await tx.document_type_releases.findFirst({ where: { id: input.releaseId, tenant_id: input.tenantId } });
        if (existing?.status === DocumentTypeReleaseStatus.PUBLISHED) return existing;
      }

      const configuration = await tx.document_type_configurations.upsert({
        where: { tenant_id_document_type_id: { tenant_id: input.tenantId, document_type_id: input.documentTypeId } },
        update: {},
        create: { tenant_id: input.tenantId, document_type_id: input.documentTypeId },
      });
      const expectedConfigurationLockVersion = configuration.lock_version === 1 && input.expectedConfigurationLockVersion === 0
        ? 1
        : input.expectedConfigurationLockVersion;
      const configClaim = await tx.document_type_configurations.updateMany({
        where: { id: configuration.id, tenant_id: input.tenantId, lock_version: expectedConfigurationLockVersion },
        data: { lock_version: { increment: 1 } },
      });
      if (configClaim.count !== 1) throw ApiError.conflict("Document type configuration changed", "CONFIGURATION_LOCK_CONFLICT");

      const claim = await tx.document_type_releases.updateMany({
        where: {
          id: input.releaseId,
          tenant_id: input.tenantId,
          document_type_id: input.documentTypeId,
          status: DocumentTypeReleaseStatus.DRAFT,
          lock_version: input.expectedReleaseLockVersion,
        },
        data: { lock_version: { increment: 1 } },
      });
      if (claim.count !== 1) throw ApiError.conflict("Release changed or is not a Draft", "RELEASE_LOCK_CONFLICT");

      const release = await dynamicFormFoundationRepository.findRelease(input.tenantId, input.releaseId, tx);
      if (!release || release.document_type_id !== input.documentTypeId) throw ApiError.notFound("Release not found", "RELEASE_NOT_FOUND");
      const compiled = await compileRelease(release, tx);
      const now = new Date();

      if (configuration.current_release_id) {
        await tx.document_type_releases.updateMany({
          where: { id: configuration.current_release_id, tenant_id: input.tenantId, status: DocumentTypeReleaseStatus.PUBLISHED },
          data: { status: DocumentTypeReleaseStatus.RETIRED },
        });
      }
      if (release.form_schema_version_id) {
        await tx.form_definition_versions.updateMany({
          where: { id: release.form_schema_version_id, tenant_id: input.tenantId, status: ConfigVersionStatus.DRAFT },
          data: { status: ConfigVersionStatus.PUBLISHED, published_by: input.actorId, published_at: now },
        });
      }
      if (release.template_version_id) {
        await tx.document_template_versions.updateMany({
          where: { id: release.template_version_id, tenant_id: input.tenantId, status: ConfigVersionStatus.DRAFT },
          data: { status: ConfigVersionStatus.PUBLISHED, published_by: input.actorId, published_at: now },
        });
      }
      if (compiled.planVersion && compiled.planCompilation) {
        await tx.form_workflow_plan_versions.update({
          where: { id: compiled.planVersion.id },
          data: { status: ConfigVersionStatus.PUBLISHED, compiled_plan_json: asInputJson(compiled.planCompilation.compiledPlan), dependency_manifest_json: asInputJson(compiled.planCompilation.dependencyManifest), plan_hash: compiled.planCompilation.planHash, compiler_version: compiled.planCompilation.compilerVersion, published_by: input.actorId, published_at: now },
        });
      }
      if (compiled.integrationMapping?.status === ConfigVersionStatus.DRAFT && compiled.integrationCompilation) {
        const publishedMapping = await tx.integration_mapping_versions.updateMany({
          where: { id: compiled.integrationMapping.id, tenant_id: input.tenantId, document_type_id: input.documentTypeId,
            status: ConfigVersionStatus.DRAFT, lock_version: compiled.integrationMapping.lock_version },
          data: { lock_version: { increment: 1 }, status: ConfigVersionStatus.PUBLISHED, response_mapping_json: asInputJson(canonicalizeJson({ references: compiled.integrationCompilation.references }).value), required_response_references_json: compiled.integrationCompilation.references.filter((item) => item.required).map((item) => item.key), mapping_hash: compiled.integrationCompilation.mappingHash, published_by: input.actorId, published_at: now } });
        if (publishedMapping.count !== 1) throw ApiError.conflict("Mapping changed during publication", "INTEGRATION_MAPPING_VERSION_CONFLICT");
      }
      const published = await tx.document_type_releases.update({
        where: { id: release.id },
        data: {
          status: DocumentTypeReleaseStatus.PUBLISHED,
          dependency_manifest_json: asInputJson(compiled.manifest),
          compiler_version: RELEASE_COMPILER_VERSION,
          release_hash: compiled.hash,
          published_by: input.actorId,
          published_at: now,
        },
      });
      await tx.document_type_configurations.update({
        where: { id: configuration.id },
        data: { current_release_id: published.id },
      });
      await dynamicFormAuditService.record(tx, {
        tenantId: input.tenantId,
        aggregateType: "document_type_release",
        aggregateId: published.id,
        event: "document_type.release_published",
        actorId: input.actorId,
        afterHash: published.release_hash,
        metadata: {
          idempotency_key: input.idempotencyKey,
          document_type_id: input.documentTypeId,
          version_no: published.version_no,
          release_hash: published.release_hash,
        },
      });
      return published;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },
};
