import { ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { type Branch, type layoutTeam, personHeight, personWidth } from '../model/chart';

type Props = {
  department: Branch;
  team: ReturnType<typeof layoutTeam>;
  en: boolean;
  knownPeople: Set<number>;
  ready: boolean;
  loading: boolean;
  retry: () => void;
  onOpen: () => void;
  select: (node: Branch, button: HTMLButtonElement) => void;
  toggle: (node: Branch, button: HTMLButtonElement) => void;
};

export function DepartmentTeam({ department, team, knownPeople, en, ready, loading, retry, onOpen, select, toggle }: Props) {
  const visible = new Set(team.boxes.map(box => box.node.id));
  return <>
    <div className="mx-auto h-5 w-px bg-cyan-600" />
    <div data-team id={'team-' + department.id} role="group" aria-label={(en ? 'Team of ' : 'Nhân sự phòng ') + department.title}
      className="relative left-1/2 -translate-x-1/2 rounded-xl bg-cyan-50/90 ring-1 ring-cyan-200"
      style={{ width: team.width, height: team.height }}>
      <div className="mx-auto flex h-11 max-w-64 cursor-default items-center justify-center gap-4 text-xs font-semibold text-cyan-800">
        {en ? 'Members' : 'Thành viên'} {ready && '(' + team.count + ')'}
        <button type="button" className="h-10 text-blue-700 hover:underline" onClick={onOpen}>{en ? 'Open department' : 'Mở phòng ban'}</button>
      </div>
      {!ready ? <div className="text-center text-xs" role="status">
        {loading ? en ? 'Loading…' : 'Đang tải…' : <Button variant="ghost" onClick={retry}>{en ? 'Retry loading staff' : 'Thử tải lại nhân sự'}</Button>}
      </div> : !team.count ? <p className="p-3 text-center text-xs text-slate-500">{en ? 'No active members' : 'Chưa có thành viên hoạt động'}</p> : <>
        <svg aria-hidden width={team.width} height={team.height} className="pointer-events-none absolute inset-0">
          <path d={team.lines.join(' ')} stroke="#0891b2" strokeWidth="1.7" fill="none" />
        </svg>
        {team.boxes.map(({ node, left, top, open }) => {
          const head = node.id === department.department?.manager_id;
          const managerId = node.person?.manager_id;
          const caption = node.broken ? en ? 'Circular reporting line' : 'Quan hệ quản lý bị lặp'
            : managerId && !knownPeople.has(managerId) ? en ? 'Manager unavailable' : 'Thiếu dữ liệu quản lý'
            : managerId && !visible.has(managerId) ? en ? 'Reports outside team' : 'Báo cáo ngoài phòng'
            : head ? en ? 'Department head' : 'Trưởng phòng'
            : !node.person?.manager_id ? en ? 'No direct manager' : 'Chưa gán quản lý' : '';
          return <div key={node.id} className="absolute" style={{ left, top, width: personWidth, height: personHeight }}>
            <button type="button" onClick={event => select(node, event.currentTarget)}
              className={'flex h-full w-full items-center gap-2 rounded-xl border bg-white px-2.5 text-left shadow-sm hover:border-cyan-500 focus-visible:ring-2 focus-visible:ring-blue-600 ' +
                (head ? 'border-cyan-500' : 'border-slate-200')}>
              <span className={'grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-semibold ' +
                (head ? 'bg-cyan-700 text-white' : 'bg-blue-50 text-blue-700')}>
                {node.title.trim().split(/\s+/).slice(-2).map(word => word[0]).join('').toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold" title={node.title}>{node.title}</span>
                <span className="block truncate text-xs text-slate-600" title={node.subtitle}>{node.subtitle || (en ? 'No position' : 'Chưa có chức danh')}</span>
                {caption && caption !== node.subtitle && <span className="block truncate text-xs text-cyan-700" title={caption}>{caption}</span>}
              </span>
            </button>
            {!!node.children.length && <button type="button" aria-expanded={open}
              aria-label={(open ? en ? 'Hide reports of ' : 'Ẩn cấp dưới của ' : en ? 'Show reports of ' : 'Hiện cấp dưới của ') + node.title}
              className="absolute -bottom-4 left-1/2 flex h-8 min-w-11 -translate-x-1/2 items-center justify-center gap-1 rounded-full border border-cyan-200 bg-white px-2 text-xs text-cyan-800 hover:border-cyan-500"
              onClick={event => toggle(node, event.currentTarget)}>
              {node.children.length}{open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>}
          </div>;
        })}
      </>}
    </div>
  </>;
}
