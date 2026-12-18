import type { Kind, Skill } from './skills';

export type Environment = 'DEV' | 'TEST';
export type Connection = { origin: string; model: string; enabled: boolean; inputMicros: number; outputMicros: number };
export type Connections = { allowed?: string[]; enabled: boolean; vault: boolean; configured: string[]; origins: string[];
  usage: { count: number; micros: number } };
export type Credential = { id: string; key: string | null };
export type Profile = { connection?: Connection; id: string; protocol: 'chat' | 'messages'; region: string; retention: 'none'; purposes: Kind[] };
export type Policy = { version: number; quota: number; budgetCents: number; profiles: Profile[] };
export type Call = { id: string; date: string; profile: string; event: string; tokens: number; micros: number };
export type Library = { history?: Call[]; connections?: Connections; skills: Skill[]; policy: Policy; used: number };
type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;
export function libraryApi(fetchJson: FetchJson, env: Environment) {
  const path = '/settings/ai/skills/' + env;
  return {
    discover: (origin: string, protocol: Profile['protocol'], key: string) =>
      fetchJson<string[]>(path + '/models/test', { method: 'POST', redirect: 'error', body: JSON.stringify({ origin, protocol, key }) }),
    read: () => fetchJson<Library>(path),
    save: (item: Skill | Policy) => fetchJson<Library>(path + '/' + ('id' in item ? item.id : 'policy'),
      { method: 'PUT', body: JSON.stringify(item) }),
    configure: (policy: Policy, credentials: Credential[]) => fetchJson<Library>(path + '/policy',
      { method: 'PUT', redirect: 'error', body: JSON.stringify({ policy, credentials }) }),
    test: ({ id, live }: { id: string; live?: { purpose: Kind; version: number } }) =>
      fetchJson<{ profile: string; elapsedMs: number; input: number; output: number; external?: boolean }>(
        path + '/' + encodeURIComponent(id) + '/test', { method: 'POST', body: JSON.stringify(live ? {
          ...live, live: true, scenario: 'PURCHASE', profile: id, operationId: crypto.randomUUID(),
        } : {}) }),
  };
}
