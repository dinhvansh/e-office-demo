import type { Department, Position, PositionWrite, Role, User, UserWrite } from '../model/directory';

type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;

export function directoryApi(fetchJson: FetchJson) {
  return {
    users(search: string, status: string) {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (status) params.set('status', status);
      return fetchJson<User[]>(`/users?${params}`);
    },
    departments: () => fetchJson<Department[]>('/departments'),
    roles: () => fetchJson<Role[]>('/roles'),
    positions: (filter = 'all') => fetchJson<{ positions: Position[] }>(
      '/positions' + (filter === 'all' ? '' : '?is_active=' + (filter === 'active'))),
    savePosition: (id: number | null, data: PositionWrite | { is_active: boolean }) =>
      fetchJson(id ? '/positions/' + id : '/positions', { method: id ? 'PUT' : 'POST', body: JSON.stringify(data) }),
    deletePosition: (id: number) => fetchJson('/positions/' + id, { method: 'DELETE' }),
    saveUser(id: number | null, data: UserWrite) {
      if (!id) return fetchJson('/users', { method: 'POST', body: JSON.stringify(data) });
      const { email: _email, ...patch } = data;
      return fetchJson('/users/' + id, { method: 'PUT', body: JSON.stringify(patch) });
    },
    deleteUser: (id: number) => fetchJson('/users/' + id, { method: 'DELETE' }),
    approve: (id: number) => fetchJson('/users/' + id + '/approve', { method: 'POST' }),
    reject: (id: number, reason: string) => fetchJson('/users/' + id + '/reject', { method: 'POST', body: JSON.stringify({ reason }) }),
  };
}
