import { documentTypesRepository } from './documentTypes.repository';
import { prisma } from '../../config/prisma';
import {
  canCreateFromDocumentTypePolicy,
  normalizeDocumentTypePolicyV2,
} from '../settings/document-type-policy.helper';

export const documentTypesService = {
  async getDocumentTypes(tenantId: number, filters?: { category?: string; is_active?: boolean }, userId?: number, purpose?: string) {
    const allDocumentTypes = await documentTypesRepository.findByTenant(tenantId, filters);
    const documentTypes = purpose === 'sign_request'
      ? allDocumentTypes.filter((documentType) =>
          documentType.is_active
          && documentType.default_workflow?.is_active
          && documentType.default_workflow.steps.length > 0
        )
      : purpose === 'document_upload'
        ? allDocumentTypes.filter((documentType) =>
            documentType.is_active
            && !(documentType.default_workflow?.is_active && documentType.default_workflow.steps.length > 0)
          )
      : allDocumentTypes;

    if (!['create', 'sign_request', 'document_upload'].includes(purpose || '') || !userId) {
      return documentTypes;
    }

    const user = await prisma.users.findUnique({
      where: { id: userId },
      include: { user_roles: true },
    });

    if (!user || user.tenant_id !== tenantId) {
      return [];
    }

    const policySettings = await prisma.tenant_settings.findMany({
      where: {
        tenant_id: tenantId,
        setting_key: {
          in: documentTypes.map((item) => `doc_type_policy:${item.id}`),
        },
      },
      select: {
        setting_key: true,
        setting_value: true,
      },
    });

    const policyByDocumentTypeId = new Map<number, ReturnType<typeof normalizeDocumentTypePolicyV2>>();
    for (const setting of policySettings) {
      const [, rawDocumentTypeId] = setting.setting_key.split(':');
      const documentTypeId = Number(rawDocumentTypeId);
      if (!Number.isInteger(documentTypeId) || documentTypeId <= 0) continue;
      policyByDocumentTypeId.set(documentTypeId, normalizeDocumentTypePolicyV2(setting.setting_value || {}));
    }

    return documentTypes.filter((documentType) => {
      const policy = policyByDocumentTypeId.get(documentType.id);
      if (!policy) {
        return true;
      }
      return canCreateFromDocumentTypePolicy(policy, user);
    });
  },

  async getDocumentTypeById(id: number, tenantId: number) {
    const documentType = await documentTypesRepository.findById(id, tenantId);
    if (!documentType) {
      throw new Error('Document type not found');
    }
    return documentType;
  },

  async createDocumentType(tenantId: number, data: {
    code: string;
    name: string;
    description?: string;
    category?: string;
    require_numbering?: boolean;
    default_workflow_id?: number | null;
    allow_workflow_override?: boolean;
    numbering_pattern?: string | null;
  }) {
    // Check if code already exists
    const existing = await documentTypesRepository.findByCode(data.code, tenantId);
    if (existing) {
      throw new Error('Document type code already exists');
    }

    if (data.allow_workflow_override && !data.default_workflow_id) {
      throw new Error('Phải chọn quy trình mặc định khi cho phép tùy chỉnh');
    }

    const documentType = await documentTypesRepository.create({
      code: data.code,
      name: data.name,
      description: data.description,
      category: data.category,
      require_numbering: true,
      default_workflow_id: data.default_workflow_id,
      allow_workflow_override: data.allow_workflow_override,
      tenant_id: tenantId,
    });

    // Create numbering rule if required
    {
      await prisma.numbering_rules.create({
        data: {
          tenant_id: tenantId,
          document_type_id: documentType.id,
          pattern: data.numbering_pattern?.trim() || '{TYPE}-{DAY}{MONTH}{YEAR}',
          reset_yearly: true,
          last_number: 0,
        },
      });
    }

    return documentType;
  },

  async updateDocumentType(id: number, tenantId: number, data: {
    name?: string;
    description?: string;
    category?: string;
    require_numbering?: boolean;
    default_workflow_id?: number | null;
    allow_workflow_override?: boolean;
    is_active?: boolean;
    numbering_pattern?: string | null;
  }) {
    const existing = await documentTypesRepository.findById(id, tenantId);
    if (!existing) {
      throw new Error('Document type not found');
    }

    if (data.allow_workflow_override && !data.default_workflow_id) {
      throw new Error('Phải chọn quy trình mặc định khi cho phép tùy chỉnh');
    }

    const updated = await documentTypesRepository.update(id, tenantId, {
      name: data.name,
      description: data.description,
      category: data.category,
      require_numbering: true,
      default_workflow_id: data.default_workflow_id,
      allow_workflow_override: data.allow_workflow_override,
      is_active: data.is_active,
    });

    // Update or create numbering rule
    {
      await prisma.numbering_rules.upsert({
        where: {
          tenant_id_document_type_id: {
            tenant_id: tenantId,
            document_type_id: id,
          },
        },
        update: data.numbering_pattern?.trim()
          ? { pattern: data.numbering_pattern.trim() }
          : {},
        create: {
          tenant_id: tenantId,
          document_type_id: id,
          pattern: data.numbering_pattern?.trim() || '{TYPE}-{DAY}{MONTH}{YEAR}',
          reset_yearly: true,
          last_number: 0,
        },
      });
    }

    return updated;
  },

  async deleteDocumentType(id: number, tenantId: number) {
    const existing = await documentTypesRepository.findById(id, tenantId);
    if (!existing) {
      throw new Error('Document type not found');
    }

    // Check if document type is in use
    if (existing._count.documents > 0) {
      throw new Error('Cannot delete document type that is in use');
    }

    return documentTypesRepository.delete(id, tenantId);
  },

  async getStats(tenantId: number) {
    return documentTypesRepository.getStats(tenantId);
  },
};
