import { prisma } from '../../config/prisma';
import type { Prisma } from '@prisma/client';

type RoleData = Pick<Prisma.rolesCreateInput, 'name' | 'description' | 'is_system'> & {
  tenant_id: number;
};


async function lockEditableRole(tx: Prisma.TransactionClient, id: number, tenantId: number) {
  const [role] = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT id FROM roles
    WHERE id = ${id} AND tenant_id = ${tenantId} AND is_system = false FOR UPDATE
  `;
  if (!role) throw new Error('Role not found or protected');
}

export const rolesRepository = {
  async findByTenant(tenantId: number) {
    return prisma.roles.findMany({
      where: { tenant_id: tenantId },
      include: {
        role_permissions: {
          include: {
            permission: true,
          },
        },
        _count: {
          select: { user_roles: { where: { user: { tenant_id: tenantId } } } },
        },
      },
      orderBy: { id: 'desc' }, // Newest first
    });
  },

  async findById(id: number, tenantId: number) {
    return prisma.roles.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        role_permissions: {
          include: {
            permission: true,
          },
        },
        user_roles: {
          where: { user: { tenant_id: tenantId } },
          include: {
            user: {
              select: { id: true, email: true, full_name: true },
            },
          },
        },
      },
    });
  },

  async create(data: RoleData, permissionIds: number[] = []) {
    return prisma.roles.create({
      data: {
        tenant_id: data.tenant_id,
        name: data.name,
        description: data.description,
        is_system: false,
        role_permissions: { create: permissionIds.map(permission_id => ({ permission_id })) },
      },
    });
  },

  async update(
    id: number, tenantId: number,
    data: { name?: string; description?: string }, permissionIds?: number[],
  ) {
    return prisma.$transaction(async tx => {
      // Lock the parent even for permission-only replacements.
      await lockEditableRole(tx, id, tenantId);
      if (data.name !== undefined || data.description !== undefined) {
        await tx.roles.update({
          where: { id, tenant_id: tenantId, is_system: false },
          data: { name: data.name, description: data.description },
        });
      }
      if (permissionIds !== undefined) {
        await tx.role_permissions.deleteMany({ where: { role_id: id } });
        if (permissionIds.length) {
          await tx.role_permissions.createMany({
            data: permissionIds.map(permission_id => ({ role_id: id, permission_id })),
          });
        }
      }
    });
  },

  async delete(id: number, tenantId: number) {
    const deleted = await prisma.roles.deleteMany({
      where: { id, tenant_id: tenantId, is_system: false, user_roles: { none: {} } },
    });
    if (deleted.count !== 1) throw new Error('Role not found or still assigned');
  },

  async getAllPermissions() {
    return prisma.permissions.findMany({
      orderBy: [{ resource: 'asc' }, { action: 'asc' }],
    });
  },

  async getUserPermissions(userId: number) {
    const member = await prisma.users.findUnique({
      where: { id: userId }, select: { tenant_id: true },
    });
    if (!member) return [];
    const userRoles = await prisma.user_roles.findMany({
      where: { user_id: userId, user: { tenant_id: member.tenant_id }, role: { tenant_id: member.tenant_id } },
      include: {
        role: {
          include: {
            role_permissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    // Collect all unique permissions
    const permissionsMap = new Map();
    userRoles.forEach(ur => {
      ur.role.role_permissions.forEach(rp => {
        const key = `${rp.permission.resource}:${rp.permission.action}`;
        permissionsMap.set(key, rp.permission);
      });
    });

    return Array.from(permissionsMap.values());
  },

  async checkPermission(userId: number, resource: string, action: string) {
    const user = await prisma.users.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (user?.role === 'super_admin') {
      return true;
    }

    const permissions = await this.getUserPermissions(userId);
    return permissions.some(p => p.resource === resource && p.action === action);
  },

  async removePermission(roleId: number, permissionId: number, tenantId: number) {
    return prisma.$transaction(async tx => {
      await lockEditableRole(tx, roleId, tenantId);
      return tx.role_permissions.deleteMany({
        where: { role_id: roleId, permission_id: permissionId, role: { tenant_id: tenantId } },
      });
    });
  },

  async getRoleUsers(roleId: number, tenantId: number) {
    const userRoles = await prisma.user_roles.findMany({
      where: {
        role_id: roleId,
        role: { tenant_id: tenantId },
        user: {
          tenant_id: tenantId,
        },
      },
      include: {
        user: {
          select: {
            id: true, full_name: true, email: true, status: true,
            department: { select: { tenant_id: true, name: true } },
            position: { select: { tenant_id: true, name: true } },
          },
        },
      },
    });

    return userRoles.map(({ user: { department, position, ...account } }) => ({
      ...account,
      department: department?.tenant_id === tenantId ? { name: department.name } : null,
      position: position?.tenant_id === tenantId ? { name: position.name } : null,
    }));
  },
};
