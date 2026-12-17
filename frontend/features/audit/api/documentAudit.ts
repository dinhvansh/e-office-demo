import type { AuditLogRecord, DocumentAuditSummary } from '@/lib/types';

export type AuditReport = { logs: AuditLogRecord[]; summary: DocumentAuditSummary };

export function loadDocumentAudit(fetchJson: <T>(path: string, init?: RequestInit) => Promise<T>, id: number) {
  return fetchJson<AuditReport>(`/audit/${id}`);
}
