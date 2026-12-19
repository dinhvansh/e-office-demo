import { json, root, type FetchJson } from './studio';
import type { App, Manifest } from '../model/types';
import type { Skill } from '../../ai-skills';

export type Task = Pick<Skill, 'id' | 'kind' | 'name' | 'version' | 'threshold' | 'approver' | 'presets'>;
export type Provider = { design?: boolean; id: string; purposes: Skill['kind'][]; version: number };
export type Scenario = 'PURCHASE' | 'PAYMENT' | 'TRAVEL';
export type Suggestion = { operationId: string; profile: string; fields: string[]; costMicros: number };
export type DesignRequest = { operationId: string; profile: string; version: number; purpose: Skill['kind'];
  scenario: { entity: string; mode: 'DESIGN' | 'ADVICE'; consent: true; brief: string; anchors: string[];
    version: number; activeId: string | null; skillId?: string; skillVersion?: number } };
export type Design = Suggestion & { candidate?: Manifest; questions?: string[]; answer?: string[] };
export type Check = { design?: Manifest; generationId?: string; operationId: string; taskId: string; version: number; lock_version: number;
  activeId: string | null; entity: string; fields: string[] };
export function assistantApi(fetchJson: FetchJson, app: App) {
  const path = root(app) + '/tasks';
  return {
    providers: () => fetchJson<Provider[]>(path + '/providers'),
    placeholders: async (file: File) => {
      if (!/\.docx$/i.test(file.name) || file.size > 10 * 1024 * 1024) throw new Error('DOCX');
      const docx = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(new Error('DOCX'));
        reader.readAsDataURL(file);
      });
      return fetchJson<{ anchors: string[]; ignored: number }>(path + '/placeholders', { ...json({ docx }), redirect: 'error' });
    },
    design: (input: DesignRequest) => fetchJson<Design>(path + '/suggest', { ...json(input), redirect: 'error' }),
    suggest: (input: { operationId: string; profile: string; purpose: Skill['kind']; version: number; scenario: Scenario }) =>
      fetchJson<Suggestion>(path + '/suggest', json(input)),
    list: () => fetchJson<Task[]>(path),
    check: (input: Check) => fetchJson<{ outputHash: string }>(path + '/check', json(input)),
  };
}
