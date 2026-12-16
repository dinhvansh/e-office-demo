import type { DraftSelection, RecordDetail, RecordPage } from '../model/records';
import type { AvailableRequestType, CreatedRequestDraft } from '../model/request.types';

type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;

export const listAvailableRequestTypes = (fetchJson: FetchJson) =>
  fetchJson<AvailableRequestType[]>('/form-instances/available-document-types?catalog=1');

export const createRequestDraft = (fetchJson: FetchJson, documentTypeId: number) =>
  fetchJson<CreatedRequestDraft>('/form-instances', {
    method: 'POST',
    body: JSON.stringify({ document_type_id: documentTypeId }),
  });

export const cancelRequestDraft = (fetchJson: FetchJson, row: DraftSelection) =>
  fetchJson<{ id: number; status: string }>('/form-instances/' + row.id + '/cancel', {
    method: 'POST', body: JSON.stringify({ expected_lock_version: row.lock_version, draft_only: true }),
  });

export const listMyRecords = (fetchJson: FetchJson, view: string, page: number, q: string) =>
  fetchJson<RecordPage>('/form-instances/mine?' + new URLSearchParams({ view, page: String(page), q }));

export const getMyRecord = (fetchJson: FetchJson, id: number) =>
  fetchJson<RecordDetail>('/form-instances/mine/' + id);
