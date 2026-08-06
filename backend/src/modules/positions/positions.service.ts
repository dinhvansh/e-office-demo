import { PositionFilters, positionsRepository } from './positions.repository';
import { prisma } from '../../config/prisma';

export const positionsService = {
  async getPositions(tenantId: number, filters?: PositionFilters) {
    return positionsRepository.findByTenant(tenantId, filters);
  },

  async getPositionsPaginated(tenantId: number, options: {
    page: number;
    limit: number;
    is_active?: boolean;
  }) {
    return positionsRepository.findByTenantPaginated(tenantId, options);
  },

  async getPositionById(id: number, tenantId: number) {
    const position = await positionsRepository.findById(id, tenantId);
    if (!position) {
      throw new Error('Position not found');
    }
    return position;
  },

  async createPosition(tenantId: number, data: {
    code: string;
    name: string;
    description?: string;
    level?: number;
    can_manage_department?: boolean;
  }) {
    // Check if code already exists
    const existing = await positionsRepository.findByCode(data.code, tenantId);
    if (existing) {
      throw new Error('Position code already exists');
    }

    return positionsRepository.create({
      ...data,
      tenant_id: tenantId,
      is_active: true,
    });
  },

  async updatePosition(id: number, tenantId: number, data: {
    name?: string;
    description?: string;
    level?: number;
    is_active?: boolean;
    can_manage_department?: boolean;
  }) {
    const existing = await positionsRepository.findById(id, tenantId);
    if (!existing) {
      throw new Error('Position not found');
    }

    return positionsRepository.update(id, data);
  },

  async deletePosition(id: number, tenantId: number) {
    const existing = await positionsRepository.findById(id, tenantId);
    if (!existing) {
      throw new Error('Position not found');
    }

    // Check if position is in use
    if (existing._count.users > 0) {
      throw new Error('Cannot delete position that is in use by users');
    }

    const [workflowStepCount, permissionCount] = await Promise.all([
      prisma.workflow_step_assignments.count({ where: { position_id: id, tenant_id: tenantId } }),
      prisma.document_permissions.count({
        where: {
          document: { tenant_id: tenantId },
          subject_type: 'position_in_department',
          subject_id: id,
        },
      }),
    ]);
    if (workflowStepCount || permissionCount) {
      throw new Error('Cannot delete position referenced by a workflow or document permission');
    }

    return positionsRepository.delete(id);
  },

  async getStats(tenantId: number) {
    return positionsRepository.getStats(tenantId);
  },
};
