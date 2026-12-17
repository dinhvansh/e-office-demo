import type { Flow } from '../model/configuration';

type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;

export async function loadStudioWorkflow(fetchJson: FetchJson, workflowId: number) {
  const response = await fetchJson<Flow | { workflow: Flow }>(`/workflows/${workflowId}?review=1`);
  return 'workflow' in response ? response.workflow : response;
}
