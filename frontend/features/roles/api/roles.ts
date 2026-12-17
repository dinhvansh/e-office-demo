import type { Permission, Role, RoleInput, RoleUser } from '../model/roles';

type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;

export const listRoles = (fetchJson: FetchJson) => fetchJson<Role[]>('/roles');
export async function listPermissions(fetchJson: FetchJson) {
  const data = await fetchJson<Permission[]>('/roles/permissions');
  if (!Array.isArray(data)) throw new Error('Không thể tải danh mục quyền.');
  return data;
}
export const listRoleUsers = (fetchJson: FetchJson, roleId: number) =>
  fetchJson<{ users: RoleUser[] }>('/roles/' + roleId + '/users').then(data => data.users);
export const saveRole = (fetchJson: FetchJson, id: number | undefined, input: RoleInput) =>
  fetchJson(id === undefined ? '/roles' : '/roles/' + id, {
    method: id === undefined ? 'POST' : 'PUT', body: JSON.stringify(input),
  });
export const deleteRole = (fetchJson: FetchJson, id: number) =>
  fetchJson('/roles/' + id, { method: 'DELETE' });
export const removePermission = (fetchJson: FetchJson, id: number, permissionId: number) =>
  fetchJson('/roles/' + id + '/permissions/' + permissionId, { method: 'DELETE' });
