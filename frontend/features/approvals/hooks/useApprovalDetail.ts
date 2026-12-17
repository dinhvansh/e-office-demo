import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { decideApproval, getApproval, getApprovalFlow } from '../api/approval.api';
import { actionLabels, type ApprovalAction } from '../model/approval';

export function useApprovalDetail(id: number) {
  const { fetchJson, tenant, user } = useAuth();
  const router = useRouter();
  const cache = useQueryClient();
  const scope = [tenant?.id, user?.id, id];
  const detail = useQuery({
    queryKey: ['approval-detail', ...scope],
    queryFn: () => getApproval(fetchJson, id),
    retry: false, gcTime: 0, refetchOnWindowFocus: false,
  });
  const documentId = detail.data?.document.id;
  const flow = useQuery({
    queryKey: ['approval-flow', ...scope, documentId],
    queryFn: () => getApprovalFlow(fetchJson, documentId!),
    enabled: Boolean(documentId), retry: false, gcTime: 0,
  });
  useEffect(() => {
    if (detail.error) {
      toast.error('Không thể tải thông tin phê duyệt');
      router.replace('/my-tasks');
    }
  }, [detail.error, router]);

  const decision = useMutation({
    mutationFn: ({ action, comment }: { action: ApprovalAction; comment: string }) =>
      decideApproval(fetchJson, id, action, comment),
    onSuccess: (_, { action }) => {
      void cache.invalidateQueries({ queryKey: ['my-tasks'] });
      toast.success(actionLabels[action] + ' thành công');
      router.push('/my-tasks');
    },
    onError: error => toast.error(error.message || 'Không thể xử lý phê duyệt'),
  });
  const refresh = async () => {
    const result = await detail.refetch();
    if (!result.error && documentId && result.data?.document.id === documentId) await flow.refetch();
  };
  return { detail, flow, decision, refresh, user };
}
