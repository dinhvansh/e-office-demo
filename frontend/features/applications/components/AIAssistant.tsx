import { useState } from 'react';
import type { Scenario, Suggestion } from '../api/assistant';
import { Bot, Sparkles } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { analyse, previewChanges } from '../model/assistant';
import { issues } from '../model/layout';
import { environments, fieldTypes, type Entity, type App, type Manifest } from '../model/types';
import { Check, Picker } from './Controls';
import { useAssistant } from '../hooks/useAssistant';
import { builtins, presetOptions, fieldSkill, sensitiveInput, skillSpecs, type Skill } from '../../ai-skills';
import { DesignPanel } from './DesignPanel';
import { DraftRepair } from './DraftRepair';
import { SkillAdvice } from '../../ai-skills/SkillAdvice';

type Props = { manifest: Manifest; entity: Entity; update: (next: Manifest) => void;
  app: App; version: number; blocked: boolean; dirty: boolean };

export function AIAssistant(props: Props) {
  const { tenant } = useAuth();
  const { app, version, entity } = props;
  const assistant = useAssistant(app);
  const { tasks, query, check, suggest, providers } = assistant;
  const [quick, toggle] = useState(false);
  const [task, select] = useState(builtins[0].id);
  const skill = tasks.find(item => item.id === task);
  const items = Object.fromEntries(tasks.map(item => [item.id, item.name]));
  if (query.isError || !skill) return <div role="alert" className="space-y-2">
    <p>Tác vụ không còn khả dụng. Tải lại để cập nhật quyền và cấu hình.</p>
    <Button onClick={() => { select(builtins[0].id); void query.refetch(); }}>Tải lại tác vụ</Button>
  </div>;
  const designers = (Array.isArray(providers.data) ? providers.data : []).filter(p => p.design && p.purposes.some(fieldSkill));
  const canDesign = designers.length > 0 && !entity.master;
  return <section className="min-w-0 space-y-4 rounded-2xl border bg-white p-4">
    <header className="flex flex-wrap items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-700"><Bot size={20} /></span>
      <div className="min-w-0 flex-1 basis-44 break-words"><h3 className="font-semibold">Trợ lý AI{!providers.data?.length || ((!canDesign || quick) && !fieldSkill(skill.kind)) ? ' · Mô phỏng' : ''}</h3>
        <p className="text-sm text-slate-600">{tenant?.name} · {environments[app.environment]} · {entity.label ?? entity.key} · Bản nháp {version}</p>
      </div>
      {canDesign && <Button variant="outline" size="sm" disabled={assistant.design.isPending || suggest.isPending || check.isPending}
        onClick={() => toggle(!quick)}>{quick ? 'Thiết kế từ mô tả' : 'Dùng mẫu có sẵn'}</Button>}
    </header>
    {canDesign && !quick ? <DesignPanel {...props} assistant={assistant} providers={designers} /> : <>
    <div className="grid min-w-0 items-center gap-3 text-sm lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <div className="min-w-0 space-y-1"><p className="font-medium">Mẫu tác vụ</p>
        <Picker label="Mẫu tác vụ" value={skill.id} items={items} change={select} disabled={check.isPending || suggest.isPending} /></div>
      <div className="min-w-0 break-words"><p>{skill.instructions}</p>
        <p className="mt-1 text-xs text-slate-600">{skillSpecs[skill.kind].context} → {skillSpecs[skill.kind].output}</p></div>
    </div>
    <SkillRun {...props} assistant={assistant} blocked={props.blocked || check.isPending || suggest.isPending} key={app.id + entity.key + skill.id + ':' + skill.version} skill={skill} />
    </>}
  </section>;
}

function SkillRun({ manifest, entity, update, blocked, skill, app, version, assistant, dirty }: Props & {
  skill: Skill; assistant: ReturnType<typeof useAssistant> }) {
  const { check, providers, suggest } = assistant;
  const [source, choose] = useState('local');
  const [scenario, pick] = useState<Scenario>('PURCHASE');
  const choices = (Array.isArray(providers.data) ? providers.data : []).filter(p => p.purposes.includes(skill.kind));
  const provider = choices.find(p => p.id === source);
  const template = skill.kind;
  const [brief, setBrief] = useState('');
  const [condition, setCondition] = useState('');
  const [proposal, setProposal] = useState<{ live?: Suggestion; base: Manifest; keys: string[]; operationId: string } | null>(null);
  const [applied, setApplied] = useState(false);
  const [error, setError] = useState('');
  const { approval, clarify, options: candidates, error: problem } = analyse(provider ? 'Đề nghị ' + scenario : brief, entity);
  const matched = candidates.filter(item => !proposal?.live || proposal.live.fields.includes(item.field.key));
  const options = [...matched, ...presetOptions(skill, { ...entity, fields: [...entity.fields, ...matched.map(m => m.field)] })];
  const selected = options.filter(item => proposal?.keys.includes(item.field.key)).map(item => item.field);
  const preview = proposal && previewChanges(manifest, entity, selected);
  const diagnostics = issues(manifest);
  const stale = proposal && proposal.base !== manifest;
  function reset() { setProposal(null); setError(''); setApplied(false); }
  function generate() {
    reset();
    if (blocked) return;
    if (source !== 'local') {
      if (!provider) return setError('Cấu hình đã thay đổi. Tải lại trang.');
      if (problem) return setError(problem);
      suggest.mutate({ operationId: crypto.randomUUID(), profile: provider.id, purpose: template, version: provider.version, scenario }, {
        onSuccess: live => setProposal({ base: manifest, operationId: crypto.randomUUID(), live,
          keys: [...live.fields, ...skill.presets] }),
        onError: () => setError('Không nhận được đề xuất. Kiểm tra kết nối, quyền và hạn mức.'),
      });
      return;
    }
    if (sensitiveInput(condition)) return setError('Chỉ dùng điều kiện giả lập.');
    if (problem) return setError(problem);
    if (clarify && !condition.trim()) return setError('Hãy bổ sung điều kiện phê duyệt trước khi tiếp tục.');
    setProposal({ base: manifest, operationId: crypto.randomUUID(), keys: options.map(item => item.field.key) });
  }
  function apply() {
    if (blocked || dirty || stale || !preview?.next || preview.error) return;
    const next = preview.next;
    if (!proposal) return;
    setError('');
    check.mutate({ generationId: proposal.live?.operationId, operationId: proposal.operationId, taskId: skill.id, version: skill.version, lock_version: version,
      activeId: app.active_release_id, entity: entity.key, fields: selected.map(f => f.key) }, {
      onSuccess: () => { update(next); setProposal(null); setApplied(true); },
      onError: e => setError((e as { status?: number }).status === 403
        ? 'Tác vụ đã tắt, thiếu quyền hoặc hết hạn mức. Hãy kiểm tra với quản trị viên.'
        : 'Không thể kiểm tra đề xuất. Lưu hoặc tải lại bản nháp rồi thử lại.'),
    });
  }

  if (!fieldSkill(template) && template !== 'COMPILER_ERROR_EXPLAIN') return <SkillAdvice skill={skill} entity={entity} blocked={blocked} />;
  return <div className="grid gap-3 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <Card className="min-w-0 space-y-3 p-4">
        {template !== 'COMPILER_ERROR_EXPLAIN' && <>
          {(choices.length > 0 || source !== 'local') && <Picker label="Nguồn đề xuất" value={source} disabled={blocked}
            items={{ local: 'Mô phỏng tại chỗ', ...Object.fromEntries(choices.map(p => [p.id, p.id])) }}
            change={v => { reset(); choose(v); }} />}
          {source !== 'local' ? <>
            <p className="text-sm font-medium">Nghiệp vụ gửi đến nhà cung cấp</p>
            <Picker label="Nghiệp vụ" value={scenario} disabled={blocked}
              items={{ PURCHASE: 'Mua hàng', PAYMENT: 'Thanh toán', TRAVEL: 'Công tác' }}
              change={v => { reset(); pick(v as Scenario); }} />
          </> : <>
          <label className="block text-sm font-medium" htmlFor="ai-brief">Mô tả nhu cầu</label>
          <Textarea disabled={check.isPending} id="ai-brief" maxLength={1000} value={brief} onChange={event => {
            reset(); setCondition(''); setBrief(event.target.value);
          }} placeholder={skill.example}
            className="min-h-28 border-slate-400 bg-white" />
          <Button type="button" variant="outline" size="sm" disabled={check.isPending} onClick={() => { reset(); setBrief(skill.example); setCondition(''); }}>Dùng ví dụ</Button>
          {clarify && <><label className="block text-sm font-medium" htmlFor="ai-condition">Khi nào cần phê duyệt?</label>
            <Input disabled={check.isPending} id="ai-condition" maxLength={200} value={condition} onChange={event => { reset(); setCondition(event.target.value); }}
              placeholder="Ví dụ: Trên 500 triệu đồng" className="border-slate-400 bg-white" /></>}
          {approval && <p className="text-sm text-amber-800">Bạn cần thiết lập điều kiện riêng trong quy trình. Mẫu thử chỉ thêm trường.</p>}
          </>}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <Button type="button" disabled={blocked} onClick={generate}><Sparkles />{source === 'local' ? 'Tạo đề xuất thử' : suggest.isPending ? 'Đang tạo…' : 'Tạo đề xuất bằng AI'}</Button>
        </>}
        <p className="text-xs leading-5 text-slate-600">{source !== 'local' ?
          'Chỉ gửi loại nghiệp vụ và danh sách mã trường mẫu. Lượt gọi được tính vào ngân sách.' :
          'Dùng mẫu có sẵn trên trình duyệt. Chỉ nhập ví dụ giả lập. Nội dung mô tả không được gửi ra ngoài.'}</p>
      </Card>
      <Card className="min-w-0 space-y-3 break-words p-4 text-sm">
        {template === 'COMPILER_ERROR_EXPLAIN' ? <div role="status" className="space-y-2">
          <h4 className="font-semibold">Kiểm tra cấu hình tại chỗ</h4>
          {diagnostics.length ? <><p>Mở Biểu mẫu để sửa các mục sau rồi kiểm tra lại.</p>
            <ul className="list-inside list-disc">{diagnostics.map((item, i) => <li key={i}>{item}</li>)}</ul></>
            : <p>Chưa thấy lỗi tại chỗ. Máy chủ sẽ kiểm tra đầy đủ khi lưu bản nháp.</p>}
          <DraftRepair manifest={manifest} blocked={blocked} update={update} />
        </div> : applied ? <p role="status" className="text-emerald-800">Đã thêm vào bản nháp. Chọn Lưu bản nháp để lưu thay đổi.</p>
          : stale ? <p role="alert">Bản nháp đã đổi. Hãy tạo lại đề xuất.</p>
          : !proposal || !preview ? <div className="grid min-h-40 place-content-center gap-2 text-center text-slate-600">
            <h4 className="font-medium text-slate-900">Xem trước thay đổi</h4><p>Chọn từng trường trước khi thêm vào biểu mẫu.</p></div>
          : <><h4 className="font-semibold">Đề xuất cho {preview.section ?? entity.label}</h4>
            {proposal.live && <p>{proposal.live.profile} · {(proposal.live.costMicros / 1e6).toFixed(6)} USD theo đơn giá cấu hình</p>}
            <p>{entity.fields.length} → {entity.fields.length + selected.length} trường · Tất cả trường mới đều tùy chọn</p>
            {options.map(({ field, reason }) => <div key={field.key} className="rounded-xl border bg-slate-50 px-3 py-2">
              <Check disabled={check.isPending} label={field.label} value={proposal.keys.includes(field.key)} change={checked => setProposal({
                ...proposal, operationId: crypto.randomUUID(), keys: checked ? [...proposal.keys, field.key] : proposal.keys.filter(key => key !== field.key),
              })} />
              <p className="ml-6 text-xs leading-5 text-slate-600">{fieldTypes[field.type]} {field.currency} · {field.key}</p>
              <p className="ml-6 text-xs leading-5 text-slate-600">{reason}</p>
            </div>)}
            {preview.error && <p role="alert" className="text-amber-800">{preview.error}</p>}
            {dirty && <p role="alert">Lưu bản nháp hiện tại trước khi áp dụng đề xuất mới.</p>}
            <Button type="button" disabled={blocked || dirty || !!preview.error} onClick={apply}>Áp dụng vào bản nháp</Button>
            <p className="text-xs text-slate-600">Máy chủ kiểm tra các mã trường đã chọn trước khi áp dụng. Lưu riêng để ghi bản nháp.</p>
          </>}
      </Card>
    </div>;
}
