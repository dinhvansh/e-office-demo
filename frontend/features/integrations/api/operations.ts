type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;
export type Recovery = 'retry' | 'reconcile';
type Attempt = { id: number; status: string; attempt_count: number; last_error_code?: string | null };
type Run = Attempt & { updated_at: string };
export type SyncStatus = Run & {
  steps: (Attempt & { step_type: string })[];
  references: { id: number; reference_key: string; reference_value: string; classification: string }[];
  history?: Run[];
};

export function operations(fetchJson: FetchJson) {
  return {
    status: (id: number) => fetchJson<SyncStatus | null>('/documents/' + id + '/integration-status'),
    probe: (id: number) => fetchJson<{ reachable: boolean }>('/integration-connections/' + id + '/test-sandbox', { method: 'POST', body: '{}' }),
    recover: (id: number, action: Recovery) => fetchJson('/integration-sync-records/' + id + '/' + action, { method: 'POST', body: '{}' }),
  };
}
