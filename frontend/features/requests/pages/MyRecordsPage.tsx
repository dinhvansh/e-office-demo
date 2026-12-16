'use client';

import { useI18n } from '@/components/providers/i18n-provider';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FilePlus2, Files, ArrowRight, Search } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { useDynamicFormCapabilities } from '@/components/dynamic-forms/use-dynamic-form-capabilities';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { AsyncErrorState, AsyncListSkeleton } from '@/components/ui/async-state';
import { formatRecordTime, recordStates, type RecordPage } from '../model/records';

const views = [
  ['all', 'workspace.all'], ['drafts', 'workspace.draft'], ['processing', 'workspace.generate'],
  ['materialized', 'workspace.materialized'], ['closed', 'workspace.closed'],
] as const;

export function MyRecordsPage() {
  const { t, locale } = useI18n();
  const { user, tenant, fetchJson, hasPermission } = useAuth();
  const allowed = hasPermission('documents:create');
  const flags = useDynamicFormCapabilities(allowed);
  const [view, setView] = useState('all');
  const [page, setPage] = useState(1);
  const [text, setText] = useState('');
  const [q, setQuery] = useState('');
  const enabled = allowed && flags.capabilities.dynamic_forms && !flags.isError;
  const records = useQuery({
    queryKey: ['my-records', tenant?.id, user?.id, view, page, q],
    queryFn: () => fetchJson<RecordPage>('/form-instances/mine?' + new URLSearchParams({ view, page: String(page), q })),
    enabled, retry: false,
  });
  const data = records.data;
  const reset = () => { setText(''); setQuery(''); setView('all'); setPage(1); };
  return (
    <div className="min-w-0 space-y-4 pb-20">
      <DashboardHeaderPortal icon={Files} title={t('workspace.mine')} description={t('workspace.track')} />
      {flags.isLoading ? <AsyncListSkeleton label={t('workspace.loading')} /> : flags.isError ? (
        <AsyncErrorState message={t('workspace.settingsError')} onRetry={() => void flags.refetch()} retryLabel={t('workspace.retry')} />
      ) : !enabled ? <p role="alert">{t('workspace.unavailable')}</p> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <form className="flex w-full min-w-0 gap-2 sm:max-w-md" onSubmit={event => {
              event.preventDefault(); setQuery(text.trim()); setPage(1);
            }}>
              <Input type="search" className="min-w-0 bg-card" maxLength={100} value={text} onChange={event => setText(event.target.value)}
                placeholder={t('workspace.queryHint')} aria-label={t('workspace.searchRecords')} />
              <Button variant="outline" type="submit"><Search className="mr-1 size-4" />{t('workspace.search')}</Button>
            </form>
            <Button asChild><Link href="/requests/create"><FilePlus2 className="mr-2 size-4" />{t('workspace.create')}</Link></Button>
          </div>
          <Tabs value={view} onValueChange={value => { setView(value); setPage(1); }}>
            <TabsList aria-label={t('workspace.recordStatus')} className="h-auto w-full flex-wrap justify-start sm:w-auto"
              onFocus={event => event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' })}>
              {views.map(([key, label]) => <TabsTrigger className="min-h-11 flex-auto basis-[30%] whitespace-normal px-2 sm:basis-auto sm:px-3" key={key} value={key}>{t(label)}</TabsTrigger>)}
            </TabsList>
            <TabsContent value={view} className="mt-4 space-y-3">
              {records.isLoading ? <AsyncListSkeleton label={t('workspace.loadingRecords')} /> : records.isError || !data ? (
                <AsyncErrorState message={t('workspace.recordsError')} retryLabel={t('workspace.retry')} onRetry={() => void records.refetch()} />
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 break-words text-sm text-muted-foreground" role="status">{data.total} {t(data.total === 1 ? 'workspace.oneRecord' : 'workspace.records')}{q && ' · ' + q}</p>
                    <Button size="sm" variant="ghost" onClick={reset}>{t('workspace.reset')}</Button>
                  </div>
                  <Card className="divide-y shadow-sm">
                    {!data.items.length && <p className="p-8 text-center text-muted-foreground">{t('workspace.noRecords')}</p>}
                    {data.items.map(item => (
                      <div key={item.id} className="flex flex-wrap items-center gap-3 p-4">
                        <div className="min-w-0 basis-full sm:flex-1">
                          <Link href={'/requests/' + item.id} prefetch={false} className="break-words font-semibold text-blue-700 hover:underline">
                            {item.document_type.name} · #{item.id}
                          </Link>
                          <p className="mt-1 break-words text-xs text-muted-foreground">
                            {item.document_type.code} {t('workspace.revisionLabel')} {item.revision_no} · {formatRecordTime(item.updated_at, locale)}
                          </p>
                        </div>
                        <Badge variant="secondary">{t(recordStates[item.status])}</Badge>
                        <Button className="ml-auto" variant={item.status === 'DRAFT' ? 'default' : 'outline'} asChild>
                          <Link prefetch={false} href={item.status === 'DRAFT' ? '/requests/drafts/' + item.id : '/requests/' + item.id}>
                            {item.status === 'DRAFT' ? t('workspace.continue') : t('workspace.details')}<ArrowRight className="ml-1 size-4" />
                          </Link>
                        </Button>
                      </div>
                    ))}
                  </Card>
                  {(page > 1 || data.totalPages > 1) && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('workspace.previousPage')}</Button>
                      <span className="text-sm">{page} / {Math.max(page, data.totalPages)}</span>
                      <Button variant="outline" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>{t('workspace.nextPage')}</Button>
                    </div>
                  )}
                </>
              )}
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
