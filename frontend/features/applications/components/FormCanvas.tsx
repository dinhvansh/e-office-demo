import { useState, type DragEvent } from 'react';
import { AlignLeft, ArrowDown, ArrowUp, CalendarDays, CalendarClock, CheckSquare, ChevronDown, CircleDollarSign, Columns3,
  GripVertical, Hash, Link2, ListChecks, Plus, Sigma, Text, Trash2, WholeWord } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDestructiveConfirmation } from '@/components/providers/destructive-confirmation-provider';
import { fieldTypes, type Field, type FieldType, type Manifest, type Entity } from '../model/types';
import { fieldFor, moveField, nextKey, withEntity } from '../model/layout';
import { FieldProperties } from './FieldProperties';

const glyphs = { TEXT: Text, LONG_TEXT: AlignLeft, BOOLEAN: CheckSquare, CHOICE: ChevronDown, MULTI_CHOICE: ListChecks,
  INTEGER: Hash, DECIMAL: WholeWord, MONEY: CircleDollarSign, DATE: CalendarDays, DATETIME: CalendarClock, ARRAY: Columns3,
  COMPUTED: Sigma, REFERENCE: Link2 };
type Props = { manifest: Manifest; entity: Entity; update: (next: Manifest) => void };

export function FormCanvas({ manifest, entity, update }: Props) {
  const confirm = useDestructiveConfirmation();
  const [selected, select] = useState(entity.fields[0]?.key);
  const [panel, show] = useState('canvas');
  const [hover, setHover] = useState('');
  const field = entity.fields.find(item => item.key === selected) ?? entity.fields[0];
  const sections = manifest.forms.find(item => item.entity === entity.key)?.sections ??
    [{ title: 'Thông tin chung', fields: entity.fields.map(item => item.key) }];
  const positions = sections.flatMap((section, s) => section.fields.map((key, index) => ({ key, s, index })));
  const ordered = positions.flatMap(({ key }) => entity.fields.filter(item => item.key === key));
  const unplaced = entity.fields.filter(f => !ordered.includes(f));
  const insert = (type: FieldType, s: number, index: number) => {
    if (entity.fields.length >= 100) return;
    const next = fieldFor(type, nextKey('field', entity.fields), fieldTypes[type], manifest.entities.find(e => e.master)?.key);
    update(withEntity(manifest, { ...entity, fields: [...entity.fields, next] }, moveField(sections, next.key, s, index)));
    select(next.key); show('properties');
  };
  const move = (key: string, s: number, index: number) => {
    update(withEntity(manifest, entity, moveField(sections, key, s, index)));
    select(key);
  };
  const drop = (e: DragEvent, s: number, index: number) => {
    e.preventDefault(); e.stopPropagation(); setHover('');
    const key = e.dataTransfer.getData('application/x-app-field');
    const type = e.dataTransfer.getData('application/x-app-type');
    if (Object.hasOwn(fieldTypes, type)) insert(type as FieldType, s, index);
    else if (entity.fields.some(item => item.key === key)) move(key, s, index);
  };
  const change = (next: Field) => {
    const updated = withEntity(manifest, { ...entity, fields: entity.fields.map(f => f.key === next.key ? next : f) }, sections);
    if (next.sensitive) updated.views = updated.views?.map(view => view.entity !== entity.key ? view :
      { ...view, fields: view.fields.filter(key => key !== next.key) }).filter(view => view.fields.length);
    update(updated);
  };
  const remove = () => confirm({ title: 'Xóa trường khỏi bản nháp?', targetName: field.label,
    description: 'Trường này sẽ bị gỡ khỏi biểu mẫu và các màn hình. Kiểm tra lại công thức và điều kiện trước khi lưu.', confirmLabel: 'Xóa trường' },
  async () => {
    const fields = entity.fields.filter(f => f.key !== field.key);
    const remaining = sections.map(section => ({ ...section, fields: section.fields.filter(key => key !== field.key) })).filter(s => s.fields.length);
    const next = withEntity(manifest, { ...entity, fields }, remaining.length ? remaining : [{ title: 'Thông tin', fields: fields.map(f => f.key) }]);
    next.views = next.views?.map(v => v.entity !== entity.key ? v : { ...v, fields: v.fields.filter(key => key !== field.key) }).filter(v => v.fields.length);
    update(next); select(fields[0].key); show('canvas');
  });
  const last = sections.length - 1;
  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap gap-1 rounded-xl border bg-white p-1 xl:hidden">
      {Object.entries({ library: 'Thêm trường', canvas: 'Bố cục', properties: 'Thuộc tính' }).map(([key, label]) =>
        <Button key={key} size="sm" variant={panel === key ? 'secondary' : 'ghost'} aria-pressed={panel === key}
          className="flex-1 px-2 text-xs" onClick={() => show(key)}>{label}</Button>)}
    </div>
    <div className="grid min-w-0 items-start gap-3 xl:grid-cols-[190px_minmax(0,1fr)_280px] 2xl:grid-cols-[220px_minmax(0,1fr)_310px]">
      <aside className={'space-y-2 rounded-2xl border bg-white p-3 xl:block ' + (panel !== 'library' ? 'hidden' : '')}>
        <h3 className="px-1 text-sm font-semibold">Thành phần</h3>
        <p className="px-1 text-xs text-slate-500">Kéo vào biểu mẫu hoặc bấm để thêm.</p>
        <div className="grid gap-1 sm:grid-cols-2 xl:grid-cols-1">{(Object.keys(fieldTypes) as FieldType[]).map(type => {
          const Icon = glyphs[type];
          return <Button key={type} variant="ghost" draggable disabled={entity.fields.length >= 100}
            aria-label={'Thêm ' + fieldTypes[type]} onDragStart={e => e.dataTransfer.setData('application/x-app-type', type)} onDragEnd={() => setHover('')}
            className="h-9 cursor-grab justify-start px-2 text-slate-700" onClick={() => insert(type, last, sections[last].fields.length)}>
            <Icon className="text-blue-600" />{fieldTypes[type]}</Button>;
        })}</div>
        {unplaced.map(f => <Button key={f.key} variant="outline" onClick={() => move(f.key, last, sections[last].fields.length)}>Đặt {f.label}</Button>)}
      </aside>
      <div className={'min-w-0 space-y-3 rounded-2xl border bg-slate-50 p-3 xl:block ' + (panel !== 'canvas' ? 'hidden' : '')}>
        {sections.map((section, s) => <section key={s} className="space-y-2"
          onDragOver={e => e.preventDefault()} onDrop={e => drop(e, s, section.fields.length)}>
          <div className="flex items-center gap-1">
            <Input aria-label={'Tên nhóm ' + (s + 1)} value={section.title}
              onChange={e => update(withEntity(manifest, entity, sections.map((item, i) => i === s ? { ...item, title: e.target.value } : item)))}
              className="min-w-0 border-transparent bg-transparent px-2 font-semibold shadow-none hover:border-slate-300" />
            {s > 0 && <Button variant="ghost" size="icon" aria-label={'Gộp ' + section.title + ' với nhóm trước'} onClick={() =>
              update(withEntity(manifest, entity, sections.map((item, i) => i === s - 1 ? { ...item, fields: [...item.fields, ...section.fields] } : item).filter((_, i) => i !== s)))}>
              <Trash2 /></Button>}
          </div>
          {section.fields.map((key, index) => {
            const item = entity.fields.find(f => f.key === key);
            if (!item) return null;
            const i = positions.findIndex(p => p.key === key);
            const Icon = glyphs[item.type];
            return <div key={key} draggable onDragStart={e => e.dataTransfer.setData('application/x-app-field', key)} onDragEnd={() => setHover('')}
              onDragOver={e => { e.preventDefault(); setHover(key); }} onDrop={e => drop(e, s, index)}
              className={'flex min-w-0 items-center gap-1 rounded-xl border bg-white p-1.5 shadow-sm ' +
                (hover === key ? 'ring-2 ring-blue-500' : field.key === key ? 'border-blue-500 ring-1 ring-blue-500' : 'border-slate-200')}>
              <GripVertical size={15} className="hidden shrink-0 cursor-grab text-slate-400 sm:block" />
              <button type="button" aria-label={'Sửa ' + item.label} aria-pressed={field.key === key}
                onClick={() => { select(key); show('properties'); }}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1.5 text-left hover:bg-blue-50">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600"><Icon size={16} /></span>
                <span className="min-w-0"><span className="block truncate text-sm font-medium">{item.label || item.key}{item.required && <span className="text-red-600"> *</span>}</span>
                  <span className="block truncate text-xs text-slate-500">{fieldTypes[item.type]}{item.children && ' · ' + item.children.length + ' cột'}{item.visibleWhen && ' · Có điều kiện'}</span></span>
              </button>
              {[-1, 1].map(delta => { const target = positions[i + delta]; return <Button key={delta} size="icon" variant="ghost"
                aria-label={(delta < 0 ? 'Đưa lên ' : 'Đưa xuống ') + item.label} disabled={!target} className="h-9 w-9 shrink-0"
                onClick={() => move(key, target.s, target.index)}>{delta < 0 ? <ArrowUp /> : <ArrowDown />}</Button>; })}
            </div>;
          })}
        </section>)}
        <Button variant="outline" className="w-full border-dashed" disabled={sections.length >= 30 || entity.fields.length >= 100}
          onClick={() => {
            const next = fieldFor('TEXT', nextKey('field', entity.fields), 'Văn bản');
            update(withEntity(manifest, { ...entity, fields: [...entity.fields, next] }, [...sections, { title: 'Nhóm mới', fields: [next.key] }]));
            select(next.key);
          }}><Plus />Thêm nhóm</Button>
      </div>
      <aside className={'min-w-0 space-y-3 rounded-2xl border bg-white p-4 xl:block ' + (panel !== 'properties' ? 'hidden' : '')}>
        <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Thuộc tính trường</h3>
          <Button size="sm" variant="outline" className="xl:hidden" onClick={() => show('canvas')}>Xong</Button></div>
        <FieldProperties field={field} entity={entity} entities={manifest.entities} change={change} remove={remove} />
      </aside>
    </div>
  </div>;
}
