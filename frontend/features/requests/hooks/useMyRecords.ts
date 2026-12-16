'use client';

import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/components/providers/auth-provider';
import { getMyRecord, listMyRecords } from '../api/requests.api';

export function useMyRecords(view: string, page: number, q: string, enabled: boolean) {
  const { tenant, user, fetchJson } = useAuth();
  return useQuery({
    queryKey: ['my-records', tenant?.id, user?.id, view, page, q],
    queryFn: () => listMyRecords(fetchJson, view, page, q),
    enabled, retry: false,
  });
}

export function useMyRecord(id: number, enabled: boolean) {
  const { tenant, user, fetchJson } = useAuth();
  return useQuery({
    queryKey: ['my-record', tenant?.id, user?.id, id],
    queryFn: () => getMyRecord(fetchJson, id),
    enabled, retry: false,
    refetchInterval: state => ['GENERATING', 'GENERATION_PENDING'].includes(state.state.data?.status ?? '') ? 5000 : false,
  });
}
