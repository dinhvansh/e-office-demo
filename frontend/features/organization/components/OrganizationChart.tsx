'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Building2, ChevronDown, ChevronUp, Expand, Minus, Network, Plus, Search, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AsyncErrorState } from '@/components/ui/async-state';
import { cardHeight, cardWidth, departmentTree, layoutChart, reportingTree, type Branch, type DepartmentNode, type Person } from '../model/chart';

type Props = {
  company: string; departments: DepartmentNode[]; people?: Person[]; en: boolean;
  onOpen: (id: number) => void; loading: boolean; retry: () => void;
};

function initials(name: string) {
  return name.trim().split(/\s+/).slice(-2).map(word => word[0]).join('').toUpperCase();
}

export function OrganizationChart(props: Props) {
  const { en, departments, people, loading, retry } = props;
  const [staff, setStaff] = useState(false);
  const tree = useMemo(() => departmentTree(departments), [departments]);
  const roots = useMemo(() => staff ? reportingTree(people ?? []) : tree, [staff, tree, people]);
  return <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="flex flex-wrap items-center gap-2 border-b p-3">
      <Button variant={staff ? 'ghost' : 'secondary'} aria-pressed={!staff} onClick={() => setStaff(false)}>
        <Network size={16} />{en ? 'Departments' : 'Phòng ban'}
      </Button>
      <Button variant={staff ? 'secondary' : 'ghost'} aria-pressed={staff} onClick={() => setStaff(true)}>
        <Users size={16} />{en ? 'Reporting lines' : 'Nhân sự'}
      </Button>
      <span className="ml-auto hidden text-xs text-slate-500 lg:block">{staff
        ? en ? 'Active staff by direct manager' : 'Nhân sự đang hoạt động theo quản lý trực tiếp'
        : en ? 'Select a department to see its team' : 'Chọn phòng ban để xem thành viên'}</span>
    </div>
    {staff && !people ? loading ? <p className="p-8" role="status">{en ? 'Loading people…' : 'Đang tải nhân sự…'}</p> :
      <AsyncErrorState message={en ? 'Could not load staff' : 'Không thể tải nhân sự'} retryLabel={en ? 'Retry' : 'Thử lại'} onRetry={retry} /> :
      !roots.length ? <p className="p-8 text-center">{en ? 'No active staff' : 'Chưa có nhân sự đang hoạt động'}</p> :
      <ChartViewport key={String(staff)} {...props} roots={roots} staff={staff} />}
  </section>;
}

function ChartViewport({ roots, staff, company, people, en, onOpen, loading, retry }: Props & { roots: Branch[]; staff: boolean }) {
  const [search, setSearch] = useState('');
  const [folded, setFolded] = useState(new Set<number>());
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const layout = useMemo(() => layoutChart(roots, search, folded, expanded), [roots, search, folded, expanded]);
  const detail = layout.boxes.find(box => box.node.id === selected)?.node;
  const defaultScale = Math.max(width < 600 ? 0.86 : 0.72, Math.min(1, width / layout.width));
  const scale = zoom ?? defaultScale;
  const previous = useRef({ scale, width: 0, search: '', roots });
  const anchor = useRef<{ id: number; x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const element = viewport.current!;
    const resize = new ResizeObserver(() => setWidth(element.clientWidth));
    resize.observe(element);
    return () => resize.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = viewport.current!;
    const old = previous.current;
    const pinned = anchor.current;
    const box = pinned && layout.boxes.find(item => item.node.id === pinned.id);
    if (pinned && box) {
      el.scrollLeft = (box.left + cardWidth / 2) * scale - pinned.x;
      el.scrollTop = box.top * scale - pinned.y;
    } else if (width !== old.width || search !== old.search || roots !== old.roots || zoom === null) {
      const hit = layout.boxes.find(item => item.hit);
      el.scrollLeft = (hit ? hit.left + cardWidth / 2 : layout.center) * scale - width / 2;
      el.scrollTop = hit ? hit.top * scale - el.clientHeight / 2 + cardHeight / 2 : 0;
    } else {
      el.scrollLeft = (el.scrollLeft + width / 2) * scale / old.scale - width / 2;
      el.scrollTop = (el.scrollTop + el.clientHeight / 2) * scale / old.scale - el.clientHeight / 2;
    }
    anchor.current = null;
    previous.current = { scale, width, search, roots };
  }, [layout, roots, scale, search, width, zoom]);

  const members = staff ? detail?.children.flatMap(child => child.person ? [child.person] : [])
    : people?.filter(person => person.department_id === detail?.id);
  const manager = detail?.person && people?.find(person => person.id === detail.person?.manager_id);
  const departmentId = detail?.department?.id ?? detail?.person?.department_id;
  const searching = !!search.trim();
  const fit = () => {
    setZoom(null);
    if (viewport.current) viewport.current.scrollTo({ left: layout.center * defaultScale - width / 2, top: 0 });
  };
  const placeholder = staff ? en ? 'Name, email or position' : 'Tên, email hoặc chức danh' :
    en ? 'Department, code or manager' : 'Tên phòng, mã hoặc trưởng phòng';
  return <>
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
      <div className="relative min-w-0 flex-1 basis-60 sm:max-w-sm">
        <Search size={16} className="absolute left-3 top-3 text-slate-400" />
        <Input value={search} aria-label={placeholder} placeholder={placeholder} className="px-9" onChange={event => setSearch(event.target.value)} />
        {search && <Button variant="ghost" size="icon" className="absolute right-0 top-0" aria-label={en ? 'Clear search' : 'Xóa tìm kiếm'} onClick={() => setSearch('')}><X size={16} /></Button>}
      </div>
      <div className="ml-auto flex items-center gap-1">
        {searching ? <span role="status" className="mr-2 text-xs text-slate-600">{layout.matches} {en ? 'matches' : 'kết quả'}</span> :
          <Button variant="ghost" size="sm" onClick={() => { setExpanded(!expanded); setFolded(new Set()); setZoom(null); }}>
            {expanded ? en ? 'Collapse' : 'Thu gọn' : en ? 'Expand all' : 'Mở tất cả'}
          </Button>}
        <Button variant="outline" size="icon" disabled={scale <= .4} aria-label={en ? 'Zoom out' : 'Thu nhỏ'} onClick={() => setZoom(Math.max(.4, scale - .15))}><Minus size={15} /></Button>
        <span className="w-12 text-center text-xs tabular-nums">{Math.round(scale * 100)}%</span>
        <Button variant="outline" size="icon" disabled={scale >= 1.6} aria-label={en ? 'Zoom in' : 'Phóng to'} onClick={() => setZoom(Math.min(1.6, scale + .15))}><Plus size={15} /></Button>
        <Button variant="outline" size="icon" aria-label={en ? 'Recenter' : 'Căn giữa sơ đồ'} onClick={fit}><Expand size={16} /></Button>
      </div>
    </div>
    <div ref={viewport} role="region" tabIndex={0} aria-label={en ? 'Organization chart' : 'Sơ đồ tổ chức'}
      className="relative h-[clamp(300px,calc(100dvh-404px),900px)] cursor-grab overflow-auto overscroll-contain bg-slate-50 outline-offset-[-3px] active:cursor-grabbing sm:h-[clamp(400px,calc(100dvh-270px),1000px)]"
      style={{ backgroundImage: 'radial-gradient(#cbd5e1 1px, transparent 1px)', backgroundSize: '20px 20px' }}
      onPointerDown={event => {
        if (event.pointerType !== 'mouse' || event.button !== 0 || (event.target as Element).closest('button')) return;
        const el = event.currentTarget;
        el.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop };
      }}
      onPointerMove={event => {
        if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        event.currentTarget.scrollLeft = drag.current.left + drag.current.x - event.clientX;
        event.currentTarget.scrollTop = drag.current.top + drag.current.y - event.clientY;
      }}
      onLostPointerCapture={() => { drag.current = null; }}>
      {!layout.boxes.length ? <p className="p-10 text-center text-sm text-slate-600">{en ? 'No results' : 'Không có kết quả phù hợp'}</p> :
      <div className="relative mx-auto select-none overflow-clip" style={{ width: layout.width * scale, height: layout.height * scale }}>
        <div className="absolute origin-top-left" style={{ width: layout.width, height: layout.height, transform: 'scale(' + scale + ')' }}>
          <svg aria-hidden width={layout.width} height={layout.height} className="pointer-events-none absolute inset-0">
            <path d={layout.lines.join(' ')} stroke="#94a3b8" strokeWidth="1.6" fill="none" />
          </svg>
          <div className="absolute top-4 flex h-[50px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white shadow-sm"
            style={{ width: cardWidth, left: layout.center - cardWidth / 2 }} title={company}>
            <Building2 className="shrink-0 text-cyan-300" size={18} /><span className="truncate">{company}</span>
          </div>
          {layout.boxes.map(({ node, left, top, open, hit }) => {
            const inactive = node.department?.is_active === false;
            const count = node.department?._count?.users;
            return <div key={node.id} className="absolute" style={{ left, top, width: cardWidth, height: cardHeight }}>
              <button type="button" onClick={event => { opener.current = event.currentTarget; setSelected(node.id); }}
                className={'flex h-full w-full cursor-pointer flex-col justify-between rounded-xl border bg-white p-3 text-left shadow-sm hover:border-cyan-500 focus-visible:ring-2 focus-visible:ring-blue-600 ' +
                  (hit ? 'border-cyan-600 ring-2 ring-cyan-200' : 'border-slate-200')}>
                <span className="flex w-full items-center gap-2">
                  <span className={'grid h-9 w-9 shrink-0 place-items-center text-sm font-bold ' + (staff ? 'rounded-full bg-blue-50 text-blue-700' : 'rounded-lg bg-cyan-50 text-cyan-700')}>
                    {staff ? initials(node.title) : <Building2 size={18} />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs text-slate-500">{staff ? node.person?.department?.name || (en ? 'Unassigned' : 'Chưa có phòng ban') : node.department?.code || (en ? 'Department' : 'Phòng ban')}</span>
                    <span className="block truncate text-sm font-semibold text-slate-900" title={node.title}>{node.title}</span>
                  </span>
                </span>
                <span className="block w-full truncate text-xs text-slate-600">{node.subtitle || (staff ? en ? 'No position' : 'Chưa có chức danh' : en ? 'No manager assigned' : 'Chưa có trưởng phòng')}</span>
                <span className="flex w-full items-center gap-1.5 text-xs font-medium text-slate-500"><Users size={14} />
                  {staff ? node.children.length + (en ? ' reports' : ' cấp dưới') : (count ?? '—') + (en ? ' accounts' : ' tài khoản')}
                  {(inactive || node.broken) && <span className="ml-auto text-amber-700">{inactive ? en ? 'Inactive' : 'Tạm dừng' : en ? 'Check' : 'Kiểm tra'}</span>}
                </span>
              </button>
              {!!node.children.length && !searching && <button type="button"
                aria-expanded={open} aria-label={(open ? en ? 'Collapse ' : 'Thu gọn ' : en ? 'Expand ' : 'Mở nhánh ') + node.title}
                className="absolute -bottom-4 left-1/2 flex h-8 min-w-11 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white px-2 text-xs text-slate-600 shadow-sm hover:border-cyan-500 focus-visible:ring-2 focus-visible:ring-blue-600"
                onClick={() => {
                  const el = viewport.current!;
                  anchor.current = { id: node.id, x: (left + cardWidth / 2) * scale - el.scrollLeft, y: top * scale - el.scrollTop };
                  const next = new Set(folded);
                  if (next.has(node.id)) next.delete(node.id); else next.add(node.id);
                  setFolded(next);
                }}>{node.children.length}{open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>}
            </div>;
          })}
        </div>
      </div>}
    </div>
    <div className="border-t px-4 py-2 text-xs text-slate-500 sm:hidden">{en ? 'Swipe to explore · Tap a card for details' : 'Vuốt để di chuyển · Chạm thẻ để xem chi tiết'}</div>
    {detail && <Dialog open onOpenChange={open => { if (!open) setSelected(null); }}>
      <DialogContent className="min-w-0 gap-4 [overflow-wrap:anywhere]" onCloseAutoFocus={event => { event.preventDefault(); opener.current?.focus(); }}>
        <DialogHeader className="min-w-0 pr-12 text-left">
          <DialogTitle>{detail.title}</DialogTitle>
          <DialogDescription>{staff ? detail.subtitle || (en ? 'No position' : 'Chưa có chức danh') :
            (en ? 'Department head · ' : 'Trưởng phòng · ') + (detail.subtitle || (en ? 'Unassigned' : 'Chưa chỉ định'))}</DialogDescription>
        </DialogHeader>
        {staff && <div className="space-y-1 text-sm"><p>{detail.person?.email}</p>
          <p>{en ? 'Direct manager' : 'Quản lý trực tiếp'} · {detail.broken ? en ? 'Circular reporting line' : 'Quan hệ quản lý bị lặp' :
            manager?.full_name || manager?.email || (detail.person?.manager_id ? en ? 'Unavailable' : 'Không có trong danh sách' : en ? 'Unassigned' : 'Chưa chỉ định')}</p></div>}
        {!people ? loading ? <p role="status">{en ? 'Loading…' : 'Đang tải…'}</p> : <AsyncErrorState message={en ? 'Could not load staff' : 'Không thể tải nhân sự'} retryLabel={en ? 'Retry' : 'Thử lại'} onRetry={retry} /> :
          <div className="min-w-0">
            <h3 className="mb-2 text-sm font-semibold">{staff ? en ? 'Direct reports' : 'Cấp dưới trực tiếp' : en ? 'Active members' : 'Thành viên đang hoạt động'} ({members?.length})</h3>
            <ul className="max-h-[40dvh] divide-y overflow-auto">
              {members?.map(person => <li key={person.id} className="py-2 text-sm">
                <p className="font-medium">{person.full_name || person.email}</p>
                <p className="text-xs text-slate-500">{[person.position?.name, person.full_name && person.email].filter(Boolean).join(' · ')}</p>
              </li>)}
            </ul>
          </div>}
        {departmentId && <Button onClick={() => { setSelected(null); onOpen(departmentId); }}>{en ? 'Open department' : 'Mở phòng ban'}</Button>}
      </DialogContent>
    </Dialog>}
  </>;
}
