import { Router } from "express";
import { env } from "../../config/env";
import { authGuard } from "../auth/auth.middleware";
import { asyncHandler } from "../../core/utils/asyncHandler";
import { ApiError } from "../../core/errors/api-error";
import { dynamicFormFeatureService } from "./dynamicFormFeature.service";
import { z } from "zod";

export const dynamicFormCapabilitiesRouter = Router();
dynamicFormCapabilitiesRouter.use(authGuard);
dynamicFormCapabilitiesRouter.get("/", asyncHandler(async (req, res) => {
  res.json({ success: true, data: {
    dynamic_forms: await dynamicFormFeatureService.isEnabled(req.auth!.tenantId),
    docx_template: env.DOCX_TEMPLATE_ENABLED === "true",
    form_workflow_conditions: env.FORM_WORKFLOW_CONDITIONS_ENABLED === "true",
    erp_integration: env.ERP_INTEGRATION_ENABLED === "true",
  } });
}));

// Use the database-loaded role, never a request body or token role claim.
dynamicFormCapabilitiesRouter.put("/", asyncHandler(async (req, res) => {
  if (!["admin", "super_admin"].includes(req.user?.role ?? "")) throw ApiError.forbidden("Only workspace admins can change this feature", "DYNAMIC_FORMS_ADMIN_REQUIRED");
  const input = z.object({ dynamic_forms: z.boolean() }).strict().parse(req.body);
  await dynamicFormFeatureService.setEnabled(req.auth!.tenantId, req.auth!.userId, input.dynamic_forms);
  res.json({ success: true, data: { dynamic_forms: input.dynamic_forms } });
}));
