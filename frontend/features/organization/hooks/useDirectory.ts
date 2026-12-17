import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { directoryApi } from '../api/directory.api';
import type { Position, PositionWrite, UserWrite } from '../model/directory';

function useDirectory() {
  const { tenant, user, hasPermission, fetchJson } = useAuth();
  const cache = useQueryClient();
  const scope = ['admin-directory', tenant?.id, user?.id];
  const refresh = async (keys: string[]) => {
    await Promise.all([...keys, 'organization-tree', 'organization-structure'].map(key =>
      cache.invalidateQueries({ queryKey: [key] })));
  };
  return { scope, hasPermission, refresh, api: directoryApi(fetchJson) };
}

export function usePositions(filter: string) {
  const { api, scope, refresh, hasPermission } = useDirectory();
  const canRead = hasPermission('positions:read');
  const canCreate = hasPermission('positions:create');
  const canUpdate = hasPermission('positions:update');
  const canDelete = hasPermission('positions:delete');
  const query = useQuery({
    queryKey: ['positions', ...scope, filter], enabled: canRead, retry: false,
    queryFn: () => api.positions(filter), refetchOnMount: 'always',
  });
  const saved = async (message: string) => {
    await refresh(['positions', 'users']);
    toast.success(message);
  };
  const save = useMutation({
    mutationFn: ({ id, data }: { id: number | null; data: PositionWrite }) => api.savePosition(id, data),
    onSuccess: (_, { id }) => saved(id ? 'Cập nhật chức danh thành công!' : 'Tạo chức danh thành công!'),
    onError: error => toast.error(error.message || 'Không thể lưu chức danh'),
  });
  const toggle = useMutation({
    mutationFn: (item: Position) => api.savePosition(item.id, { is_active: !item.is_active }),
    onSuccess: (_, item) => saved(item.is_active ? 'Đã tạm dừng chức danh' : 'Đã kích hoạt chức danh'),
    onError: error => toast.error(error.message || 'Không thể cập nhật trạng thái'),
  });
  const remove = useMutation({
    mutationFn: api.deletePosition,
    onSuccess: () => saved('Xóa chức danh thành công!'),
    onError: error => toast.error(error.message || 'Không thể xóa chức danh'),
  });
  return { query, canRead, canCreate, canUpdate, canDelete, save, toggle, remove };
}

export function useUsers(search: string, status: string, editing: boolean) {
  const { api, scope, refresh, hasPermission } = useDirectory();
  const canRead = hasPermission('users:read');
  const canCreate = hasPermission('users:create');
  const canUpdate = hasPermission('users:update');
  const canDelete = hasPermission('users:delete');
  const query = useQuery({
    queryKey: ['users', ...scope, search, status], enabled: canRead, retry: false,
    queryFn: () => api.users(search, status), refetchOnMount: 'always', refetchOnWindowFocus: true,
  });
  const canReadDepartments = hasPermission('departments:read');
  const canReadPositions = hasPermission('positions:read');
  const canReadRoles = hasPermission('roles:read');
  const lookups = editing && canRead && (canCreate || canUpdate);
  const managers = useQuery({
    queryKey: ['users', ...scope, '', ''], enabled: lookups, retry: false, queryFn: () => api.users('', ''),
  });
  const departments = useQuery({
    queryKey: ['departments', ...scope], enabled: lookups && canReadDepartments, retry: false, queryFn: api.departments,
  });
  const roles = useQuery({
    queryKey: ['roles', ...scope], enabled: lookups && canReadRoles, retry: false, queryFn: api.roles,
  });
  const positions = useQuery({
    queryKey: ['positions', ...scope, 'all'], enabled: lookups && canReadPositions, retry: false, queryFn: () => api.positions(),
  });
  const saved = async (message: string) => {
    await refresh(['users', 'departments', 'departments-tree', 'positions']);
    toast.success(message);
  };
  const save = useMutation({
    mutationFn: ({ id, data }: { id: number | null; data: UserWrite }) => api.saveUser(id, data),
    onSuccess: (_, { id }) => saved(id ? 'Cập nhật người dùng thành công!' : 'Tạo người dùng thành công!'),
    onError: error => toast.error(error.message || 'Không thể lưu người dùng'),
  });
  const remove = useMutation({
    mutationFn: api.deleteUser,
    onSuccess: () => saved('Xóa người dùng thành công!'),
    onError: error => toast.error(error.message || 'Không thể xóa người dùng'),
  });
  const decision = useMutation({
    mutationFn: ({ id, action, reason }: { id: number; action: 'approve' | 'reject'; reason?: string }) =>
      action === 'approve' ? api.approve(id) : api.reject(id, reason || ''),
    onSuccess: (_, { action }) => saved(action === 'approve' ? 'Phê duyệt người dùng thành công!' : 'Từ chối người dùng thành công!'),
    onError: error => toast.error(error.message || 'Không thể cập nhật tài khoản'),
  });
  return { query, canRead, canCreate, canUpdate, canDelete, save, remove, decision, canReadDepartments, canReadPositions, canReadRoles, managers, departments, positions, roles };
}
