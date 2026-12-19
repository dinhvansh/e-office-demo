import { useState } from 'react';
import { ArrowRight, ListChecks } from 'lucide-react';
import type { Entity, Guidance, Manifest, Values } from '../model/types';
import { visible } from '../model/layout';
import { routeSteps, formatValue, symbols, kinds } from '../model/guidance';
import { FieldInput } from './FieldInput';

type Props = { entity: Entity; manifest: Manifest; values?: Values };
export function PlanPreview({ entity, manifest, values }: Props) {
  const [examples, set] = useState<Values>({});
  const g = manifest.guides?.find(item => item.entity === entity.key);
  if (!g) return null;
  const input = values ?? examples;
  const label = (key: string) => entity.fields.find(f => f.key === key)?.label ?? key;
  const controls = entity.fields.filter(f => !f.sensitive && g.steps.some(s => s.when.some(w => w.field === f.key)));
  return <div className="min-w-0 space-y-3 break-words text-sm">
    {!!g.steps.length && <>
      <h4 className="font-semibold">Luồng đề xuất · Chạy thử</h4>
      <p className="text-xs text-slate-600">Chỉ xem nhánh dự kiến. Không tạo nhiệm vụ, gửi email hay gọi HTTPS.</p>
      {!values && !!controls.length && <div className="grid min-w-0 gap-2 sm:grid-cols-2">{controls.map(field =>
        <FieldInput key={field.key} field={field} value={input[field.key]} change={v => set({ ...input, [field.key]: v })} />)}</div>}
      <ol className="flex min-w-0 flex-wrap gap-2">{routeSteps(g, entity, input).map(({ step, target, matched }, i) =>
        <li key={i} className="min-w-0 flex-1 basis-40 rounded-xl border bg-slate-50 p-3">
          <p className="text-xs font-medium text-blue-700">{i + 1} · {kinds[step.kind]}</p>
          <p className="my-1 font-medium">{step.target}</p>
          {step.when.length > 0 && <><p className="text-xs text-slate-600">{step.when.map(t =>
            label(t.field) + ' ' + symbols[t.op] + ' ' + formatValue(t.value)).join(step.match === 'ANY' ? ' hoặc ' : ' và ')}</p>
            {step.otherwise && <p className="text-xs">Nếu không · {step.otherwise}</p>}
            <p className={matched ? 'mt-2 text-emerald-700' : 'mt-2 text-slate-600'}>{target}</p></>}
        </li>)}</ol>
    </>}
    {!!g.mappings.length && <><h4 className="font-semibold">Ánh xạ mẫu DOCX</h4>
      {g.mappings.map(m => <div key={m.anchor} className="flex flex-wrap items-center gap-2 border-b pb-2">
        <code className="break-all text-blue-700">{'{{' + m.anchor + '}}'}</code><ArrowRight size={14} />{label(m.field)}
        {values && <span className="ml-auto">{formatValue(entity.fields.some(f => f.key === m.field && !f.sensitive && visible(f, input)) ? input[m.field] : null)}</span>}
      </div>)}</>}
    {!!g.roles.length && <details><summary className="cursor-pointer font-medium">Phân công dự kiến · Chưa cấp quyền</summary>
      <ul className="list-disc space-y-1 pl-5">{g.roles.map((r, i) => <li key={i}>{r}</li>)}</ul></details>}
  </div>;
}

export function RecordHelp({ entity, manifest, values }: Props & { values: Values }) {
  const g: Guidance | undefined = manifest.guides?.find(item => item.entity === entity.key);
  const fields = entity.fields.filter(f => !f.sensitive && visible(f, values) && f.type !== 'COMPUTED');
  const missing = fields.filter(f => (f.required || f.minRows) &&
    (values[f.key] == null || String(values[f.key]).trim() === '' || (Array.isArray(values[f.key]) && (values[f.key] as unknown[]).length < (f.minRows ?? 1))));
  return <details className="min-w-0 rounded-xl border bg-blue-50/50 p-3 text-sm">
    <summary className="cursor-pointer font-medium text-blue-800"><ListChecks className="mr-2 inline" size={17} />Hướng dẫn điền hồ sơ{missing.length ? ' · Còn thiếu ' + missing.length + ' mục' : ''}</summary>
    <p className="mt-2">{missing.length ? 'Cần bổ sung ' + missing.map(f => f.label).join(', ') : 'Đã điền các mục bắt buộc đang hiển thị. Hãy kiểm tra lại trước khi lưu.'}</p>
    <ul className="mt-2 list-disc space-y-1 pl-5">{g?.checklist.map((tip, i) => <li key={i}>{tip}</li>)}</ul>
    <p className="mt-2 text-xs text-slate-600">Kiểm tra tại chỗ. Dữ liệu hồ sơ không gửi đến nhà cung cấp AI.</p>
  </details>;
}
