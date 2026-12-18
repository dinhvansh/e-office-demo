import { useState } from 'react';
import { ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { viewTypes, type View, type Manifest, type Entity } from '../model/types';
import { nextKey } from '../model/layout';
import { Labelled, Picker, Check } from './Controls';
import { numeric } from './FieldProperties';

type Props = { manifest: Manifest; entity: Entity; update: (next: Manifest) => void };
export function Views({ manifest, entity, update }: Props) {
  const [selected, select] = useState('');
  const all = manifest.views ?? [];
  const views = all.filter(view => view.entity === entity.key);
  const view = views.find(v => v.key === selected) ?? views[0];
  const fields = entity.fields.filter(f => !f.sensitive);
  const groups = fields.filter(f => f.indexed && (view?.type !== 'KANBAN' || f.type === 'CHOICE'));
  const totals = fields.filter(f => f.indexed && numeric.includes(f.type));
  const apply = (next: View) => update({ ...manifest, views: all.map(v => v.key === next.key ? next : v) });
  return <div className="grid items-start gap-3 md:grid-cols-[230px_minmax(0,1fr)]">
    <section className="space-y-2 rounded-2xl border bg-white p-4">
      <h3 className="font-semibold">Menu ứng dụng</h3>
      {views.map((item, i) => <div className="flex min-w-0 items-center gap-1" key={item.key}>
        <Button variant={view.key === item.key ? 'secondary' : 'ghost'} className="min-w-0 flex-1 justify-start"
          onClick={() => select(item.key)}><span className="truncate">{item.label || item.key}</span></Button>
        <Button size="icon" variant="ghost" aria-label={'Đưa lên ' + item.label} disabled={!i} onClick={() => {
          const reordered = [...all]; const before = all.indexOf(views[i - 1]); const current = all.indexOf(item);
          reordered[current] = views[i - 1]; reordered[before] = item; update({ ...manifest, views: reordered });
        }}><ArrowUp /></Button>
      </div>)}
      <Button variant="outline" disabled={!fields.length || all.length >= 60} onClick={() => {
        const key = nextKey('view', all); select(key); update({ ...manifest, views: [...all, { entity: entity.key, type: 'LIST', key,
          label: 'Màn hình mới', fields: fields.map(f => f.key) }] });
      }}><Plus />Thêm màn hình</Button>
    </section>
    {view && <section className="min-w-0 space-y-4 rounded-2xl border bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Labelled label="Tên trên menu"><Input aria-label="Tên trên menu" value={view.label} onChange={e => apply({ ...view, label: e.target.value })} /></Labelled>
        <Labelled label="Kiểu hiển thị"><Picker label="Kiểu hiển thị" value={view.type} items={viewTypes} change={key => {
          const type = key as View['type'];
          apply({ ...view, type, groupBy: type === 'KANBAN' ? fields.find(f => f.indexed && f.type === 'CHOICE')?.key :
            type === 'REPORT' ? fields.find(f => f.indexed)?.key : undefined, aggregate: type === 'REPORT' ? { op: 'COUNT' } : undefined });
        }} /></Labelled>
        {['REPORT', 'KANBAN'].includes(view.type) && <>
          <Labelled label="Nhóm theo"><Picker label="Nhóm theo" items={Object.fromEntries(groups.map(f => [f.key, f.label]))} value={view.groupBy}
            change={groupBy => apply({ ...view, groupBy })} />
            {!groups.length && <p role="alert" className="text-xs text-amber-700">Bật lọc và nhóm cho một trường{view.type === 'KANBAN' && ' một lựa chọn'} trước.</p>}
          </Labelled>
          {view.type === 'REPORT' && <Labelled label="Tổng hợp"><Picker label="Tổng hợp" value={view.aggregate?.field ?? '-'}
            items={{ '-': 'Đếm số hồ sơ', ...Object.fromEntries(totals.map(f => [f.key, 'Tổng · ' + f.label])) }}
            change={field => apply({ ...view, aggregate: field === '-' ? { op: 'COUNT' } : { op: 'SUM', field } })} /></Labelled>}
        </>}
      </div>
      <div><h4 className="mb-2 text-sm font-medium">Trường hiển thị</h4><div className="grid gap-x-3 sm:grid-cols-2">
        {fields.map(f => <Check key={f.key} label={f.label} value={view.fields.includes(f.key)}
          disabled={view.fields.length === 1 && view.fields.includes(f.key)} change={checked =>
            apply({ ...view, fields: checked ? [...view.fields, f.key] : view.fields.filter(key => key !== f.key) })} />)}
      </div></div>
      <Button variant="ghost" className="text-red-600" onClick={() => update({ ...manifest, views: all.filter(v => v.key !== view.key) })}><Trash2 />Xóa màn hình</Button>
    </section>}
  </div>;
}

export function DataPanel({ manifest, entity, update, select }: Props & { select: (key: string) => void }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [master, setMaster] = useState(false);
  const valid = /^[a-z][a-z0-9_]{0,79}$/.test(code) && !['constructor', 'prototype'].includes(code) && !manifest.entities.some(e => e.key === code);
  return <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
    <section className="min-w-0 space-y-3 rounded-2xl border bg-white p-4">
      <Labelled label="Tên nhóm dữ liệu"><Input aria-label="Tên nhóm dữ liệu" value={entity.label ?? entity.key}
        onChange={e => update({ ...manifest, entities: manifest.entities.map(item => item.key === entity.key ? { ...item, label: e.target.value } : item) })} /></Labelled>
      <p className="text-xs text-slate-500">{entity.master ? 'Danh mục dùng chung' : 'Hồ sơ nghiệp vụ'} · {entity.key}</p>
      <div className="divide-y">{entity.fields.map(f => <div key={f.key} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
        <div className="min-w-0"><div className="truncate font-medium">{f.label}</div><div className="text-xs text-slate-500">{f.key}</div></div>
        <span className="text-xs text-slate-600">{f.type}{f.referenceEntity && ' → ' + f.referenceEntity}
          {f.required && ' · Bắt buộc'}{f.unique && ' · Duy nhất'}{f.sensitive && ' · Nhạy cảm'}</span>
      </div>)}</div>
    </section>
    <section className="space-y-3 rounded-2xl border bg-white p-4">
      <h3 className="font-semibold">Thêm nhóm dữ liệu</h3>
      <Labelled label="Tên nhóm"><Input aria-label="Tên nhóm" value={name} maxLength={200} onChange={e => setName(e.target.value)} /></Labelled>
      <Labelled label="Mã nhóm"><Input aria-label="Mã nhóm" placeholder="vendors" value={code} onChange={e => setCode(e.target.value)} /></Labelled>
      {code && !valid && <p role="alert" className="text-xs text-red-600">Nhập mã khác, bắt đầu bằng chữ thường, chỉ dùng a–z, số và dấu gạch dưới.</p>}
      <Check label="Danh mục dùng chung" value={master} change={setMaster} />
      <p className="text-xs text-slate-500">Thêm trường Liên kết vào biểu mẫu để tham chiếu từng dòng của nhóm này.</p>
      <Button variant="outline" disabled={!name.trim() || !valid || manifest.entities.length >= 20} onClick={() => {
        const next: Entity = { key: code, label: name.trim(), master, fields: [{ key: 'name', type: 'TEXT', label: 'Tên', required: true, indexed: true }] };
        if (master) next.fields.unshift({ key: 'code', type: 'TEXT', label: 'Mã', required: true, unique: true, indexed: true });
        update({ ...manifest, entities: [...manifest.entities, next], forms: [...manifest.forms, { entity: code,
          sections: [{ title: name.trim(), fields: next.fields.map(f => f.key) }] }] });
        select(code); setName(''); setCode(''); setMaster(false);
      }}><Plus />Thêm nhóm dữ liệu</Button>
    </section>
  </div>;
}
