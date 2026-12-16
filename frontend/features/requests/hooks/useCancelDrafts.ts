'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/components/providers/auth-provider';
import { cancelRequestDraft } from '../api/requests.api';
import type { DraftSelection } from '../model/records';

export function useCancelDrafts(onSettledSelection: () => void) {
  const { fetchJson, user, tenant } = useAuth();
  const client = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: (rows: DraftSelection[]) => Promise.all(rows.map(async row => {
      try {
        const result = await cancelRequestDraft(fetchJson, row);
        return { id: row.id, message: result.id === row.id && result.status === 'CANCELLED' ? 'recordViews.done' : 'recordViews.failed' } as const;
      } catch (error) {
        const status = (error as { status?: number })?.status;
        return { id: row.id, message: [403, 404, 409].includes(status ?? 0) ? 'recordViews.changed' : 'recordViews.failed' } as const;
      }
    })),
    onSuccess: async results => {
      const scope = [tenant?.id, user?.id];
      onSettledSelection();
      await Promise.all([
        client.invalidateQueries({ queryKey: ['my-records', ...scope] }),
        client.invalidateQueries({ queryKey: ['workspace-records', ...scope] }),
        ...results.flatMap(({ id }) => [
          client.invalidateQueries({ queryKey: ['my-record', ...scope, id] }),
          client.invalidateQueries({ queryKey: ['form-instance', id, ...scope] }),
        ]),
      ]);
    },
  });
}
