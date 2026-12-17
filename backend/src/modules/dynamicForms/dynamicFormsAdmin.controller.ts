import { getMyRecord, listMyRecords, myRecordFilters } from "./myRecords.service";
import { listRequestCatalog } from "./requestCatalog.service";
import type { Request, Response } from "express";
import { DocumentCreationMode } from "@prisma/client";
import { z } from "zod";
import { documentTypeReleaseService } from "./documentTypeRelease.service";
import { formDefinitionService } from "./formDefinition.service";
import { compileFormSchema } from "./formSchema.compiler";
import { formInstanceService } from "./formInstance.service";
import { documentTypesService } from "../documentTypes/documentTypes.service";
import { documentTemplateService } from "./documentTemplate.service";
import { documentGenerationService } from "./documentGeneration.service";
import { formMaterializationService } from "./formMaterialization.service";
import { formWorkflowPlanService } from "./formWorkflowPlan.service";
import { formAttachmentService } from "./formAttachment.service";
import { referenceDataService } from "./referenceData.service";

const positiveId = z.coerce.number().int().positive();
const lockVersion = z.number().int().nonnegative();
const nullableId = z.number().int().positive().nullable().optional();
const releaseBody = z.object({
  creation_mode: z.nativeEnum(DocumentCreationMode),
  base_workflow_id: nullableId,
  form_schema_version_id: nullableId,
  template_version_id: nullableId,
  form_workflow_plan_version_id: nullableId,
  integration_mapping_version_id: nullableId,
}).strict();

function releaseInput(body: z.infer<typeof releaseBody>) {
  return {
    creationMode: body.creation_mode,
    baseWorkflowId: body.base_workflow_id,
    formSchemaVersionId: body.form_schema_version_id,
    templateVersionId: body.template_version_id,
    formWorkflowPlanVersionId: body.form_workflow_plan_version_id,
    integrationMappingVersionId: body.integration_mapping_version_id,
  };
}

function partialReleaseInput(body: Partial<z.infer<typeof releaseBody>>) {
  return {
    ...(body.creation_mode !== undefined ? { creationMode: body.creation_mode } : {}),
    ...(body.base_workflow_id !== undefined ? { baseWorkflowId: body.base_workflow_id } : {}),
    ...(body.form_schema_version_id !== undefined ? { formSchemaVersionId: body.form_schema_version_id } : {}),
    ...(body.template_version_id !== undefined ? { templateVersionId: body.template_version_id } : {}),
    ...(body.form_workflow_plan_version_id !== undefined ? { formWorkflowPlanVersionId: body.form_workflow_plan_version_id } : {}),
    ...(body.integration_mapping_version_id !== undefined ? { integrationMappingVersionId: body.integration_mapping_version_id } : {}),
  };
}

export const dynamicFormsAdminController = {
  async configuration(req: Request, res: Response) {
    const data = await documentTypeReleaseService.getConfiguration(req.auth!.tenantId, positiveId.parse(req.params.id));
    res.json({ success: true, data });
  },
  async listReleases(req: Request, res: Response) {
    const data = await documentTypeReleaseService.list(req.auth!.tenantId, positiveId.parse(req.params.id));
    res.json({ success: true, data });
  },
  async getRelease(req: Request, res: Response) {
    const data = await documentTypeReleaseService.get(req.auth!.tenantId, positiveId.parse(req.params.id), positiveId.parse(req.params.releaseId));
    res.json({ success: true, data });
  },
  async createRelease(req: Request, res: Response) {
    const body = releaseBody.parse(req.body);
    const data = await documentTypeReleaseService.createDraft(req.auth!.tenantId, positiveId.parse(req.params.id), req.auth!.userId, releaseInput(body));
    res.status(201).json({ success: true, data });
  },
  async updateRelease(req: Request, res: Response) {
    const body = releaseBody.partial().extend({ expected_lock_version: lockVersion }).strict().parse(req.body);
    const { expected_lock_version, ...release } = body;
    const data = await documentTypeReleaseService.updateDraft(
      req.auth!.tenantId,
      positiveId.parse(req.params.releaseId),
      req.auth!.userId,
      expected_lock_version,
      partialReleaseInput(release),
    );
    res.json({ success: true, data });
  },
  async validateRelease(req: Request, res: Response) {
    const body = z.object({ expected_lock_version: lockVersion }).strict().parse(req.body);
    const data = await documentTypeReleaseService.validateDraft(req.auth!.tenantId, positiveId.parse(req.params.id), positiveId.parse(req.params.releaseId), body.expected_lock_version);
    res.json({ success: true, data });
  },
  async publishRelease(req: Request, res: Response) {
    const body = z.object({
      expected_lock_version: lockVersion,
      expected_configuration_lock_version: lockVersion,
      idempotency_key: z.string().min(8).max(160),
    }).strict().parse(req.body);
    const data = await documentTypeReleaseService.publish({
      tenantId: req.auth!.tenantId,
      documentTypeId: positiveId.parse(req.params.id),
      releaseId: positiveId.parse(req.params.releaseId),
      actorId: req.auth!.userId,
      expectedReleaseLockVersion: body.expected_lock_version,
      expectedConfigurationLockVersion: body.expected_configuration_lock_version,
      idempotencyKey: body.idempotency_key,
    });
    res.json({ success: true, data });
  },
  async cloneRelease(req: Request, res: Response) {
    const body = z.object({ idempotency_key: z.string().min(8).max(160) }).strict().parse(req.body);
    const data = await documentTypeReleaseService.clone({ tenantId: req.auth!.tenantId, documentTypeId: positiveId.parse(req.params.id), sourceReleaseId: positiveId.parse(req.params.releaseId), actorId: req.auth!.userId, idempotencyKey: body.idempotency_key });
    res.status(201).json({ success: true, data });
  },
  async getFormDefinition(req: Request, res: Response) {
    const data = await formDefinitionService.findByDocumentType(req.auth!.tenantId, positiveId.parse(req.params.documentTypeId));
    res.json({ success: true, data });
  },
  async createFormDefinition(req: Request, res: Response) {
    const body = z.object({ document_type_id: positiveId, code: z.string(), name: z.string() }).strict().parse(req.body);
    const data = await formDefinitionService.create(req.auth!.tenantId, body.document_type_id, req.auth!.userId, { code: body.code, name: body.name });
    res.status(201).json({ success: true, data });
  },
  async createFormVersion(req: Request, res: Response) {
    const body = z.object({ definition_json: z.unknown() }).strict().parse(req.body);
    const data = await formDefinitionService.createVersion(req.auth!.tenantId, positiveId.parse(req.params.id), req.auth!.userId, body.definition_json);
    res.status(201).json({ success: true, data });
  },
  async getFormVersion(req: Request, res: Response) {
    const data = await formDefinitionService.getVersion(req.auth!.tenantId, positiveId.parse(req.params.id));
    res.json({ success: true, data });
  },
  async updateFormVersion(req: Request, res: Response) {
    const body = z.object({ expected_lock_version: lockVersion, definition_json: z.unknown() }).strict().parse(req.body);
    const data = await formDefinitionService.updateDraftVersion({
      tenantId: req.auth!.tenantId,
      versionId: positiveId.parse(req.params.id),
      actorId: req.auth!.userId,
      expectedLockVersion: body.expected_lock_version,
      definitionJson: body.definition_json,
    });
    res.json({ success: true, data });
  },
  async compileFormVersion(req: Request, res: Response) {
    const body = z.object({ expected_lock_version: lockVersion, expected_definition_hash: z.string().regex(/^[a-f0-9]{64}$/) }).strict().parse(req.body);
    const version = await formDefinitionService.getVersion(req.auth!.tenantId, positiveId.parse(req.params.id));
    if (version.definition_hash !== body.expected_definition_hash) {
      const { ApiError } = await import("../../core/errors/api-error");
      throw ApiError.conflict("Form source changed during compile", "FORM_COMPILE_STALE");
    }
    const compiled = compileFormSchema(version.definition_json);
    const data = await formDefinitionService.storeCompiledDraft({
      tenantId: req.auth!.tenantId,
      versionId: version.id,
      actorId: req.auth!.userId,
      expectedLockVersion: body.expected_lock_version,
      expectedDefinitionHash: body.expected_definition_hash,
      compiledSchema: compiled.compiledSchema,
      dependencyManifest: compiled.dependencyManifest,
    });
    res.json({ success: true, data: { version: data, compiled_hash: compiled.compiledHash, dependency_hash: compiled.dependencyHash } });
  },
  async formVersionDependencies(req: Request, res: Response) {
    const data = await formDefinitionService.dependencies(req.auth!.tenantId, positiveId.parse(req.params.id));
    res.json({ success: true, data });
  },
  async previewFormVersion(req: Request, res: Response) {
    const body = z.object({ sample_data: z.unknown() }).strict().parse(req.body);
    const data = await formDefinitionService.preview(req.auth!.tenantId, positiveId.parse(req.params.id), body.sample_data);
    res.json({ success: true, data });
  },
  async getDocumentTemplate(req: Request, res: Response) {
    const data = await documentTemplateService.getByDocumentType(req.auth!.tenantId, positiveId.parse(req.params.documentTypeId));
    res.json({ success: true, data });
  },
  async uploadDocumentTemplateVersion(req: Request, res: Response) {
    const body = z.object({
      document_type_id: positiveId,
      file_name: z.string().min(1).max(200),
      file_base64: z.string().min(4).max(14_000_000),
    }).strict().parse(req.body);
    const data = await documentTemplateService.uploadVersion({
      tenantId: req.auth!.tenantId,
      documentTypeId: body.document_type_id,
      actorId: req.auth!.userId,
      fileName: body.file_name,
      base64: body.file_base64,
    });
    res.status(201).json({ success: true, data });
  },
  async getDocumentTemplateVersion(req: Request, res: Response) {
    const data = await documentTemplateService.getVersion(req.auth!.tenantId, positiveId.parse(req.params.id));
    res.json({ success: true, data });
  },
  async bindDocumentTemplateVersion(req: Request, res: Response) {
    const body = z.object({
      expected_lock_version: lockVersion,
      binding_config: z.unknown().optional(),
      generation_config: z.unknown().optional(),
    }).strict().parse(req.body);
    const data = await documentTemplateService.bindDraft({
      tenantId: req.auth!.tenantId,
      versionId: positiveId.parse(req.params.id),
      actorId: req.auth!.userId,
      expectedLockVersion: body.expected_lock_version,
      bindingConfig: body.binding_config,
      generationConfig: body.generation_config,
    });
    res.json({ success: true, data });
  },
  async previewDocumentTemplateVersion(req: Request, res: Response) {
    const body = z.object({ release_id: positiveId, sample_data: z.unknown(), system_context: z.unknown().optional() }).strict().parse(req.body);
    const data = await documentTemplateService.preview({ tenantId: req.auth!.tenantId, versionId: positiveId.parse(req.params.id), releaseId: body.release_id, sampleData: body.sample_data, systemContext: body.system_context });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="template-${req.params.id}-preview.pdf"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Artifact-Purpose", "PREVIEW");
    res.setHeader("X-Preview-SHA256", data.sha256);
    res.setHeader("X-Preview-Page-Count", String(data.pageCount));
    res.setHeader("X-Canonical-Data-Hash", data.canonicalDataHash);
    res.send(data.bytes);
  },
  async generateFormDraftFromTemplate(req: Request, res: Response) {
    const body = z.object({ idempotency_key: z.string().min(8).max(160) }).strict().parse(req.body);
    const data = await documentTemplateService.generateFormDraft({
      tenantId: req.auth!.tenantId,
      versionId: positiveId.parse(req.params.id),
      actorId: req.auth!.userId,
      idempotencyKey: body.idempotency_key,
    });
    res.status(201).json({ success: true, data });
  },
  async myRecords(req: Request, res: Response) {
    const data = await listMyRecords(req.auth!.tenantId, req.auth!.userId, myRecordFilters.parse(req.query));
    res.json({ success: true, data });
  },
  async myRecord(req: Request, res: Response) {
    const data = await getMyRecord(req.auth!.tenantId, req.auth!.userId, positiveId.max(2147483647).parse(req.params.id));
    res.json({ success: true, data });
  },
  async availableFormDocumentTypes(req: Request, res: Response) {
    if (req.query.catalog === "1") {
      const data = await listRequestCatalog(req.auth!.tenantId, req.auth!.userId);
      res.json({ success: true, data });
      return;
    }
    const documentTypes = await documentTypesService.getDocumentTypes(req.auth!.tenantId, { is_active: true }, req.auth!.userId, "create");
    const configurations = await Promise.all(documentTypes.map(async (documentType) => {
      const configuration = await documentTypeReleaseService.getConfiguration(req.auth!.tenantId, documentType.id);
      const release = configuration.configuration?.current_release;
      return release && release.status === "PUBLISHED" && release.creation_mode !== "UPLOAD_ONLY" ? { ...documentType, creation_mode: release.creation_mode, release_version: release.version_no } : null;
    }));
    res.json({ success: true, data: configurations.filter(Boolean) });
  },
  async createFormInstance(req: Request, res: Response) {
    const body = z.object({ document_type_id: positiveId }).strict().parse(req.body);
    const allowed = await documentTypesService.getDocumentTypes(req.auth!.tenantId, { is_active: true }, req.auth!.userId, "create");
    if (!allowed.some((item) => item.id === body.document_type_id)) {
      const { ApiError } = await import("../../core/errors/api-error");
      throw ApiError.forbidden("Document Type create policy denied", "DOCUMENT_TYPE_CREATE_DENIED");
    }
    const data = await formInstanceService.createDraft({ tenantId: req.auth!.tenantId, documentTypeId: body.document_type_id, ownerId: req.auth!.userId });
    res.status(201).json({ success: true, data });
  },
  async getFormInstance(req: Request, res: Response) {
    const data = await formInstanceService.get(req.auth!.tenantId, positiveId.parse(req.params.id), req.auth!.userId);
    res.json({ success: true, data });
  },
  async listFormReferenceData(req: Request, res: Response) {
    const query = z.object({ q: z.string().max(100).optional(), cursor: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(100).optional() }).strict().parse(req.query);
    const source = z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/).parse(req.params.sourceKey);
    const data = await referenceDataService.listForInstance({ tenantId: req.auth!.tenantId, instanceId: positiveId.parse(req.params.id), actorId: req.auth!.userId, sourceKey: source, query: query.q, cursor: query.cursor, limit: query.limit });
    res.json({ success: true, data });
  },
  async saveFormInstance(req: Request, res: Response) {
    const body = z.object({ expected_lock_version: lockVersion, user_input: z.unknown() }).strict().parse(req.body);
    const data = await formInstanceService.saveUserInput({ tenantId: req.auth!.tenantId, instanceId: positiveId.parse(req.params.id), actorId: req.auth!.userId, expectedLockVersion: body.expected_lock_version, userInput: body.user_input });
    res.json({ success: true, data });
  },
  async validateFormInstance(req: Request, res: Response) {
    const body = z.object({ user_input: z.unknown() }).strict().parse(req.body);
    const data = await formInstanceService.validateUserInput(req.auth!.tenantId, positiveId.parse(req.params.id), req.auth!.userId, body.user_input);
    res.json({ success: true, data: { valid: data.valid, issues: data.issues, computed: data.computed } });
  },
  async generateFormInstance(req: Request, res: Response) {
    const body = z.object({
      expected_lock_version: lockVersion,
      idempotency_key: z.string().min(8).max(160),
      purpose: z.enum(["PREVIEW", "OFFICIAL"]),
    }).strict().parse(req.body);
    const data = await documentGenerationService.request({
      tenantId: req.auth!.tenantId, instanceId: positiveId.parse(req.params.id), actorId: req.auth!.userId,
      expectedLockVersion: body.expected_lock_version, idempotencyKey: body.idempotency_key, purpose: body.purpose,
    });
    res.status(202).json({ success: true, data });
  },
  async formInstanceGenerationStatus(req: Request, res: Response) {
    const data = await documentGenerationService.status(req.auth!.tenantId, positiveId.parse(req.params.id), req.auth!.userId);
    res.json({ success: true, data });
  },
  async formInstanceGenerationArtifact(req: Request, res: Response) {
    const data = await documentGenerationService.artifact({ tenantId: req.auth!.tenantId, instanceId: positiveId.parse(req.params.id), runId: positiveId.parse(req.params.runId), actorId: req.auth!.userId });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="form-${req.params.id}-${data.purpose.toLowerCase()}.pdf"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("ETag", `"${data.sha256}"`);
    if (data.purpose === "PREVIEW") {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Artifact-Purpose", "PREVIEW");
    } else {
      res.setHeader("Cache-Control", "private, max-age=0, must-revalidate");
      res.setHeader("X-Artifact-Purpose", "OFFICIAL");
    }
    res.send(data.bytes);
  },
  async retryFormInstanceGeneration(req: Request, res: Response) {
    const body = z.object({ expected_lock_version: lockVersion, idempotency_key: z.string().min(8).max(160) }).strict().parse(req.body);
    const data = await documentGenerationService.retry({ tenantId: req.auth!.tenantId, instanceId: positiveId.parse(req.params.id), runId: positiveId.parse(req.params.runId), actorId: req.auth!.userId, expectedLockVersion: body.expected_lock_version, idempotencyKey: body.idempotency_key });
    res.status(202).json({ success: true, data });
  },
  async materializeFormInstance(req: Request, res: Response) {
    const body = z.object({ expected_lock_version: lockVersion, idempotency_key: z.string().min(8).max(160), title: z.string().min(1).max(300).optional(), message: z.string().max(2_000).optional() }).strict().parse(req.body);
    const data = await formMaterializationService.materialize({ tenantId: req.auth!.tenantId, instanceId: positiveId.parse(req.params.id), actorId: req.auth!.userId, expectedLockVersion: body.expected_lock_version, idempotencyKey: body.idempotency_key, title: body.title, message: body.message });
    res.status(201).json({ success: true, data });
  },
  async createFormWorkflowPlan(req: Request, res: Response) {
    const body = z.object({ definition_json: z.unknown() }).strict().parse(req.body);
    const data = await formWorkflowPlanService.create({ tenantId: req.auth!.tenantId, releaseId: positiveId.parse(req.params.releaseId), actorId: req.auth!.userId, definition: body.definition_json });
    res.status(201).json({ success: true, data });
  },
  async getFormWorkflowPlan(req: Request, res: Response) {
    const data = await formWorkflowPlanService.get(req.auth!.tenantId, positiveId.parse(req.params.id));
    res.json({ success: true, data });
  },
  async updateFormWorkflowPlan(req: Request, res: Response) {
    const body = z.object({ expected_lock_version: lockVersion, definition_json: z.unknown() }).strict().parse(req.body);
    const data = await formWorkflowPlanService.update({ tenantId: req.auth!.tenantId, id: positiveId.parse(req.params.id), actorId: req.auth!.userId, expectedLockVersion: body.expected_lock_version, definition: body.definition_json });
    res.json({ success: true, data });
  },
  async compileFormWorkflowPlan(req: Request, res: Response) {
    const body = z.object({ expected_lock_version: lockVersion }).strict().parse(req.body);
    const data = await formWorkflowPlanService.compile({ tenantId: req.auth!.tenantId, id: positiveId.parse(req.params.id), actorId: req.auth!.userId, expectedLockVersion: body.expected_lock_version });
    res.json({ success: true, data });
  },
  async testFormWorkflowPlan(req: Request, res: Response) {
    const body = z.object({ sample_data: z.unknown() }).strict().parse(req.body);
    const data = await formWorkflowPlanService.test({ tenantId: req.auth!.tenantId, id: positiveId.parse(req.params.id), sampleData: body.sample_data });
    res.json({ success: true, data });
  },
  async getFormWorkflowPlanResolution(req: Request, res: Response) {
    const id = positiveId.parse(req.params.id);
    const data = await (await import("../../config/prisma")).prisma.form_workflow_plan_resolutions.findFirst({ where: { tenant_id: req.auth!.tenantId, form_instance_id: id } });
    if (!data) { const { ApiError } = await import("../../core/errors/api-error"); throw ApiError.notFound("Form Workflow Plan resolution not found", "FORM_WORKFLOW_PLAN_RESOLUTION_NOT_FOUND"); }
    res.json({ success: true, data });
  },
  async listFormAttachments(req: Request, res: Response) {
    const data = await formAttachmentService.list(req.auth!.tenantId, positiveId.parse(req.params.id), req.auth!.userId);
    res.json({ success: true, data });
  },
  async uploadFormAttachment(req: Request, res: Response) {
    const body = z.object({ field_key: z.string().min(1).max(160).optional(), file_name: z.string().min(1).max(200), mime_type: z.string().min(1).max(160), file_base64: z.string().min(4).max(28_000_000), copy_policy: z.enum(["COPY", "REFERENCE_IMMUTABLE", "REQUIRE_REUPLOAD"]).default("COPY") }).strict().parse(req.body);
    const data = await formAttachmentService.upload({ tenantId: req.auth!.tenantId, instanceId: positiveId.parse(req.params.id), actorId: req.auth!.userId, fieldKey: body.field_key, fileName: body.file_name, mimeType: body.mime_type, base64: body.file_base64, copyPolicy: body.copy_policy });
    res.status(201).json({ success: true, data });
  },
  async withdrawFormAttachment(req: Request, res: Response) {
    const data = await formAttachmentService.withdraw(req.auth!.tenantId, positiveId.parse(req.params.id), positiveId.parse(req.params.attachmentId), req.auth!.userId);
    res.json({ success: true, data });
  },
  async cancelFormInstance(req: Request, res: Response) {
    const body = z.object({ expected_lock_version: lockVersion, draft_only: z.literal(true).optional() }).strict().parse(req.body);
    const data = await formInstanceService.cancel({ draftOnly: body.draft_only, tenantId: req.auth!.tenantId, instanceId: positiveId.parse(req.params.id), actorId: req.auth!.userId, expectedLockVersion: body.expected_lock_version });
    res.json({ success: true, data: body.draft_only ? { id: data.id, status: data.status } : data });
  },
  async migrateFormInstanceRelease(req: Request, res: Response) {
    const body = z.object({ target_release_id: positiveId, expected_lock_version: lockVersion, idempotency_key: z.string().min(8).max(160), apply: z.boolean().default(false) }).strict().parse(req.body);
    const data = await formInstanceService.migrateRelease({ tenantId: req.auth!.tenantId, instanceId: positiveId.parse(req.params.id), actorId: req.auth!.userId, targetReleaseId: body.target_release_id, expectedLockVersion: body.expected_lock_version, idempotencyKey: body.idempotency_key, apply: body.apply });
    res.json({ success: true, data });
  },
  async createFormRevision(req: Request, res: Response) {
    const body = z.object({ idempotency_key: z.string().min(8).max(160) }).strict().parse(req.body);
    const data = await formInstanceService.createRevision({ tenantId: req.auth!.tenantId, sourceInstanceId: positiveId.parse(req.params.id), actorId: req.auth!.userId, idempotencyKey: body.idempotency_key });
    res.status(201).json({ success: true, data });
  },
};
