import { useState } from 'react';
import { Plus, Copy, Play, Pencil, FileText, Workflow, Table2, Calculator, ScanText, FileCheck, WandSparkles } from 'lucide-react';
import { SkillTrial } from './SkillTrial';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { builtins, fieldSkill, presetFields, skillKinds, skillSpecs, type Kind, type Preset, type Skill } from './skills';
import { Check, Picker } from '@/components/ui/field-controls';

type Props = { custom: Skill[]; pending: boolean; save: (skill: Skill) => Promise<void> };

export function SkillLibrary({ custom, save, pending }: Props) {
  const [query, search] = useState('');
  const [trial, run] = useState<Skill | null>(null);
  const [opener, remember] = useState<HTMLElement | null>(null);
  const visible = [...custom, ...builtins].filter(s => s.name.toLowerCase().includes(query.trim().toLowerCase()));
  const [draft, edit] = useState<Skill | null>(null);
  const [error, fail] = useState('');
  function change(next: Skill | null) { if (next && !draft) remember(document.activeElement as HTMLElement); edit(next); fail(''); }
  async function commit(next: Skill, close: boolean) {
    try {
      await save(next);
      if (close) { change(null); search(''); }
      else fail('');
    } catch (e) { fail(e instanceof Error ? e.message : 'Không lưu được Skill.'); }
  }
  const copy = (source: Skill, blank = false) => change({ ...source, id: crypto.randomUUID(),
    version: 0, name: blank ? '' : (source.name.slice(0, 52) + ' (bản sao)'), enabled: true });
  const symbols = { APP_BRIEF_TO_DRAFT: WandSparkles, APP_SCHEMA_SUGGEST: Table2, WORKFLOW_PLAN_SUGGEST: Workflow,
    TEMPLATE_MAPPING_SUGGEST: FileText, FORMULA_SUGGEST: Calculator, DOCUMENT_SUMMARY: ScanText, COMPILER_ERROR_EXPLAIN: FileCheck };
  return <>
    <div className="space-y-3 rounded-2xl border bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-48"><h2 className="font-semibold">Thư viện Skill</h2>
          <p className="text-sm text-slate-600">{custom.length} tùy chỉnh · {builtins.length} có sẵn</p></div>
        <Button type="button" disabled={pending} onClick={() => copy(builtins[0], true)}><Plus />Tạo Skill</Button>
      </div>
      <p className="text-sm text-slate-600">Các mẫu đang bật được chia sẻ với người thiết kế trong môi trường đã chọn. Chỉ dùng dữ liệu giả lập.</p>
      <Input aria-label="Tìm Skill" placeholder="Tìm theo tên Skill" value={query} onChange={e => search(e.target.value)} />
      {!draft && error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!visible.length && <p role="status">Không tìm thấy Skill phù hợp.</p>}
        {visible.map(s => {
          const Icon = symbols[s.kind];
          const standard = s.id === s.kind;
          return <div key={s.id} className="flex min-w-0 flex-wrap items-center gap-2 border-t pt-3">
            <span className={standard ? 'rounded-xl bg-blue-50 p-2.5 text-blue-700' : 'rounded-xl bg-violet-50 p-2.5 text-violet-700'}><Icon size={19} /></span>
            <div className="min-w-0 flex-1 basis-64 break-words text-sm"><p className="font-medium">{s.name}</p>
              <p className="my-1 text-slate-600">{s.instructions}</p><p className="text-xs text-slate-600">{standard ? 'Có sẵn' : s.enabled ? 'Đang bật' : 'Đã tắt'} · v{s.version}</p></div>
            <div className="flex flex-wrap gap-1">
              {!standard && <><Button type="button" disabled={pending} variant="outline" size="sm" aria-label={'Sửa ' + s.name} onClick={() => change(s)}><Pencil /></Button>
                <Button type="button" variant="outline" size="sm" aria-label={(s.enabled ? 'Tắt ' : 'Bật ') + s.name}
                  disabled={pending} onClick={() => commit({ ...s, enabled: !s.enabled }, false)}>{s.enabled ? 'Tắt' : 'Bật'}</Button></>}
              {s.enabled && <Button type="button" size="sm" variant="ghost" aria-label={'Thử ' + s.name}
                onClick={e => { remember(e.currentTarget); run(s); }}><Play />Chạy thử</Button>}
              <Button type="button" disabled={pending} variant="ghost" size="sm" aria-label={'Sao chép ' + s.name} onClick={() => copy(s)}><Copy /></Button>
            </div>
          </div>;
        })}
    </div>
    <Dialog open={!!draft || !!trial} onOpenChange={value => { if (!value && !pending) { change(null); run(null); } }}>
      <DialogContent className="min-w-0 gap-3 p-4 sm:p-5" onCloseAutoFocus={e => { e.preventDefault(); opener?.focus(); }}>
        <DialogHeader className="pr-8 text-left">
          <DialogTitle>{trial ? trial.name : draft?.version ? 'Chỉnh sửa Skill' : 'Tạo Skill'}</DialogTitle>
          <DialogDescription>{trial ? 'Mô phỏng với dữ liệu giả lập. Kết quả không được lưu.' : 'Chỉ dùng dữ liệu giả lập. Cấu hình được lưu cho doanh nghiệp trong môi trường đã chọn.'}</DialogDescription>
        </DialogHeader>
        {trial && <SkillTrial skill={trial} />}
        {draft && <form className="min-w-0 space-y-3 text-sm" onSubmit={e => { e.preventDefault(); commit(draft, true); }}>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="block">Tên Skill<Input autoFocus required maxLength={64} value={draft.name} onChange={e => change({ ...draft, name: e.target.value })} /></label>
        <div className="min-w-0"><p>Chức năng</p>
        <Picker label="Chức năng" value={draft.kind} items={skillKinds} change={v => {
          const kind = v as Kind;
          change({ ...draft, kind, instructions: skillSpecs[kind].instructions, example: skillSpecs[kind].example,
            threshold: '', approver: '', presets: [] });
        }} /></div></div>
        <p className="text-xs text-slate-600">{skillSpecs[draft.kind].context} → {skillSpecs[draft.kind].output}</p>
        <label className="block">Hướng dẫn nghiệp vụ<Textarea required maxLength={800} value={draft.instructions}
          onChange={e => change({ ...draft, instructions: e.target.value })} /></label>
        <p className="text-xs text-slate-600">Hướng dẫn để đối chiếu khi xem kết quả. Bản thử chỉ xử lý các thông số có sẵn của từng chức năng.</p>
        {fieldSkill(draft.kind) && <fieldset><legend>Luôn đề xuất thêm</legend>
          <div className="grid sm:grid-cols-2">{(Object.keys(presetFields) as Preset[]).map(key => <Check key={key} label={presetFields[key].label}
            value={draft.presets.includes(key)} change={checked => change({ ...draft,
              presets: checked ? [...draft.presets, key] : draft.presets.filter(k => k !== key) })} />)}</div>
        </fieldset>}
        {draft.kind === 'WORKFLOW_PLAN_SUGGEST' && <>
          <label className="block">Ngưỡng duyệt (VND)<Input inputMode="numeric" maxLength={15} required pattern="[1-9][0-9]*"
            value={draft.threshold} onChange={e => change({ ...draft, threshold: e.target.value })} /></label>
          <label className="block">Cấp duyệt khi vượt ngưỡng<Input required maxLength={80} value={draft.approver}
            onChange={e => change({ ...draft, approver: e.target.value })} /></label>
        </>}
        <label className="block">Ví dụ<Input required maxLength={400} value={draft.example} onChange={e => change({ ...draft, example: e.target.value })} /></label>
        <Check label="Bật Skill" value={draft.enabled} change={enabled => change({ ...draft, enabled })} />
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={pending} onClick={() => change(null)}>Hủy</Button>
          <Button type="submit" disabled={pending}>Lưu Skill</Button></div>
      </form>}
      </DialogContent>
    </Dialog>
  </>;
}
