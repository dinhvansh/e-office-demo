import { useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Check, Picker } from './Controls';
import { fieldTypes, type App, type Entity, type Manifest } from '../model/types';
import type { Design, Provider } from '../api/assistant';
import type { useAssistant } from '../hooks/useAssistant';
import { fieldSkill, sensitiveInput } from '../../ai-skills';
import { placeholders } from '../model/guidance';
import { PlanPreview, RecordHelp } from './Guidance';

type Props = { manifest: Manifest; entity: Entity; update: (next: Manifest) => void; app: App; version: number;
  blocked: boolean; dirty: boolean; providers: Provider[]; assistant: ReturnType<typeof useAssistant> };
const example = 'Thiết kế đề nghị công tác có điểm đến, ngày đi, ngày về, đăng ký vé máy bay, tên khách sạn, chi phí dự kiến và số tiền tạm ứng. Tính số còn lại bằng chi phí dự kiến trừ tạm ứng. Trưởng phòng duyệt trước, chi phí dự kiến trên 50 triệu đồng thì CEO duyệt tiếp. Nếu có đăng ký máy bay thì thông báo hành chính đặt vé, ngược lại bỏ qua bước đặt vé. Sau duyệt gửi email cho kế toán. Báo cáo tổng chi phí dự kiến theo điểm đến. Đề xuất vai trò và danh sách cần chuẩn bị.';
const ask = 'Hướng dẫn người lập đề nghị công tác kiểm tra chứng từ và số tiền tạm ứng trước khi gửi duyệt.';
export function DesignPanel({ manifest, entity, update, app, version, blocked, dirty, providers, assistant }: Props) {
  const { design, check, tasks, inspect } = assistant;
  const [profile, choose] = useState(providers[0].id);
  const [taskId, select] = useState('');
  const [mode, change] = useState<'DESIGN' | 'ADVICE'>('DESIGN');
  const [brief, write] = useState('');
  const [template, type] = useState('');
  const [consent, agree] = useState(false);
  const [error, fail] = useState('');
  const [applied, mark] = useState(false);
  const [proposal, show] = useState<{ result: Design; base: Manifest; task: string; revision: number; policy: number }>();
  const provider = providers.find(p => p.id === profile);
  const choices = tasks.filter(t => fieldSkill(t.kind) && provider?.purposes.includes(t.kind));
  const skill = choices.find(t => t.id === taskId) ?? choices[0];
  const result = proposal?.result;
  const candidate = result?.candidate;
  const next = candidate?.entities.find(e => e.key === entity.key);
  const busy = blocked || inspect.isPending || check.isPending || design.isPending;
  const stale = proposal && (proposal.base !== manifest || proposal.policy !== provider?.version || proposal.task !== skill?.id || proposal.revision !== skill?.version);
  const anchors = mode === 'DESIGN' ? placeholders(template) : [];
  function reset() { show(undefined); fail(''); mark(false); }
  function generate() {
    if (busy || dirty || !provider || !skill || !consent) return;
    reset();
    if (brief.trim().length < 12 || sensitiveInput(brief)) return fail('Nhập mô tả giả lập tối thiểu 12 ký tự, không chứa bí mật.');
    if (anchors.length > 40 || (mode === 'DESIGN' && template.trim() && !anchors.length)) return fail('Nhập tối đa 40 biến dạng {{ten_bien}}.');
    design.mutate({ operationId: crypto.randomUUID(), profile, version: provider.version, purpose: skill.kind,
      scenario: { consent: true, mode, brief, entity: entity.key, version, activeId: app.active_release_id, anchors,
        ...(skill.id !== skill.kind && { skillId: skill.id, skillVersion: skill.version }) } }, {
      onSuccess: data => { show({ result: data, base: manifest, task: skill.id, revision: skill.version, policy: provider.version }); design.reset(); },
      onError: e => { design.reset(); fail((e as { status?: number }).status === 409 ? 'Bản nháp đã thay đổi. Tải lại trước khi thử.' :
        'Không tạo được đề xuất hợp lệ. Kiểm tra dữ liệu nhạy cảm, hạn mức và cấu hình. Thử chia nhỏ yêu cầu.'); },
    });
  }
  function apply() {
    if (!candidate || !result || !proposal || stale || dirty || busy) return;
    check.mutate({ operationId: crypto.randomUUID(), generationId: result.operationId, taskId: proposal.task, version: proposal.revision,
      lock_version: version, activeId: app.active_release_id, entity: entity.key, fields: result.fields, design: candidate }, {
      onSuccess: () => { update(candidate); reset(); mark(true); },
      onError: () => fail('Không xác minh được bản đề xuất. Kiểm tra quyền và tạo lại từ bản nháp mới nhất.'),
    });
  }
  return <div className="grid min-w-0 items-start gap-4 text-sm lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
    <div className="min-w-0 space-y-3 rounded-xl border bg-slate-50 p-4">
      <Tabs value={mode} onValueChange={v => { change(v as typeof mode); reset(); write(''); agree(false); }}>
        <TabsList className="grid h-auto grid-cols-2"><TabsTrigger className="px-1" disabled={busy} value="DESIGN">Thiết kế</TabsTrigger>
          <TabsTrigger className="px-1" disabled={busy} value="ADVICE">Hỏi đáp</TabsTrigger></TabsList>
      </Tabs>
      <div>Nguồn đề xuất<Picker label="Nguồn đề xuất" items={Object.fromEntries(providers.map(p => [p.id, p.id]))} value={profile}
        disabled={busy} change={v => { choose(v); select(''); reset(); agree(false); }} /></div>
      <div>Tác vụ<Picker label="Tác vụ thiết kế" value={skill?.id} items={Object.fromEntries(choices.map(t => [t.id, t.name]))}
        disabled={busy} change={v => { select(v); reset(); }} /></div>
      <label className="block font-medium">{mode === 'DESIGN' ? 'Mô tả ứng dụng' : 'Câu hỏi hoặc nội dung mẫu'}
        <Textarea className="mt-1 min-h-40 bg-white font-normal" disabled={busy} value={brief} maxLength={1600}
          onChange={e => { write(e.target.value); reset(); }} placeholder={mode === 'DESIGN' ? 'Cần thu thập thông tin gì? Ai duyệt và khi nào?' : 'Nhập tình huống giả lập cần giải thích hoặc tóm tắt…'} /></label>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => { write(mode === 'DESIGN' ? example : ask); reset(); }}>Dùng ví dụ</Button>
      {mode === 'DESIGN' && <details><summary className="cursor-pointer font-medium">Biến mẫu Word · {anchors.length}</summary>
        <p className="my-2 text-xs">Đọc mẫu .docx trên máy chủ E-Office, tối đa 10 MB. Tệp không được lưu hay gửi đến AI.</p>
        <Input type="file" aria-label="Đọc mẫu Word" accept=".docx" disabled={busy}
          onChange={e => {
            const file = e.target.files?.[0]; e.target.value = '';
            if (!file) return;
            reset(); type('');
            inspect.mutate(file, {
              onSuccess: data => { type(data.anchors.map(k => '{{' + k + '}}').join(' ')); inspect.reset();
                if (!data.anchors.length || data.ignored) fail('Tìm thấy ' + data.anchors.length + ' biến đơn. Bỏ qua ' + data.ignored + ' biến lặp hoặc chưa hỗ trợ.'); },
              onError: () => { inspect.reset(); fail('Không đọc được mẫu Word. Kiểm tra loại tệp và cú pháp biến.'); },
            });
          }} />
        {inspect.isPending && <p role="status">Đang đọc mẫu…</p>}
        <Textarea aria-label="Đoạn mẫu DOCX" className="mt-2 bg-white" disabled={busy} value={template} maxLength={4000}
          onChange={e => { type(e.target.value); reset(); }} placeholder="Điểm đến {{diem_den}}, tạm ứng {{tam_ung}}" />
        <p className="mt-1 text-xs">Chỉ gửi tên biến tìm thấy. {anchors.join(', ')}</p></details>}
      <p className="text-xs leading-5 text-slate-600">Gửi mô tả, mã và nhãn trường không nhạy cảm, kiểu dữ liệu và các biến đã chọn tới {profile}. Không gửi giá trị hồ sơ.</p>
      <Check label="Tôi chỉ sử dụng dữ liệu giả lập" value={consent} disabled={busy} change={agree} />
      <Button className="w-full" disabled={busy || !skill || !consent || dirty || !brief.trim()} onClick={generate}>
        <Sparkles />{design.isPending ? 'Đang xử lý…' : mode === 'DESIGN' ? 'Tạo bản thiết kế' : 'Gửi câu hỏi'}</Button>
      {dirty && <p>Lưu bản nháp trước khi gửi yêu cầu mới.</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
    <div className="min-w-0 space-y-4 rounded-xl border p-4">
      {applied && <p role="status" className="text-emerald-700">Đã áp dụng. Kiểm tra và chọn Lưu bản nháp.</p>}
      {design.isPending ? <p role="status">Đang chờ phản hồi và kiểm tra cấu trúc…</p> : stale ? <p role="alert">Dữ liệu đã thay đổi. Hãy tạo lại.</p> :
        result ? <>
          <p className="text-xs text-slate-500">{result.profile} · {(result.costMicros / 1e6).toFixed(6)} USD theo đơn giá cấu hình</p>
          {result.answer?.map((line, i) => <p key={i}>{line}</p>)}
          {result.questions?.map((q, i) => <p className="rounded-lg bg-amber-50 p-3 text-amber-900" key={i}>{q}</p>)}
          {candidate && next && <>
            <h3 className="font-semibold">Thay đổi dự kiến · {result.fields.length} trường mới</h3>
            <div className="grid gap-2 sm:grid-cols-2">{next.fields.filter(f => result.fields.includes(f.key)).map(f =>
              <div key={f.key} className="min-w-0 break-words rounded-lg bg-slate-50 p-3"><strong>{f.label}</strong>
                <p className="text-xs text-slate-600">{fieldTypes[f.type]} {f.currency} · {f.key}</p>
                {f.formula && <p>{f.formula.op}({f.formula.args.map(a => a.field).join(', ')})</p>}</div>)}</div>
            {candidate.views?.filter(v => !manifest.views?.some(x => x.key === v.key)).map(v => <p key={v.key}>Báo cáo · {v.label}</p>)}
            {manifest.guides?.some(g => g.entity === entity.key) && <p className="text-amber-800">Các phần hướng dẫn mới sẽ thay thế phần tương ứng đang có.</p>}
            <PlanPreview entity={next} manifest={candidate} />
            <RecordHelp entity={next} manifest={candidate} values={{}} />
            <Button disabled={busy || dirty} onClick={apply}>Áp dụng vào bản nháp <ArrowRight /></Button>
            <p className="text-xs text-slate-600">Bạn có thể sửa biểu mẫu trước khi lưu. Quy trình và tích hợp ở đây chỉ là đề xuất.</p>
          </>}
        </> : manifest.guides?.some(g => g.entity === entity.key) ?
          <><h3 className="font-semibold">Thiết kế hiện tại</h3><PlanPreview entity={entity} manifest={manifest} /><RecordHelp manifest={manifest} entity={entity} values={{}} /></> :
          <div className="grid min-h-48 place-content-center gap-2 text-center text-slate-600">
            <h3 className="font-semibold text-slate-900">{mode === 'DESIGN' ? 'Xem trước thiết kế' : 'Câu trả lời'}</h3>
            <p>{mode === 'DESIGN' ? 'Kiểm tra trường, điều kiện, mẫu Word và báo cáo trước khi áp dụng.' : 'Câu trả lời chỉ để tham khảo.'}</p>
          </div>}
    </div>
  </div>;
}
