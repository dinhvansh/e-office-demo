import { Request, Response, NextFunction } from "express";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { ApiError } from "../../core/errors/api-error";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";

export const DYNAMIC_FORM_SETTING_KEY = "dynamic_forms_enabled";

export const dynamicFormFeatureService = {
  async isEnabled(tenantId: number): Promise<boolean> {
    const setting = await prisma.tenant_settings.findUnique({
      where: { tenant_id_setting_key: { tenant_id: tenantId, setting_key: DYNAMIC_FORM_SETTING_KEY } },
      select: { setting_value: true },
    });
    return typeof setting?.setting_value === "boolean" ? setting.setting_value : env.DYNAMIC_FORMS_ENABLED === "true";
  },
  async setEnabled(tenantId: number, actorId: number, enabled: boolean): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.tenant_settings.upsert({
        where: { tenant_id_setting_key: { tenant_id: tenantId, setting_key: DYNAMIC_FORM_SETTING_KEY } },
        create: { tenant_id: tenantId, setting_key: DYNAMIC_FORM_SETTING_KEY, setting_value: enabled, updated_by: actorId },
        update: { setting_value: enabled, updated_by: actorId },
      });
      await dynamicFormAuditService.record(tx, {
        tenantId, actorId, aggregateType: "WORKSPACE_FEATURE", aggregateId: tenantId,
        event: "DYNAMIC_FORMS_TOGGLED", metadata: { enabled },
      });
    });
  },
};

export const requireDynamicFormsEnabled = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  try {
    if (!req.auth) throw ApiError.unauthorized("Missing authenticated context", "TOKEN_REQUIRED");
    if (!await dynamicFormFeatureService.isEnabled(req.auth.tenantId)) {
      throw ApiError.notFound("Dynamic Forms are not enabled", "DYNAMIC_FORMS_DISABLED");
    }
    next();
  } catch (error) { next(error); }
};
