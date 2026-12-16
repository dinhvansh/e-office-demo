import type { AvailableRequestType, CreatedRequestDraft } from '../model/request.types';

type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;

export const listAvailableRequestTypes = (fetchJson: FetchJson) =>
  fetchJson<AvailableRequestType[]>('/form-instances/available-document-types?catalog=1');

export const createRequestDraft = (fetchJson: FetchJson, documentTypeId: number) =>
  fetchJson<CreatedRequestDraft>('/form-instances', {
    method: 'POST',
    body: JSON.stringify({ document_type_id: documentTypeId }),
  });
