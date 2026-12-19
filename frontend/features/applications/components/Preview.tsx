import { PlanPreview, RecordHelp } from './Guidance';
import { useState } from 'react';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AsyncEmptyState } from '@/components/ui/async-state';
import type { App, Entity, Manifest, Values } from '../model/types';
import { visible, writable } from '../model/layout';
import { usePreview, reason } from '../hooks/useStudio';
import { FieldInput } from './FieldInput';
import { Picker } from './Controls';

export function Preview({ app, manifest, entity }: { app: App; manifest: Manifest; entity: Entity }) {
  const [role, setRole] = useState('USER');
  const [viewKey, setViewKey] = useState('entry');
  const [values, setValues] = useState<Values>({});
  const simulation = usePreview(app);
  const canEnter = !entity.master || role === 'STEWARD';
  const views = manifest.views?.filter(view => view.entity === entity.key && (canEnter || view.type !== 'FORM')) ?? [];
  const view = views.find(item => item.key === viewKey) ?? views.find(item => item.type === 'FORM') ?? views[0];
  const form = manifest.forms.find(item => item.entity === entity.key);
  const fields = entity.fields.filter(f => !f.sensitive && visible(f, values));
  const data = simulation.data?.values ?? values;
  const columns = view?.fields.flatMap(key => fields.filter(f => f.key === key)) ?? fields;
  const sections = form?.sections ?? [{ title: entity.label ?? entity.key, fields: fields.map(f => f.key) }];
  const input = (!view || view.type === 'FORM') && canEnter;
  const format = (value: unknown) => Array.isArray(value) ? value.length + ' dòng' : typeof value === 'boolean' ? value ? 'Có' : 'Không' : String(value ?? '—');
  return <section className="min-w-0 space-y-4 rounded-2xl border bg-white p-4">
    <div className="flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1 basis-56"><h3 className="font-semibold">Xem trước với dữ liệu thử</h3>
        <p className="text-sm text-slate-500">Không lưu hồ sơ, không gửi yêu cầu phê duyệt.</p></div>
      <div className="w-full sm:w-56"><Picker label="Vai trò mô phỏng" value={role} items={{ USER: 'Người dùng', STEWARD: 'Quản lý danh mục' }}
        change={key => { setRole(key); simulation.reset(); setValues({}); }} /></div>
    </div>
    {!!views.length && <div className="flex flex-wrap gap-1">{views.map(item => <Button key={item.key} size="sm" aria-pressed={item === view}
      variant={item === view ? 'secondary' : 'ghost'} onClick={() => setViewKey(item.key)}>{item.label}</Button>)}</div>}
    {!canEnter && !views.length ? <AsyncEmptyState title="Danh mục chỉ đọc" description="Chỉ người quản lý danh mục có quyền thêm dữ liệu." /> :
      input ? <div className="mx-auto max-w-3xl space-y-4">{sections.map((section, i) => <fieldset key={i} className="min-w-0 space-y-3" disabled={simulation.isPending}>
        <legend className="text-sm font-semibold text-blue-700">{section.title}</legend>
        {section.fields.map(key => {
          const field = fields.find(item => item.key === key);
          return field && <FieldInput key={key} field={field} value={data[key]}
            change={value => { simulation.reset(); setValues({ ...values, [key]: value }); }} />;
        })}
      </fieldset>)}
        <RecordHelp manifest={manifest} entity={entity} values={data} />
        <PlanPreview manifest={manifest} entity={entity} values={data} />
        {simulation.isError && <p role="alert" className="text-sm text-red-600">{reason(simulation.error)}</p>}
        {simulation.isSuccess && <p role="status" className="text-sm text-green-700">Dữ liệu thử hợp lệ. Đã tính các trường công thức.</p>}
        <Button disabled={simulation.isPending} onClick={() => simulation.mutate({ manifest, entity: entity.key, values: writable(entity, values) })}>
          <Play />{simulation.isPending ? 'Đang kiểm tra…' : 'Kiểm tra dữ liệu thử'}</Button>
      </div> :
      <div className="rounded-xl border p-4">
        <h4 className="mb-3 font-semibold">{view?.label ?? 'Danh mục chỉ đọc'}</h4>
        {view?.type === 'REPORT' ? <p className="text-sm">Nhóm theo {fields.find(f => f.key === view.groupBy)?.label ?? '—'} · {view.aggregate?.op === 'SUM'
          ? 'Tổng ' + (fields.find(f => f.key === view.aggregate?.field)?.label ?? '—') : 'Đếm hồ sơ'}</p> :
          <dl className="grid gap-4 sm:grid-cols-2">{columns.map(f => <div key={f.key} className="min-w-0 rounded-xl bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">{f.label}</dt><dd className="break-words text-sm font-medium">{format(data[f.key])}</dd>
          </div>)}</dl>}
      </div>}
  </section>;
}
