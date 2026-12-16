import { Router } from "express";
import { authGuard } from "../auth/auth.middleware";
import { requirePermission } from "../../middleware/permission";
import { asyncHandler } from "../../core/utils/asyncHandler";
import { dynamicFormsAdminController as controller } from "./dynamicFormsAdmin.controller";
import { env } from "../../config/env";
import { requireDynamicFormsEnabled } from "./dynamicFormFeature.service";
import { ApiError } from "../../core/errors/api-error";

const requireDocxEnabled = (_req: import("express").Request, _res: import("express").Response, next: import("express").NextFunction) => env.DOCX_TEMPLATE_ENABLED === "true" ? next() : next(ApiError.notFound("DOCX Templates are not enabled", "DOCX_TEMPLATE_DISABLED"));
const requireConditionsEnabled = (_req: import("express").Request, _res: import("express").Response, next: import("express").NextFunction) => env.FORM_WORKFLOW_CONDITIONS_ENABLED === "true" ? next() : next(ApiError.notFound("Form Workflow Conditions are not enabled", "FORM_WORKFLOW_PLAN_DISABLED"));

export const documentTypeConfigurationRouter = Router();
documentTypeConfigurationRouter.use(authGuard);
documentTypeConfigurationRouter.get("/:id/configuration", requireDynamicFormsEnabled, requirePermission("document_type_release", "read"), asyncHandler(controller.configuration));
documentTypeConfigurationRouter.get("/:id/releases", requireDynamicFormsEnabled, requirePermission("document_type_release", "read"), asyncHandler(controller.listReleases));
documentTypeConfigurationRouter.post("/:id/releases", requireDynamicFormsEnabled, requirePermission("document_type_release", "update_draft"), asyncHandler(controller.createRelease));
documentTypeConfigurationRouter.get("/:id/releases/:releaseId", requireDynamicFormsEnabled, requirePermission("document_type_release", "read"), asyncHandler(controller.getRelease));
documentTypeConfigurationRouter.put("/:id/releases/:releaseId", requireDynamicFormsEnabled, requirePermission("document_type_release", "update_draft"), asyncHandler(controller.updateRelease));
documentTypeConfigurationRouter.post("/:id/releases/:releaseId/validate", requireDynamicFormsEnabled, requirePermission("document_type_release", "update_draft"), asyncHandler(controller.validateRelease));
documentTypeConfigurationRouter.post("/:id/releases/:releaseId/publish", requireDynamicFormsEnabled, requirePermission("document_type_release", "publish"), asyncHandler(controller.publishRelease));
documentTypeConfigurationRouter.post("/:id/releases/:releaseId/clone", requireDynamicFormsEnabled, requirePermission("document_type_release", "update_draft"), asyncHandler(controller.cloneRelease));

export const formDefinitionsRouter = Router();
formDefinitionsRouter.use(authGuard);
formDefinitionsRouter.use(requireDynamicFormsEnabled);
formDefinitionsRouter.get("/by-document-type/:documentTypeId", requirePermission("form_definition", "read"), asyncHandler(controller.getFormDefinition));
formDefinitionsRouter.post("/", requirePermission("form_definition", "create"), asyncHandler(controller.createFormDefinition));
formDefinitionsRouter.post("/:id/versions", requirePermission("form_definition", "update_draft"), asyncHandler(controller.createFormVersion));

export const formDefinitionVersionsRouter = Router();
formDefinitionVersionsRouter.use(authGuard);
formDefinitionVersionsRouter.use(requireDynamicFormsEnabled);
formDefinitionVersionsRouter.get("/:id", requirePermission("form_definition", "read"), asyncHandler(controller.getFormVersion));
formDefinitionVersionsRouter.put("/:id", requirePermission("form_definition", "update_draft"), asyncHandler(controller.updateFormVersion));
formDefinitionVersionsRouter.post("/:id/compile", requirePermission("form_definition", "update_draft"), asyncHandler(controller.compileFormVersion));
formDefinitionVersionsRouter.post("/:id/preview", requirePermission("form_definition", "read"), asyncHandler(controller.previewFormVersion));
formDefinitionVersionsRouter.get("/:id/dependencies", requirePermission("form_definition", "read"), asyncHandler(controller.formVersionDependencies));

export const documentTemplatesRouter = Router();
documentTemplatesRouter.use(authGuard);
documentTemplatesRouter.use(requireDynamicFormsEnabled, requireDocxEnabled);
documentTemplatesRouter.get("/by-document-type/:documentTypeId", requirePermission("document_template", "read"), asyncHandler(controller.getDocumentTemplate));
documentTemplatesRouter.post("/versions", requirePermission("document_template", "create"), asyncHandler(controller.uploadDocumentTemplateVersion));

export const documentTemplateVersionsRouter = Router();
documentTemplateVersionsRouter.use(authGuard);
documentTemplateVersionsRouter.use(requireDynamicFormsEnabled, requireDocxEnabled);
documentTemplateVersionsRouter.get("/:id", requirePermission("document_template", "read"), asyncHandler(controller.getDocumentTemplateVersion));
documentTemplateVersionsRouter.put("/:id/binding", requirePermission("document_template", "create"), asyncHandler(controller.bindDocumentTemplateVersion));
documentTemplateVersionsRouter.post("/:id/preview", requirePermission("document_template", "read"), asyncHandler(controller.previewDocumentTemplateVersion));
documentTemplateVersionsRouter.post("/:id/generate-form-draft", requirePermission("document_template", "create"), requirePermission("form_definition", "create"), requirePermission("form_definition", "update_draft"), asyncHandler(controller.generateFormDraftFromTemplate));

export const documentTypeReleasesRouter = Router();
documentTypeReleasesRouter.use(authGuard);
documentTypeReleasesRouter.use(requireDynamicFormsEnabled, requireConditionsEnabled);
documentTypeReleasesRouter.post("/:releaseId/workflow-plan-versions", requirePermission("form_workflow_plan", "manage"), asyncHandler(controller.createFormWorkflowPlan));

export const formWorkflowPlanVersionsRouter = Router();
formWorkflowPlanVersionsRouter.use(authGuard);
formWorkflowPlanVersionsRouter.use(requireDynamicFormsEnabled, requireConditionsEnabled);
formWorkflowPlanVersionsRouter.get("/:id", requirePermission("form_workflow_plan", "read"), asyncHandler(controller.getFormWorkflowPlan));
formWorkflowPlanVersionsRouter.put("/:id", requirePermission("form_workflow_plan", "manage"), asyncHandler(controller.updateFormWorkflowPlan));
formWorkflowPlanVersionsRouter.post("/:id/compile", requirePermission("form_workflow_plan", "manage"), asyncHandler(controller.compileFormWorkflowPlan));
formWorkflowPlanVersionsRouter.post("/:id/test", requirePermission("form_workflow_plan", "test"), asyncHandler(controller.testFormWorkflowPlan));

export const formInstancesRouter = Router();
formInstancesRouter.use(authGuard);
formInstancesRouter.use(requireDynamicFormsEnabled);
formInstancesRouter.get("/available-document-types", requirePermission("documents", "create"), asyncHandler(controller.availableFormDocumentTypes));
formInstancesRouter.post("/", requirePermission("documents", "create"), asyncHandler(controller.createFormInstance));
formInstancesRouter.get("/mine", requirePermission("documents", "create"), asyncHandler(controller.myRecords));
formInstancesRouter.get("/mine/:id", requirePermission("documents", "create"), asyncHandler(controller.myRecord));
formInstancesRouter.get("/:id", requirePermission("documents", "create"), asyncHandler(controller.getFormInstance));
formInstancesRouter.get("/:id/reference-data/:sourceKey", requirePermission("documents", "create"), asyncHandler(controller.listFormReferenceData));
formInstancesRouter.put("/:id/data", requirePermission("documents", "create"), asyncHandler(controller.saveFormInstance));
formInstancesRouter.post("/:id/validate", requirePermission("documents", "create"), asyncHandler(controller.validateFormInstance));
formInstancesRouter.post("/:id/generate", requirePermission("documents", "create"), asyncHandler(controller.generateFormInstance));
formInstancesRouter.get("/:id/generation-runs", requirePermission("documents", "create"), asyncHandler(controller.formInstanceGenerationStatus));
formInstancesRouter.get("/:id/generation-runs/:runId/pdf", requirePermission("documents", "create"), asyncHandler(controller.formInstanceGenerationArtifact));
formInstancesRouter.post("/:id/generation-runs/:runId/retry", requirePermission("documents", "create"), asyncHandler(controller.retryFormInstanceGeneration));
formInstancesRouter.post("/:id/materialize", requirePermission("documents", "create"), asyncHandler(controller.materializeFormInstance));
formInstancesRouter.get("/:id/workflow-plan-resolution", requirePermission("form_workflow_plan_resolution", "read"), asyncHandler(controller.getFormWorkflowPlanResolution));
formInstancesRouter.get("/:id/attachments", requirePermission("documents", "create"), asyncHandler(controller.listFormAttachments));
formInstancesRouter.post("/:id/attachments", requirePermission("documents", "create"), asyncHandler(controller.uploadFormAttachment));
formInstancesRouter.delete("/:id/attachments/:attachmentId", requirePermission("documents", "create"), asyncHandler(controller.withdrawFormAttachment));
formInstancesRouter.post("/:id/cancel", requirePermission("documents", "create"), asyncHandler(controller.cancelFormInstance));
formInstancesRouter.post("/:id/release-migrations", requirePermission("documents", "create"), asyncHandler(controller.migrateFormInstanceRelease));
formInstancesRouter.post("/:id/revisions", requirePermission("documents", "create"), asyncHandler(controller.createFormRevision));
