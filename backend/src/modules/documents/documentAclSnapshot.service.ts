import type { DbClient } from "../../config/prisma";
import type { DocumentTypePolicyV2 } from "../settings/document-type-policy.helper";
import { permissionsService } from "./permissions.service";

export const documentAclSnapshotService = {
  async snapshot(input: { tenantId: number; ownerId: number; documentId: number; policy?: DocumentTypePolicyV2; db: DbClient }) {
    if (!input.policy) return;
    const activeTemplates = input.policy.acl_templates.filter((item) => item.is_active);
    if (activeTemplates.length === 0) return;
    const owner = await input.db.users.findFirst({ where: { id: input.ownerId, tenant_id: input.tenantId }, select: { department_id: true, manager_id: true } });
    for (const template of activeTemplates) {
      const permissions = new Set(template.permissions);
      const grants: Array<{ subject_type: "user" | "department" | "position_in_department" | "role"; subject_id: number; scope_department_id?: number }> = [];
      switch (template.subject_type) {
        case "creator": grants.push({ subject_type: "user", subject_id: input.ownerId }); break;
        case "creator_department": if (owner?.department_id) grants.push({ subject_type: "department", subject_id: owner.department_id }); break;
        case "creator_manager": if (owner?.manager_id) grants.push({ subject_type: "user", subject_id: owner.manager_id }); break;
        case "specific_department": if (template.subject_id) grants.push({ subject_type: "department", subject_id: template.subject_id }); break;
        case "specific_role": if (template.subject_id) grants.push({ subject_type: "role", subject_id: template.subject_id }); break;
        case "specific_user": if (template.subject_id) grants.push({ subject_type: "user", subject_id: template.subject_id }); break;
        case "legacy_position_in_department": if (template.subject_id && template.scope_department_id) grants.push({ subject_type: "position_in_department", subject_id: template.subject_id, scope_department_id: template.scope_department_id }); break;
        case "workflow_participant": case "cc_user": continue;
      }
      for (const grant of grants) await permissionsService.grantPermission(input.documentId, {
        ...grant, permission_source: "baseline", scope: template.scope ?? undefined, permissions_json: template.permissions,
        status_limit_json: template.status_limit ?? null, can_read: permissions.has("VIEW") || permissions.has("DOWNLOAD"),
        can_edit: permissions.has("EDIT"), can_approve: permissions.has("APPROVE"), can_share: permissions.has("SHARE"), can_delete: permissions.has("DELETE"),
      }, input.ownerId, input.tenantId, input.db);
    }
  },
};
