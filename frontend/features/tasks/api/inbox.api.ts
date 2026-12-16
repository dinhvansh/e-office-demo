import type { defaults, TaskPage } from '../model/inbox';

type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;

export function listTasks(fetchJson: FetchJson, filters: typeof defaults) {
  const { search, taskType, view, documentTypeId, sortBy, sortOrder, page, limit } = filters;
  const params = new URLSearchParams();
  params.append('page', page.toString());
  params.append('limit', limit.toString());
  if (search) params.append('search', search);
  if (taskType) params.append('task_type', taskType);
  if (view !== 'all') params.append('view', view);
  if (documentTypeId) params.append('document_type_id', documentTypeId);
  params.append('sort_by', sortBy);
  params.append('sort_order', sortOrder);

  return fetchJson<TaskPage>('/approvals/my-tasks?' + params.toString());
}

export async function listInboxTypes(fetchJson: FetchJson) {
  const types = await fetchJson<{ id: number; name: string }[]>('/document-types');
  return Array.isArray(types) ? types : [];
}
