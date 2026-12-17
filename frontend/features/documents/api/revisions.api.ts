export type Revision = {
  id: number;
  title: string;
  revision_no: number;
  revision_comment?: string | null;
  status: string | null;
  created_at: string;
  owner?: { full_name?: string | null; email?: string } | null;
  is_current: boolean;
  is_superseded: boolean;
};

export function listRevisions(fetchJson: <T>(path: string) => Promise<T>, documentId: string) {
  return fetchJson<{ revisions: Revision[] }>(`/documents/${documentId}/revision-history`);
}
