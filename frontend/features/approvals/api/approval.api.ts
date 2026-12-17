import type { ApprovalAction, ApprovalDetail, WorkflowFlowData } from '../model/approval';

type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;

export function getApproval(fetchJson: FetchJson, id: number) {
  return fetchJson<ApprovalDetail>(`/approvals/${id}`);
}

export function getApprovalFlow(fetchJson: FetchJson, documentId: number) {
  return fetchJson<WorkflowFlowData>(`/documents/${documentId}/flow`);
}

export function decideApproval(fetchJson: FetchJson, id: number, action: ApprovalAction, comment: string) {
  return fetchJson(`/approvals/${id}/${action}`, {
    method: 'POST',
    body: JSON.stringify({ comment: comment.trim() || undefined }),
  });
}
