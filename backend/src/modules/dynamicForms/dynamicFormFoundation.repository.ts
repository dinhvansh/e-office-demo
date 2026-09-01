import { prisma, type DbClient } from "../../config/prisma";

export const dynamicFormFoundationRepository = {
  findConfiguration(tenantId: number, documentTypeId: number, db: DbClient = prisma) {
    return db.document_type_configurations.findUnique({
      where: { tenant_id_document_type_id: { tenant_id: tenantId, document_type_id: documentTypeId } },
      include: { current_release: true },
    });
  },

  findRelease(tenantId: number, releaseId: number, db: DbClient = prisma) {
    return db.document_type_releases.findFirst({
      where: { id: releaseId, tenant_id: tenantId },
      include: {
        document_type: true,
        base_workflow: { include: { blocks: { include: { steps: { include: { assignments: true } } } } } },
        form_schema_version: { include: { form_definition: true } },
        template_version: { include: { template: true } },
      },
    });
  },

  findFormInstance(tenantId: number, instanceId: number, db: DbClient = prisma) {
    return db.form_instances.findFirst({ where: { id: instanceId, tenant_id: tenantId } });
  },
};
