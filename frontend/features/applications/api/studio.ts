import type { App, Dependency, Environment, Manifest, Role, Values, Workspace } from '../model/types';
export type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;
export type NewApp = { code: string; name: string; environment: Environment; manifest: Manifest };
export type Command =
  | { action: 'draft'; body: { manifest: Manifest; lock_version: number; active_release_id: string | null } }
  | { action: 'members'; body: { user_id: number; role: Role | 'NONE' } }
  | { action: 'review' | 'publish'; body: { lock_version: number; hash: string } }
  | { action: 'rollback'; body: { lock_version: number; release_id: string; active_release_id: string | null } };
export const root = (app: App) => '/applications/' + encodeURIComponent(app.id) + '/' + app.environment;
export const json = (body: unknown, method = 'POST'): RequestInit => ({ method, body: JSON.stringify(body) });
export function studioApi(fetchJson: FetchJson) {
  return {
    catalog: () => fetchJson<{ apps: App[]; canCreate: boolean }>('/applications'),
    create: (input: NewApp) => fetchJson<App>('/applications', json(input)),
    open: (app: App) => fetchJson<Workspace>(root(app)),
    download: (app: App) => fetchJson<Manifest>(root(app) + '/export'),
    dependencies: () => fetchJson<Dependency[]>('/applications/dependencies'),
    preview: (app: App, body: { manifest: Manifest; entity: string; values: Values }) =>
      fetchJson<{ values: Values }>(root(app) + '/preview', json(body)),
    change: (app: App, command: Command) => fetchJson(root(app) + '/' + command.action,
      json(command.body, ['draft', 'members'].includes(command.action) ? 'PUT' : 'POST')),
  };
}
