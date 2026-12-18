import type { Kind, Skill } from './skills';

export type Environment = 'DEV' | 'TEST';
export type Profile = { id: string; protocol: 'chat' | 'messages'; region: string; retention: 'none'; purposes: Kind[] };
export type Policy = { version: number; quota: number; budgetCents: number; profiles: Profile[] };
export type Library = { skills: Skill[]; policy: Policy; used: number };
type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;
export function libraryApi(fetchJson: FetchJson, env: Environment) {
  const path = '/settings/ai/skills/' + env;
  return {
    read: () => fetchJson<Library>(path),
    save: (item: Skill | Policy) => fetchJson<Library>(path + '/' + ('id' in item ? item.id : 'policy'),
      { method: 'PUT', body: JSON.stringify(item) }),
    test: (id: string) => fetchJson<{ profile: string; elapsedMs: number; input: number; output: number }>(
      path + '/' + encodeURIComponent(id) + '/test', { method: 'POST', body: '{}' }),
  };
}
