import { buildVisibleApprovalTaskWhere } from "../approvals/approvalVisibility";
import { prisma } from "../../config/prisma";
import { authorizationService } from "../authorization/authorization.service";
import { dynamicFormFeatureService } from "../dynamicForms/dynamicFormFeature.service";
import { rolesService } from "../roles/roles.service";

// Resolve only links emitted by the application, using today's permissions.
// The destination API independently rechecks access when the page loads.
export async function resolveNotificationTarget(link: string | null, tenantId: number, userId: number) {
  if (!link) return null;
  if (link === "/approvals?filter=pending") {
    const pending = await prisma.document_approvals.findFirst({
      where: { ...buildVisibleApprovalTaskWhere(userId, tenantId), action: "pending" },
      select: { id: true },
    });
    return pending ? link : null;
  }
  const match = /^\/(documents|requests\/drafts|approvals|sign-requests)\/([1-9]\d{0,9})(.*)$/.exec(link);
  if (!match || match[0] !== link) return null;
  const [, kind, rawId, suffix] = match;
  const id = Number(rawId);
  if (id > 2147483647) return null;
  if (kind === "documents" && ["", "/flow", "/flow#discussion"].includes(suffix)) {
    const decision = await authorizationService.canAccessDocument(userId, tenantId, id, "read");
    return decision.allowed ? '/documents/' + id + (suffix || '/flow') : null;
  }
  if (kind === "approvals" && !suffix) {
    const task = await prisma.document_approvals.findFirst({
      where: { id, approver_user_id: userId, document: { tenant_id: tenantId } }, select: { id: true },
    });
    return task ? link : null;
  }
  if (kind === "requests/drafts" && !suffix) {
    if (!await rolesService.checkPermission(userId, "documents", "create") ||
        !await dynamicFormFeatureService.isEnabled(tenantId)) return null;
    const own = await prisma.form_instances.findFirst({
      where: { id, tenant_id: tenantId, owner_id: userId }, select: { id: true },
    });
    return own ? link : null;
  }
  if (kind === "sign-requests" && suffix === "/internal-sign") {
    if (!await rolesService.checkPermission(userId, "sign_requests", "read")) return null;
    const request = await prisma.sign_requests.findFirst({
      where: { id, tenant_id: tenantId, signers: { some: { user_id: userId, is_internal: true } } },
      select: { document_id: true },
    });
    if (request && (await authorizationService.canAccessDocument(userId, tenantId, request.document_id, "read")).allowed) return link;
  }
  return null;
}
