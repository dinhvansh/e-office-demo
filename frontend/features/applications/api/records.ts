import { json, root, type FetchJson } from './studio';
import type { App, Field, Values } from '../model/types';

export type Row = {
  id: string; entity_key: string; release_id: string; state: 'DRAFT' | 'ARCHIVED' | 'ACTIVE' | 'INACTIVE';
  row_version: number; field_keys: string[]; values: Values; fields?: Field[]; created_at: string; updated_at: string;
};
export type Page = { items: Row[]; total: number; nextCursor: string | null };
export type ListOptions = {
  sort?: string; direction?: 'asc' | 'desc'; filter?: string; value?: string;
  includeInactive?: boolean; cursor?: string; limit?: number;
};
export type ReportOptions = { group?: string; sum?: string };
export type Summary = { groups: { value: unknown; count: number; total?: string }[]; truncated: boolean };
export type History = { items: { id: string; kind: string; actor_id: number; created_at: string }[] };
export type Write =
  | { action: 'create'; values: Values }
  | { action: 'update'; row: Row; values: Values }
  | { action: 'archive' | 'activate' | 'deactivate'; row: Row }
  | { action: 'import'; rows: Values[] };

function query(options: ListOptions | ReportOptions) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) if (value !== undefined) search.set(key, String(value));
  return search.size ? '?' + search : '';
}

export function recordsApi(fetchJson: FetchJson, app: App, entity: string) {
  const base = root(app) + '/records/' + encodeURIComponent(entity);
  const item = (id: string) => base + '/' + encodeURIComponent(id);
  return {
    list: (options: ListOptions) => fetchJson<Page>(base + query(options)),
    read: (id: string) => fetchJson<Row>(item(id)),
    history: (id: string) => fetchJson<History>(item(id) + '/history'),
    report: (options: ReportOptions) => fetchJson<Summary>(base + '/report' + query(options)),
    write: (command: Write) => {
      if (command.action === 'create') return fetchJson<Row>(base, json({ values: command.values }));
      if (command.action === 'import') return fetchJson<{ created: number }>(base + '/import', json({ rows: command.rows }));
      const url = item(command.row.id);
      const row_version = command.row.row_version;
      if (command.action === 'update') return fetchJson<Row>(url, json({ row_version, values: command.values }, 'PUT'));
      if (command.action === 'archive') return fetchJson<Row>(url, json({ row_version }, 'DELETE'));
      return fetchJson<Row>(url + '/active', json({ row_version, active: command.action === 'activate' }, 'PUT'));
    },
  };
}
