'use client';

import { useI18n } from '@/components/providers/i18n-provider';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Files } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { useDynamicFormCapabilities } from '@/components/dynamic-forms/use-dynamic-form-capabilities';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';
import { AsyncErrorState, AsyncListSkeleton } from '@/components/ui/async-state';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { RequestProgress } from '@/features/workspace/RequestProgress';
import { generationLabels, formatRecordTime, recordStates, type RecordDetail } from '../model/records';

function RecordHistory({ item }: { item: RecordDetail }) {
  const { t, locale } = useI18n();
  const events = [{ key: 'created', time: item.created_at, label: t('workspace.draftCreated') }];
  for (const run of item.generation_runs) {
    const type = run.purpose === 'OFFICIAL' ? t('workspace.official') : t('workspace.previewPdf');
    const result = generationLabels[run.status];
    const pages = run.output_page_count ? ' · ' + run.output_page_count + ' ' + t(run.output_page_count === 1 ? 'workspace.onePage' : 'workspace.pages') : '';
    events.push({ key: 'pdf-' + run.id, time: run.created_at, label: type + ' · ' + (result ? t(result) : run.status) + pages });
  }
  if (item.materialized_at) events.push({ key: 'document', time: item.materialized_at, label: t('workspace.created') });
  if (item.cancelled_at) events.push({ key: 'cancel', time: item.cancelled_at, label: t('workspace.cancelledRecord') });
  if (item.status === 'SUPERSEDED') events.push({ key: 'replaced', time: item.updated_at, label: t('workspace.superseded') });
  return (
    <Card className="space-y-4 p-5 shadow-sm">
      <h2 className="font-semibold">{t('workspace.history')}</h2>
      <ol className="ml-2 border-l border-slate-200">
        {events.sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).map(event => (
          <li key={event.key} className="relative pb-5 pl-5 last:pb-0">
            <span className="absolute -left-1.5 top-1 size-3 rounded-full border-2 border-white bg-blue-600 ring-1 ring-blue-200" />
            <p className="text-sm font-medium">{event.label}</p>
            <time dateTime={event.time} className="text-xs text-muted-foreground">{formatRecordTime(event.time, locale)}</time>
          </li>
        ))}
      </ol>
      {item.generation_runs.length === 10 && <p className="text-xs text-muted-foreground">{t('workspace.recentRuns')}</p>}
    </Card>
  );
}

export function RecordDetailPage() {
  const { t, locale } = useI18n();
  const id = Number(useParams<{ id: string }>().id);
  const { fetchJson, tenant, user, hasPermission } = useAuth();
  const allowed = hasPermission('documents:create');
  const flags = useDynamicFormCapabilities(allowed);
  const enabled = allowed && flags.capabilities.dynamic_forms && !flags.isError && Number.isSafeInteger(id) && id > 0;
  const detail = useQuery({
    queryKey: ['my-record', tenant?.id, user?.id, id],
    queryFn: () => fetchJson<RecordDetail>('/form-instances/mine/' + id),
    enabled, retry: false,
    refetchInterval: state => ['GENERATING', 'GENERATION_PENDING'].includes(state.state.data?.status ?? '') ? 5000 : false,
  });
  const item = detail.data;
  const canRead = hasPermission('documents:read');
  const pending = item?.status === 'GENERATION_PENDING' || item?.status === 'GENERATING';
  return (
    <div className="min-w-0 space-y-4 pb-20">
      <DashboardHeaderPortal icon={Files} title={t('workspace.recordDetails')} description={t('workspace.detailsHint')} />
      <Button variant="outline" asChild><Link href="/requests"><ArrowLeft className="mr-2 size-4" />{t('workspace.mine')}</Link></Button>
      {flags.isLoading || detail.isLoading ? <AsyncListSkeleton label={t('workspace.loadingRecords')} /> : flags.isError ? (
        <AsyncErrorState retryLabel={t('workspace.retry')} message={t('workspace.settingsError')} onRetry={() => void flags.refetch()} />
      ) : !enabled || detail.isError || !item || item.id !== id ? (
        <AsyncErrorState retryLabel={t('workspace.retry')} message={t('workspace.notFound')}
          onRetry={() => void (enabled ? detail.refetch() : flags.refetch())} />
      ) : (
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
          <Card className="min-w-0 space-y-4 p-5 shadow-sm">
            <Badge variant="secondary">{t(recordStates[item.status])}</Badge>
            <h2 className="break-words text-xl font-semibold">{item.document_type.name} · #{item.id}</h2>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              {[
                [t('workspace.code'), item.document_type.code], [t('workspace.version'), item.release.version_no],
                [t('workspace.revision'), item.revision_no], [t('workspace.updated'), formatRecordTime(item.updated_at, locale)],
              ].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt>
                <dd className="break-words font-medium">{value}</dd></div>)}
            </dl>
            <div className="flex flex-wrap gap-2">
              {item.document_id && canRead && (
                <Button asChild><Link href={'/documents/' + item.document_id + '/flow'} prefetch={false}>{t('workspace.progress')}</Link></Button>
              )}
              <Button variant={item.document_id || pending || item.status === 'CANCELLED' || item.status === 'SUPERSEDED' ? 'outline' : 'default'} asChild>
                <Link href={'/requests/drafts/' + item.id} prefetch={false}>
                  {item.status === 'DRAFT' ? t('workspace.resume') : item.status === 'READY' ? t('workspace.finish') :
                    item.status === 'GENERATION_FAILED' ? t('workspace.pdfError') : t('workspace.view')}
                </Link>
              </Button>
            </div>
          </Card>
          <RecordHistory item={item} />
          {canRead && item.document_id && <RequestProgress task={{ document_id: item.document_id, document_title: item.document_type.name }} />}
        </div>
      )}
    </div>
  );
}
