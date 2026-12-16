import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckSquare, Square } from 'lucide-react';
import { useI18n } from '@/components/providers/i18n-provider';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { formatRecordTime, recordStates, type RequestRecord } from '../model/records';
import type { Layout } from './RecordViews';

type Draft = Pick<RequestRecord, 'id' | 'lock_version'>;

export function RecordResults({ items, layout }: { items: RequestRecord[]; layout: Layout }) {
  const { t, locale } = useI18n();
  const { fetchJson, user, tenant } = useAuth();
  const client = useQueryClient();
  const [selected, setSelected] = useState<Draft[]>([]);
  const [confirm, setConfirm] = useState(false);
  const drafts = items.filter(item => item.status === 'DRAFT' && Number.isInteger(item.lock_version)).slice(0, 10);
  const chosen = selected.filter(row => drafts.some(d => d.id === row.id && d.lock_version === row.lock_version));
  const cancel = useMutation({
    retry: false,
    mutationFn: (rows: Draft[]) => Promise.all(rows.map(async row => {
      try {
        const result = await fetchJson<{ id: number; status: string }>('/form-instances/' + row.id + '/cancel', {
          method: 'POST', body: JSON.stringify({ expected_lock_version: row.lock_version, draft_only: true }),
        });
        return { id: row.id, message: result.id === row.id && result.status === 'CANCELLED' ? 'recordViews.done' : 'recordViews.failed' } as const;
      } catch (error) {
        const status = (error as { status?: number })?.status;
        return { id: row.id, message: [403, 404, 409].includes(status ?? 0) ? 'recordViews.changed' : 'recordViews.failed' } as const;
      }
    })),
    onSuccess: async results => {
      const scope = [tenant?.id, user?.id];
      setSelected([]);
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
  function select(rows: Draft[]) {
    cancel.reset();
    setSelected(rows.map(({ id, lock_version }) => ({ id, lock_version })));
  }
  const board = layout !== 'list';
  const columns = new Map<string, RequestRecord[]>();
  for (const item of items) {
    const key = layout === 'type' ? item.document_type.code + ' · ' + item.document_type.name : item.status;
    const group = columns.get(key) ?? [];
    group.push(item);
    columns.set(key, group);
  }
  function renderRow(item: RequestRecord) {
    const checked = chosen.some(d => d.id === item.id);
    return <article key={item.id} className={'flex min-w-0 flex-wrap items-center gap-2 p-4 ' +
      (board ? 'rounded-xl border bg-white shadow-sm ' : '') + (checked ? 'ring-2 ring-inset ring-blue-400' : '')}>
      {drafts.includes(item) && <Button variant="ghost" size="icon" role="checkbox" aria-checked={checked}
        aria-label={t('recordViews.select') + ' #' + item.id} disabled={cancel.isPending}
        onClick={() => select(checked ? chosen.filter(d => d.id !== item.id) : [...chosen, item])}>
        {checked ? <CheckSquare className="text-blue-600" /> : <Square className="text-slate-500" />}
      </Button>}
      <div className={'min-w-0 flex-1 ' + (board ? 'basis-[65%]' : 'basis-[70%] sm:basis-0')}>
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
          {item.status === 'DRAFT' ? t('workspace.continue') : t('workspace.details')}<ArrowRight />
        </Link>
      </Button>
    </article>;
  }
  return <>
    {drafts.length > 0 && <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" disabled={cancel.isPending} onClick={() => select(chosen.length === drafts.length ? [] : drafts)}>
        {t(chosen.length === drafts.length ? 'recordViews.none' : 'recordViews.all')}
      </Button>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogTrigger asChild><Button className={chosen.length ? "h-auto min-h-10 whitespace-normal" : "hidden"} variant="destructive" disabled={!chosen.length || cancel.isPending}>
          {t('recordViews.cancel')} ({chosen.length})
        </Button></DialogTrigger>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogTitle className="pr-10">{t('recordViews.confirm', { count: chosen.length })}</DialogTitle>
          <DialogDescription>{t('recordViews.warning')}</DialogDescription>
          <p className="break-words text-sm">{chosen.map(d => '#' + d.id).join(', ')}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirm(false)}>{t('recordViews.keep')}</Button>
            <Button variant="destructive" disabled={!chosen.length || cancel.isPending}
              onClick={() => { setConfirm(false); cancel.mutate(chosen); }}>{t('recordViews.proceed')}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>}
    {cancel.isPending && <p role="status">{t('recordViews.busy')}</p>}
    {cancel.data && <div role="status" className="rounded-xl border bg-white p-3 text-sm">
      {cancel.data.map(row => <p key={row.id} className={row.message === 'recordViews.done' ? 'text-emerald-700' : 'text-amber-800'}>
        #{row.id} · {t(row.message)}
      </p>)}
    </div>}
    {!items.length ? <Card className="p-8 text-center text-muted-foreground">{t('workspace.noRecords')}</Card> :
      !board ? <Card className="divide-y shadow-sm">{items.map(renderRow)}</Card> : <>
        <p className="text-xs text-muted-foreground">{t('recordViews.pageOnly')}</p>
        <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] items-start gap-3">
          {Array.from(columns, ([key, rows]) => <section key={key} className="min-w-0 space-y-3 rounded-2xl bg-slate-100 p-3">
            <h2 className="flex items-center justify-between gap-2 text-sm font-semibold">
              <span className="min-w-0 break-words">{layout === 'type' ? key : t(recordStates[rows[0].status])}</span>
              <Badge variant="secondary" className="bg-white">{rows.length}</Badge>
            </h2>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-3">
              {rows.map(renderRow)}
            </div>
          </section>)}
        </div>
      </>}
  </>;
}
