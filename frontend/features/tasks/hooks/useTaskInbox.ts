'use client';

import { useState } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { actionable, defaults, type Task } from '../model/inbox';
import { listInboxTypes, listTasks } from '../api/inbox.api';

// Presentation state only. Retain up to 20 visited entries per provider, independent
// of inactive query GC. Neither the URL nor browser storage contains search text.
const snapshots = new WeakMap<QueryClient, Map<string, typeof defaults>>();

export function useTaskInbox(active = false) {
  const { fetchJson, tenant, user } = useAuth();
  const router = useRouter();
  const cache = useQueryClient();
  const scope = [tenant?.id, user?.id];
  const key = (entry: string) => JSON.stringify([...scope, entry]);
  const [filters, setFilters] = useState<typeof defaults>(() => {
    const entry = typeof window !== 'undefined' && window.history.state?.taskEntry;
    return (entry && snapshots.get(cache)?.get(key(entry))) || (active ? { ...defaults, view: 'active' } : defaults);
  });
  const update = (patch: Partial<typeof defaults>) =>
    setFilters(previous => ({ ...previous, page: 1, ...patch }));
  const setPage = (page: number) => update({ page });

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['my-tasks', 'inbox', ...scope, filters],
    queryFn: () => listTasks(fetchJson, filters),
    staleTime: 0,
    refetchInterval: 5000,
    refetchOnWindowFocus: true,
  });
  const { data: documentTypes } = useQuery({
    queryKey: ['document-types', 'inbox', ...scope],
    queryFn: () => listInboxTypes(fetchJson),
  });

  const tasks = data?.tasks || [];
  const pagination = data?.pagination || { page: 1, limit: 10, total: 0, totalPages: 0 };
  const statistics = data?.statistics || { total: 0, approval_pending: 0, signing_pending: 0, completed: 0 };

  const handleTaskClick = (task: Task) => {
    const target = task.task_type === 'approval' ? task.task_id : task.sign_request_id;
    if (!target) return;
    const taskEntry = window.history.state?.taskEntry || crypto.getRandomValues(new Uint32Array(2)).join('-');
    const entries = snapshots.get(cache) ?? new Map<string, typeof defaults>();
    entries.delete(key(taskEntry));
    entries.set(key(taskEntry), filters);
    if (entries.size > 20) entries.delete(entries.keys().next().value!);
    snapshots.set(cache, entries);
    window.history.replaceState({ ...window.history.state, taskEntry }, '');
    router.push(task.task_type === 'approval'
      ? '/approvals/' + target
      : '/sign-requests/' + target + (actionable(task) ? '/internal-sign' : ''));
  };

  return {
    hasData: Boolean(data), filters, update, setPage, reset: () => setFilters(defaults), tasks, pagination, statistics,
    documentTypes, isLoading, isError, isFetching, refetch, handleTaskClick,
  };
}
