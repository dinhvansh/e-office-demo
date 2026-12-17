import { useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { Activity, ChevronLeft, ChevronRight, FileText, GitBranch, PenLine, RotateCcw, Search } from 'lucide-react';
import { useI18n } from '@/components/providers/i18n-provider';
import { AsyncEmptyState } from '@/components/ui/async-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { AuditLogRecord } from '@/lib/types';
import { browserName, describe } from '../model/labels';

const pageSize = 20;

export function AuditTimeline({ logs }: { logs: AuditLogRecord[] }) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const [term, setTerm] = useState('');
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(1);
  const input = useRef<HTMLInputElement>(null);
  const items = useMemo(() => logs.map(log => describe(log, locale)), [logs, locale]);
  const technical = items.filter(item => item.category === 'technical').length;
  const categories = {
    all: en ? 'Business events' : 'Tất cả nghiệp vụ', document: en ? 'Documents' : 'Tài liệu',
    workflow: en ? 'Workflow' : 'Quy trình', sign: en ? 'Signing' : 'Trình ký',
    pdf: en ? 'Final PDF' : 'PDF hoàn tất', technical: (en ? 'Technical logs' : 'Log kỹ thuật') + ' (' + technical + ')',
  };
  const needle = term.trim().toLocaleLowerCase(locale);
  const filtered = items.filter(item => (category === 'all' ? item.category !== 'technical' : item.category === category) &&
    (!needle || [item.actor, item.email, item.label, item.comment, item.log.event].some(s => s?.toLocaleLowerCase(locale).includes(needle))));
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const search = en ? 'Search people, events or comments' : 'Tìm người, hoạt động hoặc nhận xét';
  const reset = () => { setTerm(''); setCategory('all'); setPage(1); input.current?.focus(); };
  const go = (next: number) => { setPage(next); input.current?.focus(); };
  return <section aria-labelledby="audit-history" className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
    <div className="flex flex-wrap items-center gap-3 border-b p-4">
      <h2 className="mr-auto font-semibold" id="audit-history">{en ? 'Activity history' : 'Lịch sử hoạt động'} <span role="status" className="font-normal text-slate-500">({filtered.length})</span></h2>
      <div className="relative min-w-0 basis-full md:basis-80">
        <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
        <Input ref={input} className="h-10 pl-9" value={term} placeholder={search} aria-label={search}
          onChange={event => { setTerm(event.target.value); setPage(1); }} />
      </div>
      <Select value={category} onValueChange={value => { setCategory(value); setPage(1); }}>
        <SelectTrigger className="h-10 w-48" aria-label={en ? 'Event type' : 'Loại hoạt động'}><SelectValue /></SelectTrigger>
        <SelectContent>{Object.entries(categories).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
      </Select>
      {(term || category !== 'all') && <Button size="icon" variant="ghost" aria-label={en ? 'Clear filters' : 'Xóa bộ lọc'} onClick={reset}><RotateCcw size={16} /></Button>}
    </div>
    {!filtered.length ? <AsyncEmptyState title={en ? 'No matching events' : 'Không có hoạt động phù hợp'}
      description={en ? 'Try a different search or event type.' : 'Thử từ khóa hoặc loại hoạt động khác.'} /> :
      <ol className="divide-y divide-slate-100">
        {filtered.slice((current - 1) * pageSize, current * pageSize).map(({ log, label, actor, email, comment, category: type }) => {
          const Icon = type === 'sign' ? PenLine : type === 'workflow' ? GitBranch : type === 'technical' ? Activity : FileText;
          const device = [browserName(log.ua), log.ip && 'IP ' + log.ip].filter(Boolean).join(' · ');
          return <li key={log.id} className="grid grid-cols-[2rem_minmax(0,1fr)] items-start gap-3 p-4 text-sm [overflow-wrap:anywhere]">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-50 text-blue-700"><Icon size={16} /></span>
            <div className="grid min-w-0 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <div><h3 className="font-medium text-slate-900">{label}</h3><time className="text-xs text-slate-500" dateTime={log.created_at}>{dayjs(log.created_at).format('DD/MM/YYYY HH:mm:ss')}</time></div>
              <div><p>{actor}</p>{email && email !== actor && <p className="text-xs text-slate-500">{email}</p>}</div>
              <div>{comment && <p className="whitespace-pre-wrap text-slate-700">{comment}</p>}{device && <p className="text-xs text-slate-500">{device}</p>}</div>
            </div>
          </li>;
        })}
      </ol>}
    {pages > 1 && <div className="flex items-center justify-end gap-3 border-t p-3 text-sm">
      {current} / {pages}
      <Button size="icon" variant="outline" disabled={current <= 1} aria-label={en ? 'Previous page' : 'Trang trước'} onClick={() => go(current - 1)}><ChevronLeft size={16} /></Button>
      <Button size="icon" variant="outline" disabled={current >= pages} aria-label={en ? 'Next page' : 'Trang sau'} onClick={() => go(current + 1)}><ChevronRight size={16} /></Button>
    </div>}
  </section>;
}
