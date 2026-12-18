import { Fragment, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, GitBranch, Layers, Plus, Trash2 } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { branchAt, describe, replaceBranch, type Field, type Path, type PlanAction, type TestResult, type WorkflowBlock } from './plan-model';

type Props = {
  actions: PlanAction[];
  fields: Field[];
  blocks: WorkflowBlock[];
  result: TestResult | null;
  disabled: boolean;
  onChange: (actions: PlanAction[]) => void;
  properties: (action: PlanAction, update: (next: PlanAction) => void) => ReactNode;
};

export function PlanCanvas({ actions, fields, blocks, result, disabled, onChange, properties }: Props) {
  const [selection, select] = useState<Path>([0]);
  const inspector = useRef<HTMLElement>(null);
  const parent = selection.slice(0, -1);
  const index = Number(selection.at(-1));
  const list = branchAt(actions, parent);
  const current = list[index];
  const commit = (path: Path, next: PlanAction[], focus: number) => {
    if (disabled) return;
    onChange(replaceBranch(actions, path, next));
    select([...path, focus]);
  };
  const focusNode = (path: Path) => {
    select(path);
    if (window.innerWidth < 1280) requestAnimationFrame(() => inspector.current?.scrollIntoView({ block: 'nearest' }));
  };
  const add = (path: Path, action: PlanAction) => {
    const items = branchAt(actions, path);
    commit(path, [...items, action], items.length);
    focusNode([...path, items.length]);
  };
  const move = (delta: number) => {
    const next = [...list];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    commit(parent, next, index + delta);
  };
  const addCondition = (path: Path) => add(path, {
    kind: 'CONDITION', id: 'condition_' + crypto.randomUUID(), condition: { kind: 'GROUP', connector: 'AND', items: [] },
    if_yes: [], if_no: [],
  });
  const blockAction = (id: number): PlanAction => ({ kind: 'BLOCK', source_block_id: id, assignment_mode: 'LOCKED' });
  const controls = (path: Path) => <div className="flex shrink-0 flex-col gap-2">
    <Button variant="outline" size="sm" disabled={disabled || !blocks.length} onClick={() => add(path, blockAction(blocks[0].id))}>
      <Plus className="mr-1 h-4 w-4" />Khối xử lý
    </Button>
    {path.length < 10 && <Button variant="outline" size="sm" disabled={disabled || !fields.length} onClick={() => addCondition(path)}>
      <GitBranch className="mr-1 h-4 w-4 text-violet-600" />Điều kiện
    </Button>}
  </div>;

  function route(items: PlanAction[], path: Path): ReactNode {
    return <div className="flex min-w-0 flex-col items-center gap-2 sm:w-max sm:flex-row">
      {items.map((item, i) => {
        const here = [...path, i];
        const selected = here.join('.') === selection.join('.');
        const block = item.kind === 'BLOCK' ? blocks.find(b => b.id === item.source_block_id) : null;
        const outcome = item.kind === 'CONDITION' ? result?.result_summary.find(r => r.condition_id === item.id)?.result : undefined;
        const node = item.kind === 'CONDITION' ? describe(item.condition, fields) : block?.name || 'Không tìm thấy khối';
        return <Fragment key={here.join('.')}>
          <button type="button" aria-pressed={selected} onClick={() => focusNode(here)}
            className={'w-44 shrink-0 rounded-xl border-2 bg-white/90 p-3 text-left shadow-sm focus-visible:ring-2 ' +
              (selected ? 'border-blue-500 ring-2 ring-blue-100' : item.kind === 'CONDITION' ? 'border-violet-200' : 'border-slate-200')}>
            {item.kind === 'CONDITION'
              ? <span className="flex items-center gap-2 text-xs font-semibold text-violet-700"><GitBranch size={16} />Điều kiện</span>
              : <span className="flex items-center gap-2 text-xs font-semibold text-blue-700"><Layers size={16} />Khối xử lý</span>}
            <span className="mt-2 block text-sm font-semibold [overflow-wrap:anywhere]">{node}</span>
            {block && <span className="mt-1 block text-xs text-slate-600 [overflow-wrap:anywhere]">{block.steps.map(step => step.step_name || step.name).join(' · ')}</span>}
          </button>
          {item.kind === 'CONDITION' && <div className="grid gap-2 border-l-2 border-slate-300 pl-2 sm:border-r-2 sm:pr-2">
            {(['if_yes', 'if_no'] as const).map(side => {
              const yes = side === 'if_yes';
              const hit = outcome === yes;
              return <section key={side} aria-label={yes ? 'Nếu đúng' : 'Nếu sai'}
                className={'rounded-lg border p-3 ' + (hit ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white/70')}>
                <div className="mb-2 text-xs font-semibold text-slate-700">{yes ? 'Nếu đúng' : 'Nếu sai'}{hit && ' · Đã chọn khi thử'}</div>
                {route(item[side], [...here, side])}
              </section>;
            })}
          </div>}
          <ArrowRight className="shrink-0 rotate-90 text-slate-400 sm:rotate-0" size={18} />
        </Fragment>;
      })}
      {!items.length ? controls(path) : <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" className="shrink-0 rounded-full" disabled={disabled}
            aria-label={path.length ? 'Thêm bước vào nhánh' : 'Thêm bước vào luồng chính'}><Plus /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="max-h-72 overflow-auto">
          {path.length < 10 && <DropdownMenuItem disabled={!fields.length} onSelect={() => addCondition(path)}>
            <GitBranch className="mr-2 h-4 w-4" />Thêm điều kiện
          </DropdownMenuItem>}
          {blocks.map(block => <DropdownMenuItem key={block.id} onSelect={() => add(path, blockAction(block.id))}>
            <Layers className="mr-2 h-4 w-4" />{block.name}
          </DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>}
    </div>;
  }

  return <div className="grid min-w-0 gap-3 xl:grid-cols-[190px_minmax(0,1fr)_375px]">
    <aside className="min-w-0 space-y-3 rounded-xl border bg-white p-3">
      <h3 className="font-semibold">Khối có sẵn</h3>
      <p className="text-xs text-slate-600">Chọn để thêm vào cuối luồng chính.</p>
      <div className="flex flex-wrap gap-2 xl:flex-col">{blocks.map(block =>
        <Button key={block.id} disabled={disabled} variant="outline" className="h-auto justify-start whitespace-normal text-left [overflow-wrap:anywhere]"
          onClick={() => add([], blockAction(block.id))}>{block.name}</Button>)}</div>
    </aside>
    <section className="min-w-0 rounded-xl border bg-slate-50 p-3">
      <h3 className="font-semibold">Đường đi của phiếu</h3>
      <p className="mt-1 text-xs text-slate-600">Chọn bước để sửa. Bấm + trong nhánh Nếu sai để xét thêm điều kiện.</p>
      <div className="mt-3 sm:max-h-[60vh] overflow-auto p-2" tabIndex={0} aria-label="Sơ đồ điều kiện">
        {route(actions, [])}
      </div>
    </section>
    <aside ref={inspector} className="min-w-0 scroll-mt-40 space-y-3 rounded-xl border bg-white p-3">
      {current ? <>
        <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{current.kind === 'BLOCK' ? 'Khối xử lý' : 'Điều kiện chuyển bước'}</h3>
          <div className="flex">
            <Button size="icon" variant="ghost" aria-label="Đưa lên" disabled={disabled || !index} onClick={() => move(-1)}><ArrowUp /></Button>
            <Button size="icon" variant="ghost" aria-label="Đưa xuống" disabled={disabled || index === list.length - 1} onClick={() => move(1)}><ArrowDown /></Button>
            <Button size="icon" variant="ghost" aria-label="Xóa bước khỏi nhánh" disabled={disabled} onClick={() => commit(parent, list.filter((_, i) => i !== index), Math.max(0, index - 1))}><Trash2 className="text-red-600" /></Button>
          </div>
        </div>
        <fieldset disabled={disabled} className="min-w-0 space-y-3">{properties(current, next =>
          commit(parent, list.map((item, i) => i === index ? next : item), index))}</fieldset>
      </> : <p className="text-sm text-slate-600">Thêm một khối hoặc điều kiện để bắt đầu.</p>}
    </aside>
  </div>;
}
