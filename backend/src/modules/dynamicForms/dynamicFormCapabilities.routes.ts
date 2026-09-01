import { Router } from "express";
import { env } from "../../config/env";
import { authGuard } from "../auth/auth.middleware";

export const dynamicFormCapabilitiesRouter = Router();
dynamicFormCapabilitiesRouter.use(authGuard);
dynamicFormCapabilitiesRouter.get("/", (_req, res) => {
  res.json({
    success: true,
    data: {
      dynamic_forms: env.DYNAMIC_FORMS_ENABLED === "true",
      docx_template: env.DOCX_TEMPLATE_ENABLED === "true",
      form_workflow_conditions: env.FORM_WORKFLOW_CONDITIONS_ENABLED === "true",
      erp_integration: env.ERP_INTEGRATION_ENABLED === "true",
    },
  });
});
