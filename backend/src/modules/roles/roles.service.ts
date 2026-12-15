import { rolesRepository } from './roles.repository';

function rejectRemovedManagerRole(name: string | undefined) {
  if (name?.trim().toLowerCase() === 'manager') {
    throw new Error('Manager is an organizational relationship, not an assignable system role');
  }
}

function permissionIds(value: number[] | undefined) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    throw new Error('Invalid permission IDs');
  }
  return [...new Set(value)];
}

export const rolesService = {
  async getRoles(tenantId: number) {
    return rolesRepository.findByTenant(tenantId);
  },

  async getRoleById(id: number, tenantId: number) {
    const role = await rolesRepository.findById(id, tenantId);
    if (!role) {
      throw new Error('Role not found');
    }
    return role;
  },

  async createRole(tenantId: number, data: {
    name: string;
    description?: string;
    permission_ids?: number[];
  }) {
    rejectRemovedManagerRole(data.name);
    const role = await rolesRepository.create({
      name: data.name,
      description: data.description,
      tenant_id: tenantId,
      is_system: false,
    }, permissionIds(data.permission_ids));

    return rolesRepository.findById(role.id, tenantId);
  },

  async updateRole(id: number, tenantId: number, data: {
    name?: string;
    description?: string;
    permission_ids?: number[];
  }) {
    const existing = await rolesRepository.findById(id, tenantId);
    if (!existing) {
      throw new Error('Role not found');
    }

    if (existing.is_system) {
      throw new Error('Cannot modify system role');
    }

    rejectRemovedManagerRole(data.name);

    await rolesRepository.update(id, tenantId, {
      name: data.name,
      description: data.description,
    }, permissionIds(data.permission_ids));

    return rolesRepository.findById(id, tenantId);
  },

  async deleteRole(id: number, tenantId: number) {
    const existing = await rolesRepository.findById(id, tenantId);
    if (!existing) {
      throw new Error('Role not found');
    }

    if (existing.is_system) {
      throw new Error('Cannot delete system role');
    }

    if (existing.user_roles.length > 0) {
      throw new Error('Cannot delete role with assigned users');
    }

    return rolesRepository.delete(id, tenantId);
  },

  async getAllPermissions() {
    return rolesRepository.getAllPermissions();
  },

  async getUserPermissions(userId: number) {
    return rolesRepository.getUserPermissions(userId);
  },

  async checkPermission(userId: number, resource: string, action: string) {
    return rolesRepository.checkPermission(userId, resource, action);
  },

  async removePermission(roleId: number, permissionId: number, tenantId: number) {
    const role = await rolesRepository.findById(roleId, tenantId);
    if (!role) {
      throw new Error('Role not found');
    }

    if (role.is_system) {
      throw new Error('Cannot modify system role permissions');
    }

    return rolesRepository.removePermission(roleId, permissionId, tenantId);
  },

  async getRoleUsers(roleId: number, tenantId: number) {
    await this.getRoleById(roleId, tenantId);
    return rolesRepository.getRoleUsers(roleId, tenantId);
  },
};
