import { useI18n } from '@/components/providers/i18n-provider';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { toast } from 'sonner';

type Result = { destination: string | null; unavailable: boolean };
const supported = /^\/(?:documents\/[1-9]\d*\/flow(?:#discussion)?|requests\/drafts\/[1-9]\d*|approvals\/[1-9]\d*|approvals\?filter=pending|sign-requests\/[1-9]\d*\/internal-sign)$/;

export function useNotificationOpen(onNavigate?: () => void) {
  const { t } = useI18n();
  const { fetchJson } = useAuth();
  const router = useRouter();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => fetchJson<Result>('/notifications/' + id + '/read?open=true', { method: 'PATCH' }),
    onSuccess: ({ destination, unavailable }) => {
      if (destination && supported.test(destination)) {
        onNavigate?.();
        router.push(destination);
      } else if (unavailable || destination) {
        toast.error(t('workspace.denied'));
      }
    },
    onError: () => toast.error(t('workspace.openError')),
    onSettled: () => client.invalidateQueries({ queryKey: ['notifications'] }),
  });
}
