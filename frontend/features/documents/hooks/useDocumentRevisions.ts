import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/components/providers/auth-provider';
import { listRevisions } from '../api/revisions.api';

export function useDocumentRevisions(documentId: string, enabled: boolean) {
  const { fetchJson, tenant, user } = useAuth();
  return useQuery({
    queryKey: ['document-revision-history', documentId, tenant?.id, user?.id],
    enabled: enabled && Boolean(documentId && tenant?.id && user?.id),
    queryFn: () => listRevisions(fetchJson, documentId),
    retry: false,
  });
}
