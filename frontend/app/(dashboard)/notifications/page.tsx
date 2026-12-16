'use client';

import { useI18n } from '@/components/providers/i18n-provider';
import type { TranslationKey } from '@/i18n';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { useNotificationOpen } from '@/components/notifications/useNotificationOpen';
import { useAuth } from '@/components/providers/auth-provider';
import { AsyncEmptyState, AsyncErrorState, AsyncListSkeleton, AsyncStatus } from '@/components/ui/async-state';
import { Button } from '@/components/ui/button';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';
import { deleteNotification, getNotifications, getUnreadCount, markAllAsRead, markAsRead } from '@/lib/notifications';
import { formatDistanceToNow } from 'date-fns';
import { enGB, vi } from 'date-fns/locale';

const PAGE_SIZE = 20;

export default function NotificationsPage() {
  const { t, locale } = useI18n();
  const { fetchJson, tenant, user } = useAuth();
  const open = useNotificationOpen();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [feedback, setFeedback] = useState<TranslationKey>();
  const count = useQuery({ queryKey: ['notifications', tenant?.id, user?.id, 'unread'], queryFn: () => getUnreadCount(fetchJson), retry: false });
  const queryKey = ['notifications', tenant?.id, user?.id, 'history', page];
  const { data, isLoading, isError, refetch } = useQuery({ queryKey, queryFn: () => getNotifications(fetchJson, page, PAGE_SIZE), staleTime: 0, retry: false });
  const refresh = async () => { await queryClient.invalidateQueries({ queryKey: ['notifications'] }); };
  const markOne = useMutation({ onError: () => setFeedback('workspace.actionError'), mutationFn: (id: number) => markAsRead(fetchJson, id), onSuccess: async () => { setFeedback('workspace.marked'); await refresh(); } });
  const markAll = useMutation({ onError: () => setFeedback('workspace.actionError'), mutationFn: () => markAllAsRead(fetchJson), onSuccess: async () => { setFeedback('workspace.markedAll'); await refresh(); } });
  const remove = useMutation({ onError: () => setFeedback('workspace.actionError'), mutationFn: (id: number) => deleteNotification(fetchJson, id), onSuccess: async () => { setFeedback('workspace.deleted'); await refresh(); } });
  const notifications = data?.notifications || [];

  return <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6" aria-live="polite">
    <AsyncStatus message={feedback ? t(feedback) : (isLoading ? t('workspace.historyLoading') : '')} />
    {feedback === 'workspace.actionError' && <p role="alert" className="text-sm text-destructive">{t(feedback)}</p>}
    <DashboardHeaderPortal icon={Bell} title={t('workspace.notifications')} description={t('workspace.noticesHint')} actions={<Button variant="outline" onClick={() => markAll.mutate()} disabled={markAll.isPending || (!count.data && !notifications.some((item) => !item.is_read))}><CheckCheck className="mr-2 h-4 w-4" />{t('workspace.readAll')}</Button>} />
    {isLoading ? <AsyncListSkeleton rows={6} label={t('workspace.loadingHistory')} /> : isError ? <AsyncErrorState retryLabel={t('workspace.retry')} message={t('workspace.historyError')} onRetry={() => void refetch()} /> : notifications.length === 0 ? <AsyncEmptyState title={t('workspace.empty')} description={t('workspace.emptyHint')} /> : <section className="overflow-hidden rounded-lg border bg-card" aria-label={t('workspace.list')}>
      {notifications.map((notification) => <article key={notification.id} className={`flex gap-3 border-b p-4 last:border-0 ${notification.is_read ? '' : 'bg-blue-50/60'}`}>
        <Bell className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <button className="min-w-0 flex-1 break-words text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" disabled={open.isPending} onClick={() => open.mutate(notification.id)}><p className="font-medium">{notification.title}</p>{notification.message ? <p className="mt-1 text-sm text-muted-foreground">{notification.message}</p> : null}<p className="mt-2 text-xs text-muted-foreground">{formatDistanceToNow(new Date(notification.created_at), { addSuffix: true, locale: locale === 'en' ? enGB : vi })}{!notification.is_read ? ' ' + t('workspace.unreadSuffix') : ' ' + t('workspace.readSuffix')}</p></button>
        <div className="flex shrink-0 items-start gap-1">{!notification.is_read ? <Button size="icon" variant="ghost" aria-label={t('workspace.mark')} onClick={() => markOne.mutate(notification.id)} disabled={markOne.isPending}><CheckCheck className="h-4 w-4" /></Button> : null}<Button size="icon" variant="ghost" aria-label={t('workspace.delete')} onClick={() => remove.mutate(notification.id)} disabled={remove.isPending}><Trash2 className="h-4 w-4" /></Button></div>
      </article>)}
    </section>}
    {data && data.totalPages > 1 ? <nav className="flex flex-wrap items-center justify-between gap-2" aria-label={t('workspace.pagination')}><Button variant="outline" onClick={() => setPage((value) => value - 1)} disabled={page <= 1}><ChevronLeft className="mr-1 h-4 w-4" />{t('workspace.previous')}</Button><span className="text-sm text-muted-foreground">{t('workspace.page')} {data.page} / {data.totalPages}</span><Button variant="outline" onClick={() => setPage((value) => value + 1)} disabled={page >= data.totalPages}>{t('workspace.after')}<ChevronRight className="ml-1 h-4 w-4" /></Button></nav> : null}
  </div>;
}
