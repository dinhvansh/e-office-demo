import { useRef, useState, type MouseEvent } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Filter, Plus, Upload } from 'lucide-react';
import { AsyncEmptyState, AsyncErrorState, AsyncListSkeleton } from '@/components/ui/async-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { ListOptions, Row } from '../api/records';
import { useRecordList, useRecordReport } from '../hooks/useRecords';
import { reason } from '../hooks/useStudio';
import { columns, display, states, time } from '../model/records';
import type { App, Entity, Field, Manifest, View } from '../model/types';
import { Check, Picker } from './Controls';
import { FieldInput } from './FieldInput';
import { RecordDialog, type RecordDialogMode } from './RecordDialog';

type Props = { app: App; manifest: Manifest };
type Open = (event: MouseEvent<HTMLButtonElement>, mode: RecordDialogMode) => void;
type Query = Omit<ListOptions, 'cursor' | 'limit'>;
const empty = <AsyncEmptyState title="Chưa có hồ sơ" description="Chưa có dữ liệu phù hợp với lựa chọn hiện tại." />;

function Report({ app, entity, view }: { app: App; entity: Entity; view: View }) {
  const group = entity.fields.find(f => f.key === view.groupBy);
  const sum = entity.fields.find(f => f.key === view.aggregate?.field);
  const query = useRecordReport(app, entity.key, { group: group?.key, sum: sum?.key });
  if (query.isPending) return <AsyncListSkeleton />;
  if (query.isError) return <AsyncErrorState message={reason(query.error)} onRetry={() => void query.refetch()} />;
  const { groups, truncated } = query.data;
  if (!groups.length) return empty;
  const max = Math.max(1, ...groups.map(row => row.count));
  return <Card className="min-w-0 divide-y overflow-hidden rounded-2xl">
    <div className="flex flex-wrap items-center justify-between gap-2 p-4">
      <h3 className="font-semibold">{view.label}</h3>
      <p className="text-sm text-slate-500">{group ? 'Nhóm theo ' + group.label : 'Tất cả hồ sơ'}</p>
    </div>
    {groups.map((row, i) => <div key={i} className="space-y-2 p-4">
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <span className="break-all font-medium">{group ? display(row.value, group) : 'Tổng cộng'}</span>
        <span>{row.count} hồ sơ</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
        <div className="h-full rounded-full bg-blue-600" style={{ width: (100 * row.count / max) + '%' }} />
      </div>
      {sum && <p className="break-words text-sm text-slate-600">{sum.label} · {display(row.total, sum)}</p>}
    </div>)}
    {truncated && <p role="status" className="p-4 text-sm text-slate-600">Đã đạt giới hạn hiển thị nhóm. Báo cáo chỉ hiển thị một phần.</p>}
  </Card>;
}

function Results({ rows, entity, view, open }: { rows: Row[]; entity: Entity; view?: View; open: Open }) {
  if (!rows.length) return empty;
  const fields = columns(entity, view);
  const board = view?.type === 'KANBAN';
  function card(row: Row) {
    return <button key={row.id} type="button" onClick={event => open(event, { kind: 'detail', id: row.id })}
      className={'block w-full min-w-0 space-y-3 bg-white p-4 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ' +
        (board ? 'rounded-xl border shadow-sm' : '')}>
      <span className={'grid gap-2 ' + (board ? '' : 'sm:grid-cols-2 lg:grid-cols-3')}>
        {fields.map((field, i) => <span key={field.key} className="min-w-0">
          <span className="block truncate text-xs text-slate-500">{field.label}</span>
          <span className={'block truncate text-sm ' + (i ? 'text-slate-700' : 'font-semibold text-blue-700')}>
            {display(row.values[field.key], field)}
          </span>
        </span>)}
      </span>
      <span className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <Badge variant="secondary">{states[row.state]}</Badge>{time(row.updated_at)}
        <ChevronRight size={16} className="ml-auto" aria-hidden />
      </span>
    </button>;
  }
  if (!board || !view.groupBy) return <Card className="min-w-0 divide-y overflow-hidden rounded-2xl">{rows.map(card)}</Card>;
  const buckets = new Map<string, Row[]>();
  for (const row of rows) {
    const name = String(row.values[view.groupBy] ?? 'Chưa phân nhóm');
    buckets.set(name, [...(buckets.get(name) ?? []), row]);
  }
  return <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">
    {[...buckets].map(([title, items]) => <section key={title} className="min-w-0 space-y-3 rounded-2xl border bg-slate-50 p-3">
      <h3 className="break-words text-sm font-semibold">{title} · {items.length}</h3>
      {items.map(card)}
    </section>)}
  </div>;
}

function Filters({ fields, query, change }: { fields: Field[]; query: Query; change: (options: Query) => void }) {
  const [filter, setFilter] = useState(query.filter ?? '-');
  const [value, setValue] = useState<unknown>(query.value ?? '');
  const selected = fields.find(field => field.key === filter);
  const raw = String(value ?? '').trim();
  const invalidDecimal = !!selected && ['MONEY', 'DECIMAL', 'COMPUTED'].includes(selected.type) &&
    !!raw && !/^-?(?:0|[1-9]\d{0,25})(?:\.\d{1,6})?$/.test(raw);
  const labels = Object.fromEntries(fields.map(field => [field.key, field.label]));
  return <div className="space-y-3 rounded-xl border bg-slate-50 p-3">
    <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <div className="min-w-0 space-y-1.5"><p className="text-sm font-medium">Lọc theo</p>
        <Picker label="Trường lọc" items={{ '-': 'Tất cả hồ sơ', ...labels }} value={filter}
          change={next => { setFilter(next); setValue(''); }} /></div>
      {selected && (selected.type === 'COMPUTED' || selected.type === 'REFERENCE' ?
        <Input value={String(value ?? '')} placeholder={selected.type === 'REFERENCE' ? 'ID tham chiếu' : selected.label}
          aria-label="Giá trị lọc" onChange={e => setValue(e.target.value)} /> :
        <FieldInput field={{ ...selected, required: false }} value={value} change={setValue} />)}
      <div className="min-w-0 space-y-1.5"><p className="text-sm font-medium">Sắp xếp</p>
        <div className="flex min-w-0 gap-2">
          <Picker label="Sắp xếp theo" items={{ '-': 'Mặc định', ...labels }} value={query.sort ?? '-'}
            change={sort => change({ ...query, sort: sort === '-' ? undefined : sort })} />
          <Button variant="outline" size="icon" className="shrink-0"
            aria-label={query.direction === 'asc' ? 'Tăng dần' : 'Giảm dần'}
            onClick={() => change({ ...query, direction: query.direction === 'asc' ? 'desc' : 'asc' })}>
            {query.direction === 'asc' ? <ArrowUp /> : <ArrowDown />}</Button>
        </div>
      </div>
    </div>
    <div className="flex flex-wrap gap-2">
      {invalidDecimal && <p className="w-full text-sm text-red-600" role="alert">Dùng dấu chấm và tối đa 6 chữ số thập phân, ví dụ 1250.25.</p>}
      <Button size="sm" disabled={!!selected && (!raw || invalidDecimal)}
        onClick={() => change({ ...query, filter: selected?.key, value: selected ? raw : undefined })}>Áp dụng</Button>
      <Button size="sm" variant="outline" onClick={() => { setFilter('-'); setValue(''); change({ direction: 'desc' }); }}>Đặt lại</Button>
    </div>
  </div>;
}

function Collection({ app, manifest, entity }: Props & { entity: Entity }) {
  const views = manifest.views?.filter(view => view.entity === entity.key && ['LIST', 'REPORT', 'KANBAN'].includes(view.type)) ?? [];
  const [viewKey, setViewKey] = useState(views.find(view => view.type === 'LIST')?.key ?? '-');
  const view = views.find(item => item.key === viewKey);
  const [mode, setMode] = useState<RecordDialogMode | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [filters, setFilters] = useState(false);
  const [options, setOptions] = useState<Query>({ direction: 'desc' });
  const [cursors, setCursors] = useState<string[]>([]);
  const report = view?.type === 'REPORT';
  const list = useRecordList(app, entity.key, { ...options, cursor: cursors.at(-1), limit: 25 }, !report);
  const steward = !!entity.master && app.role === 'STEWARD';
  const editable = !entity.master || steward;
  const fields = entity.fields.filter(field => field.indexed && !field.sensitive);
  const open: Open = (event, next) => { opener.current = event.currentTarget; setMode(next); };
  function change(next: Query) { setOptions(next); setCursors([]); }
  const next = list.data?.nextCursor;
  const labels = Object.fromEntries(views.map(item => [item.key, item.label]));
  if (!views.some(item => item.type === 'LIST')) labels['-'] = 'Danh sách';
  return <div className="min-w-0 space-y-3">
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {Object.keys(labels).length > 1 && <div className="w-full min-w-0 sm:w-52">
        <Picker label="Chế độ xem" items={labels} value={viewKey}
          change={key => { setViewKey(key); setCursors([]); }} /></div>}
      {!report && !!fields.length && <Button variant="outline" aria-expanded={filters} onClick={() => setFilters(!filters)}>
        <Filter />Bộ lọc{options.filter ? ' (1)' : ''}</Button>}
      {steward && !report && <Check label="Cả mục tạm ngưng" value={options.includeInactive}
        change={value => change({ ...options, includeInactive: value || undefined })} />}
      <div className="ml-auto flex flex-wrap gap-2">
        {steward && <Button variant="outline" onClick={e => open(e, { kind: 'import' })}><Upload />Nhập danh mục</Button>}
        {editable && <Button onClick={e => open(e, { kind: 'create' })}><Plus />{entity.master ? 'Thêm mục' : 'Tạo hồ sơ'}</Button>}
      </div>
    </div>
    {report ? <Report app={app} entity={entity} view={view} /> : <>
      {filters && <Filters fields={fields} query={options} change={change} />}
      {list.isPending ? <AsyncListSkeleton /> : list.isError ? <AsyncErrorState message={reason(list.error)} retryLabel={cursors.length ? 'Về trang đầu' : 'Thử lại'}
        onRetry={() => cursors.length ? setCursors([]) : void list.refetch()} /> : <>
        {view?.type === 'KANBAN' && !!(next || cursors.length) && <p className="text-xs text-slate-500">Các nhóm chỉ tính hồ sơ trên trang này.</p>}
        <Results rows={list.data.items} entity={entity} view={view} open={open} />
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
          <span>{list.data.total} {entity.master ? 'mục' : 'hồ sơ'} · Trang {cursors.length + 1}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="icon" aria-label="Trang trước" disabled={!cursors.length || list.isFetching}
              onClick={() => setCursors(cursors.slice(0, -1))}><ChevronLeft /></Button>
            <Button variant="outline" size="icon" aria-label="Trang sau" disabled={!next || list.isFetching}
              onClick={() => next && setCursors([...cursors, next])}><ChevronRight /></Button>
          </div>
        </div>
      </>}
    </>}
    {mode && <RecordDialog {...{ app, manifest, entity, mode, opener }} close={() => setMode(null)} />}
  </div>;
}

export function Records({ app, manifest }: Props) {
  const [key, setKey] = useState(manifest.entities[0]?.key);
  const entity = manifest.entities.find(item => item.key === key) ?? manifest.entities[0];
  if (!['USER', 'STEWARD'].includes(app.role) || !entity) return null;
  return <div className="min-w-0 space-y-3">
    {manifest.entities.length > 1 && <div className="max-w-sm">
      <Picker label="Loại hồ sơ" items={Object.fromEntries(manifest.entities.map(item => [item.key, item.label ?? item.key]))}
        value={entity.key} change={setKey} /></div>}
    <Collection {...{ app, manifest, entity }} key={[app.id, app.environment, app.role, app.active_release_id, entity.key].join('/')} />
  </div>;
}
