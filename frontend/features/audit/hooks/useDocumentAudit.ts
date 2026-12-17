import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/components/providers/auth-provider';
import { loadDocumentAudit } from '../api/documentAudit';

export function useDocumentAudit(id: number) {
  const { user, tenant, fetchJson } = useAuth();
  const valid = Number.isSafeInteger(id) && id > 0;
  // Owners and authorized department leads may read without the global audit grant.
  // The document-specific API is the authority for this decision.
  const query = useQuery({
    queryKey: ['audit', id, tenant?.id, user?.id],
    queryFn: () => loadDocumentAudit(fetchJson, id),
    enabled: valid && Boolean(tenant?.id && user?.id),
    retry: false,
    gcTime: 0,
  });
  const status = query.error && 'status' in query.error ? query.error.status : null;
  return { query, valid, denied: status === 403 || status === 404, scope: [tenant?.id, user?.id, id].join('/') };
}
