import { prisma } from "../../config/prisma";
import { documentTypesService } from "../documentTypes/documentTypes.service";

export async function listRequestCatalog(tenantId: number, userId: number) {
  const allowed = await documentTypesService.getDocumentTypes(tenantId, { is_active: true }, userId, "create");
  if (!allowed.length) return [];
  const configs = await prisma.document_type_configurations.findMany({
    where: { tenant_id: tenantId, document_type_id: { in: allowed.map(type => type.id) } },
    select: {
      document_type_id: true,
      current_release: { select: {
        tenant_id: true, document_type_id: true, status: true, creation_mode: true, version_no: true,
      } },
    },
  });
  const current = new Map(configs.map(row => [row.document_type_id, row.current_release]));
  return allowed.flatMap(type => {
    const release = current.get(type.id);
    if (!type.is_active || release?.status !== "PUBLISHED" ||
        release.tenant_id !== tenantId || release.document_type_id !== type.id) return [];
    const workflow = type.default_workflow;
    return [{
      id: type.id, code: type.code, name: type.name, description: type.description,
      release_version: release.version_no, creation_mode: release.creation_mode,
      upload_target: release.creation_mode === "FORM_ONLY" ? null :
        workflow?.is_active && workflow.steps.length > 0 ? "sign_request" : "document_upload",
    }];
  });
}
