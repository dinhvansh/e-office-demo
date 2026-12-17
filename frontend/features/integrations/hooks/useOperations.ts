import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { operations, type Recovery } from '../api/operations';

export function useSandboxProbe(connectionId: number) {
  const { fetchJson } = useAuth();
  return useMutation({ mutationFn: () => operations(fetchJson).probe(connectionId), retry: false });
}

export function useDocumentSync(documentId: number) {
  const { fetchJson, tenant, user, hasPermission } = useAuth();
  const client = useQueryClient();
  const api = operations(fetchJson);
  const queryKey = ['document-integration-status', documentId, tenant?.id, user?.id];
  const query = useQuery({ queryKey, queryFn: () => api.status(documentId), retry: false,
    enabled: hasPermission('integration_reference:read_all') });
  const recovery = useMutation({
    mutationFn: ({ id, action }: { id: number; action: Recovery }) => api.recover(id, action),
    retry: false,
    onSuccess: () => { toast.success('Đã xếp hàng xử lý đồng bộ ERP'); },
    onError: () => { toast.error('Không thể xếp hàng. Kiểm tra quyền và trạng thái đồng bộ.'); },
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
  const state = query.data?.status;
  const action: Recovery | null = state === 'RETRYABLE_FAILED' && hasPermission('integration_operation:retry') ? 'retry'
    : (state === 'UNKNOWN_COMMIT' || state === 'RECONCILIATION_REQUIRED') && hasPermission('integration_operation:reconcile') ? 'reconcile' : null;
  return { query, recovery, action };
}
