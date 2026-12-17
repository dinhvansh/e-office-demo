export type Permission = {
  id: number;
  resource: string;
  action: string;
  description?: string | null;
};

export type Role = {
  id: number;
  name: string;
  description?: string | null;
  is_system: boolean;
  role_permissions: { permission: Permission }[];
  _count: { user_roles: number };
};

export type RoleUser = {
  id: number;
  email: string;
  full_name?: string | null;
  status: string;
  department?: { name: string } | null;
  position?: { name: string } | null;
};

export type RoleInput = { name: string; description: string; permission_ids: number[] };

const labels: Record<string, string> = {
  users: 'Người dùng', departments: 'Phòng ban', documents: 'Tài liệu',
  sign_requests: 'Yêu cầu ký', roles: 'Vai trò', audit_logs: 'Nhật ký',
  settings: 'Cài đặt', workflows: 'Quy trình', positions: 'Chức danh',
  document_types: 'Loại văn bản', webhooks: 'Webhook', external_orgs: 'Tổ chức bên ngoài',
};

const actions: Record<string, string> = {
  read: 'Xem', create: 'Tạo', update: 'Cập nhật', delete: 'Xóa', approve: 'Phê duyệt',
  sign: 'Ký', share: 'Chia sẻ', download: 'Tải xuống', upload: 'Tải lên', export: 'Xuất dữ liệu',
};

export const resourceName = (resource: string) => labels[resource] ?? resource;
export const actionName = (action: string) => actions[action] ?? action;
export const normalize = (text: string) => text.toLocaleLowerCase('vi').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim();
export const uniquePermissions = (permissions: Permission[]) =>
  [...new Map(permissions.map(permission => [permission.id, permission])).values()];

export function groupPermissions(permissions: Permission[]) {
  const groups = new Map<string, Permission[]>();
  for (const permission of uniquePermissions(permissions)) {
    const group = groups.get(permission.resource) ?? [];
    group.push(permission);
    groups.set(permission.resource, group);
  }
  return [...groups.entries()];
}

export function matchesPermission(permission: Permission, query: string) {
  const { resource, action, description } = permission;
  const value = normalize([resourceName(resource), actionName(action), resource + ':' + action, description].join(' '));
  return normalize(query).split(/\s+/).every(word => value.includes(word));
}
