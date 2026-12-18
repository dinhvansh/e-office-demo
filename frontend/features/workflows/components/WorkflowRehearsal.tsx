import { useState } from 'react';
import { ArrowDown, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { WORKFLOW_STEP_UX } from '@/lib/workflow-runtime-ux';
import type { Step, StepReview, WorkflowBlock } from '../model/configuration';
import { blockThreshold, progress } from '../model/rehearsal';

import { simulateNodes, type SourceContext } from '../model/previewVariables';
import { PreviewNodeCard } from './PreviewNodeLibrary';
import type { PreviewNode } from '../hooks/usePreviewNodes';

type Props = {
  source?: SourceContext;
  previewNodes: PreviewNode[];

  blocks: WorkflowBlock[];
  review: StepReview[];
  problem: string | null;
  actor: (step: Step) => { name: string; detail: string };
  edit: (block: WorkflowBlock, step?: Step) => void;
  retry: () => void;
  refreshing: boolean;
};

export function WorkflowRehearsal({ source, previewNodes, blocks, review, problem, actor, edit, retry, refreshing }: Props) {
  const [votes, setVotes] = useState<Record<number, number>>({});
  const { current, counts, completed } = progress(blocks, review, votes);
  const simulations = simulateNodes(blocks, previewNodes, source, completed);
  const checks = new Map(review.map(item => [item.id, item]));
  return <section className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold">Chạy thử quy trình</h2>
        <p className="mt-1 text-sm text-slate-600">Mô phỏng từng lượt theo quy trình gốc. Không gửi yêu cầu, ký tài liệu hay tạo công việc.</p>
      </div>
      <Button variant="outline" onClick={() => setVotes({})} disabled={!Object.keys(votes).length}>
        <RotateCcw className="mr-2 h-4 w-4" />Chạy lại
      </Button>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white p-4">
      {problem ? <p role="alert" className="text-sm text-red-700">{problem}</p> :
        <p role="status" className="text-sm font-medium text-blue-800">{current === blocks.length
          ? 'Đã hoàn thành lần chạy thử' : 'Đang xử lý khối ' + (current + 1) + ' / ' + blocks.length}</p>}
      <Button variant="outline" size="sm" disabled={refreshing} onClick={retry}>{refreshing ? 'Đang kiểm tra…' : 'Kiểm tra lại'}</Button>
    </div>
    {blocks.map((block, index) => (
      <div key={block.id}>
        {index > 0 && <ArrowDown aria-hidden className="mx-auto mb-3 h-4 w-4 text-slate-400" />}
        <div className={'rounded-xl border bg-white p-4 ' + (index === current && !problem ? 'border-blue-400' : '')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="min-w-0 font-semibold [overflow-wrap:anywhere]">{index + 1}. {block.name}</h3>
            <span className="text-xs text-slate-600">{block.steps.length > 1 ? 'Song song · ' : ''}
              Cần {blockThreshold(block)}/{block.steps.length} bước · Đã xong {counts[index]}</span>
            <Button variant="ghost" size="sm" onClick={() => edit(block)}>Sửa khối</Button>
          </div>
          <div className="mt-3 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr))]">
            {block.steps.map(step => {
              const id = step.id!;
              const check = checks.get(id);
              const done = completed(id);
              const state = done ? 'Đã hoàn thành' : index < current ? 'Bỏ qua' : index > current ? 'Đang chờ' : null;
              return <div key={id} className="min-w-0 space-y-2 rounded-lg border bg-slate-50 p-3 text-sm [overflow-wrap:anywhere]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-600">{WORKFLOW_STEP_UX[step.step_type].label}</span>
                  <Button size="sm" variant="ghost" aria-label={'Sửa bước ' + step.step_name} onClick={() => edit(block, step)}>Sửa</Button>
                </div>
                <p className="font-semibold">{step.step_name}</p>
                {step.description && <p>{step.description}</p>}
                {step.assignments.map((assignment, i) => {
                  const person = actor({ ...step, assignments: [assignment], approver_name: i ? undefined : step.approver_name, approver_email: i ? undefined : step.approver_email });
                  return <div key={i} className="text-slate-700"><p>{person.name}</p>
                    {assignment.assignment_type === 'USER' && <p className="text-xs text-slate-500">{person.detail}</p>}
                  </div>;
                })}
                {check?.manager && <p className="text-xs text-amber-800">Giả định quản lý là một người riêng. Hệ thống sẽ xác định lại theo người gửi khi trình.</p>}
                {check?.external && <p className="text-xs text-amber-800">Người gửi cần nhập thông tin người ký ngoài khi trình ký.</p>}
                {check?.error ? <p className="text-red-700">{check.error}</p> : check && <>
                  <p className="text-xs text-slate-600">{votes[id] ?? 0}/{check.required} lượt cần thiết · {check.eligible} người{step.due_in_days ? ' · ' + step.due_in_days + ' ngày' : ''}</p>
                  {state ? <p className="font-medium">{state}</p> : <Button size="sm" variant="outline"
                    aria-label={'Mô phỏng một lượt tại ' + step.step_name} disabled={!!problem || refreshing}
                    onClick={() => setVotes(prev => ({ ...prev, [id]: Math.min(check.required, (prev[id] ?? 0) + 1) }))}>
                    {step.step_type === 'APPROVAL' ? 'Mô phỏng duyệt' : 'Mô phỏng ký'}
                  </Button>}
                </>}
              </div>;
            })}
          </div>
        </div>
        {previewNodes.filter(node => node.blockId === block.id).map(node =>
          <PreviewNodeCard key={node.id} node={node} simulation={simulations.get(node.id)} ready={!problem && !refreshing && index < current} />)}
      </div>
    ))}
  </section>;
}
