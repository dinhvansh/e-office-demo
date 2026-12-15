import type { Request } from "express";
import { z } from "zod";
import { env } from "../../config/env";
import { ApiError } from "../../core/errors/api-error";
import { applyGrantChange } from "./grantCeiling.service";
import { rolesService } from "./roles.service";

const id = z.number().int().positive().max(2147483647);
const payload = z.object({
  name: z.string().trim().min(1).max(255),
  description: z.string().nullable().optional(),
  permission_ids: z.array(id).max(500).optional(),
}).strict();

export function grantActor(req: Request, account = false) {
  if (env.GRANT_CEILING_ENABLED !== "true") return undefined;
  if (req.auth?.credential !== "session") throw ApiError.forbidden("User session required", "SESSION_REQUIRED");
  if (account && req.body && Object.keys(req.body).some(key =>
      !["email", "password", "full_name", "phone", "department_id", "manager_id", "position_id", "status", "role_ids"].includes(key))) {
    throw ApiError.badRequest("Unsupported account field", "INVALID_GRANT");
  }
  return req.auth.userId;
}

export async function writeRole(req: Request, operation: "create" | "permissions" | "delete" | "remove") {
  const actor = grantActor(req);
  if (!actor) throw ApiError.forbidden();
  const tenant = req.auth!.tenantId;
  const target = Number(req.params.id);
  if (operation === "remove" || operation === "delete") {
    return applyGrantChange(tenant, actor, { operation, target, ids: operation === "remove" ? [Number(req.params.permissionId)] : [] });
  }
  const body = (operation === "create" ? payload : payload.partial()).parse(req.body);
  const { name, description, permission_ids } = body;
  const roleId = await applyGrantChange(tenant, actor, operation === "create"
    ? { operation, name, description, ids: permission_ids ?? [] }
    : { operation, target, name, description, ids: permission_ids });
  return rolesService.getRoleById(roleId, tenant);
}
