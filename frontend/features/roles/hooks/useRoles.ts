import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { deleteRole, listPermissions, listRoles, listRoleUsers, removePermission, saveRole } from '../api/roles';
import type { RoleInput } from '../model/roles';

export function useRoles() {
  const { fetchJson, user, tenant } = useAuth();
  const client = useQueryClient();
  const roles = useQuery({
    queryKey: ['roles', tenant?.id, user?.id],
    queryFn: () => listRoles(fetchJson),
    staleTime: 0, refetchOnMount: 'always',
  });
  const refresh = () => client.invalidateQueries({ queryKey: ['roles'] });
  const remove = useMutation({
    mutationFn: (id: number) => deleteRole(fetchJson, id),
    onSuccess: async () => { toast.success('Xóa vai trò thành công!'); await refresh(); },
  });
  const revoke = useMutation({
    mutationFn: ({ id, permissionId }: { id: number; permissionId: number }) => removePermission(fetchJson, id, permissionId),
    onSuccess: async () => { toast.success('Xóa quyền thành công!'); await refresh(); },
  });
  return { roles, remove, revoke };
}

export function useRoleEditor(id?: number) {
  const { fetchJson, user, tenant } = useAuth();
  const client = useQueryClient();
  const catalog = useQuery({
    queryKey: ['all-permissions', tenant?.id, user?.id], queryFn: () => listPermissions(fetchJson), retry: false,
  });
  const save = useMutation({
    mutationFn: (input: RoleInput) => saveRole(fetchJson, id, input),
    onSuccess: async () => {
      toast.success(id ? 'Cập nhật vai trò thành công!' : 'Tạo vai trò thành công!');
      await client.invalidateQueries({ queryKey: ['roles'] });
    },
  });
  return { catalog, save };
}

export function useRoleUsers(roleId: number) {
  const { fetchJson, user, tenant } = useAuth();
  return useQuery({
    queryKey: ['role-users', tenant?.id, user?.id, roleId],
    queryFn: () => listRoleUsers(fetchJson, roleId), retry: false,
  });
}
