import { json, root, type FetchJson } from './studio';
import type { App } from '../model/types';
import type { Skill } from '../../ai-skills';

export type Task = Pick<Skill, 'id' | 'kind' | 'name' | 'version' | 'threshold' | 'approver' | 'presets'>;
export type Provider = { id: string; purposes: Skill['kind'][]; version: number };
export type Scenario = 'PURCHASE' | 'PAYMENT' | 'TRAVEL';
export type Suggestion = { operationId: string; profile: string; fields: string[]; costMicros: number };
export type Check = { generationId?: string; operationId: string; taskId: string; version: number; lock_version: number;
  activeId: string | null; entity: string; fields: string[] };
export function assistantApi(fetchJson: FetchJson, app: App) {
  const path = root(app) + '/tasks';
  return {
    providers: () => fetchJson<Provider[]>(path + '/providers'),
    suggest: (input: { operationId: string; profile: string; purpose: Skill['kind']; version: number; scenario: Scenario }) =>
      fetchJson<Suggestion>(path + '/suggest', json(input)),
    list: () => fetchJson<Task[]>(path),
    check: (input: Check) => fetchJson<{ outputHash: string }>(path + '/check', json(input)),
  };
}
