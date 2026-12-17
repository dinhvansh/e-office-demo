import type { DocumentType, DocumentTypePolicy } from '@/lib/types';
import type { Draft } from '../model/editor';

type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;
const policyPath = (id: number) => '/settings/document-type-policy/' + id;

export const listTypes = (request: FetchJson) => request<DocumentType[]>('/document-types');
export const deleteType = (request: FetchJson, id: number) => request('/document-types/' + id, { method: 'DELETE' });
export const createType = (request: FetchJson, draft: Draft) =>
  request<DocumentType>('/document-types', { method: 'POST', body: JSON.stringify({
    code: draft.code, name: draft.name, description: draft.description, category: draft.category,
    require_numbering: true, numbering_pattern: draft.numbering_pattern,
  }) });
export const updateType = (request: FetchJson, id: number, patch: Partial<Draft>) =>
  request<DocumentType>('/document-types/' + id, { method: 'PUT', body: JSON.stringify(patch) });

export async function readPolicy(request: FetchJson, id: number) {
  const policy = await request<DocumentTypePolicy>(policyPath(id));
  if (!policy?.visibility || !Array.isArray(policy.acl_templates) || !Array.isArray(policy.advanced_policies)) {
    throw new Error('Dữ liệu phân quyền không đầy đủ.');
  }
  return policy;
}

export const writePolicy = (request: FetchJson, id: number, policy: DocumentTypePolicy) =>
  request(policyPath(id), { method: 'POST', body: JSON.stringify(policy) });
