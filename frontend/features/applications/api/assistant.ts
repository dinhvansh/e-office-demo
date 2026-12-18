import { json, root, type FetchJson } from './studio';
import type { App } from '../model/types';
import type { Skill } from '../../ai-skills';

export type Task = Pick<Skill, 'id' | 'kind' | 'name' | 'version' | 'threshold' | 'approver' | 'presets'>;
export type Check = { operationId: string; taskId: string; version: number; lock_version: number;
  activeId: string | null; entity: string; fields: string[] };
export function assistantApi(fetchJson: FetchJson, app: App) {
  const path = root(app) + '/tasks';
  return {
    list: () => fetchJson<Task[]>(path),
    check: (input: Check) => fetchJson<{ outputHash: string }>(path + '/check', json(input)),
  };
}
