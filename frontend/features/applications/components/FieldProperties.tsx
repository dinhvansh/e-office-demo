import { Plus, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { fieldTypes, type Field, type Entity, type FieldType } from '../model/types';
import { fieldFor, nextKey } from '../model/layout';
import { Labelled, Picker, Check } from './Controls';
import { FieldInput } from './FieldInput';

export const numeric = ['INTEGER', 'DECIMAL', 'MONEY', 'COMPUTED'];
const operations = { SUM: 'Tổng theo cột', ADD: 'Cộng', SUBTRACT: 'Trừ', MULTIPLY: 'Nhân', DIVIDE: 'Chia' };
type Formula = NonNullable<Field['formula']>;
type Change = (field: Field) => void;
function FormulaPanel({ field, fields, change }: { field: Field; fields: Field[]; change: Change }) {
  const eligible = fields.filter(f => f.key !== field.key && !f.sensitive && !f.visibleWhen);
  const scalars = Object.fromEntries(eligible.filter(f => numeric.includes(f.type)).map(f => [f.key, f.label]));
  const columns = Object.fromEntries(eligible.flatMap(f => f.children?.filter(c => numeric.includes(c.type))
    .map(c => [f.key + '[].' + c.key, f.label + ' · ' + c.label]) ?? []));
  const op = field.formula?.op ?? 'SUM';
  const options = op === 'SUM' ? columns : scalars;
  const set = (op: Formula['op'], args: string[]) => change({ ...field, formula: { op, args: args.map(field => ({ field })) } });
  return <>
    <Labelled label="Phép tính"><Picker label="Phép tính" value={op} items={operations}
      change={v => set(v as Formula['op'], v === 'SUM' ? [''] : ['', ''])} /></Labelled>
    {!Object.keys(options).length && <p className="text-xs text-amber-700">{op === 'SUM' ? 'Cần một bảng lặp có cột số.' : 'Thêm trường số để tính toán.'}</p>}
    {(op === 'SUM' ? ['Cột tính tổng'] : ['Giá trị thứ nhất', 'Giá trị thứ hai']).map((title, i) =>
      <Labelled key={title} label={title}><Picker label={title} items={options} value={field.formula?.args[i]?.field}
        change={value => { const args = field.formula?.args.map(a => a.field) ?? (op === 'SUM' ? [''] : ['', '']); args[i] = value; set(op, args); }} /></Labelled>)}
  </>;
}

function Settings({ field, change }: { field: Field; change: Change }) {
  return <>
    <Labelled label="Nhãn hiển thị"><Input aria-label="Nhãn hiển thị" value={field.label} maxLength={200} onChange={e => change({ ...field, label: e.target.value })} /></Labelled>
    {field.type === 'MONEY' && <Labelled label="Mã tiền tệ"><Input aria-label="Mã tiền tệ" value={field.currency ?? ''} maxLength={3}
      onChange={e => change({ ...field, currency: e.target.value.toUpperCase() })} /></Labelled>}
    {field.choices && <Labelled label="Mỗi lựa chọn một dòng"><Textarea aria-label="Các lựa chọn" value={field.choices.join('\n')}
      onChange={e => change({ ...field, choices: e.target.value.split('\n') })} /></Labelled>}
    {(numeric.includes(field.type) || field.type === 'ARRAY') && <div className="grid grid-cols-2 gap-2">
      {(field.type === 'ARRAY' ? ['minRows', 'maxRows'] as const : ['min', 'max'] as const).map((key, i) => {
        const title = (i ? 'Tối đa' : 'Tối thiểu') + (field.type === 'ARRAY' ? ' (dòng)' : '');
        return <Labelled key={key} label={title}><Input aria-label={title} type="number" value={field[key] ?? ''}
          onChange={e => change({ ...field, [key]: e.target.value ? Number(e.target.value) : undefined })} /></Labelled>;
      })}
    </div>}
  </>;
}

function Columns({ field, change }: { field: Field; change: Change }) {
  const children = field.children ?? [];
  const options = Object.fromEntries(Object.entries(fieldTypes).filter(([key]) => !['REFERENCE', 'COMPUTED', 'ARRAY'].includes(key)));
  return <div className="space-y-3">
    {children.map((child, i) => {
      const update = (column: Field) => change({ ...field, children: children.map(c => c.key === child.key ? column : c) });
      return <div key={child.key} className="space-y-2 rounded-xl border bg-slate-50 p-2.5">
        <div className="flex items-center justify-between"><span className="text-sm font-medium">Cột {i + 1}</span>
          <Button size="icon" variant="ghost" aria-label={'Xóa cột ' + child.label} disabled={children.length === 1}
            onClick={() => change({ ...field, children: children.filter(c => c.key !== child.key) })}><Trash2 size={14} /></Button>
        </div>
        <Picker label={'Kiểu cột ' + (i + 1)} items={options} value={child.type} change={type => update(fieldFor(type as FieldType, child.key, child.label))} />
        <Settings field={child} change={update} />
        <Check label="Bắt buộc" value={child.required} change={required => update({ ...child, required })} />
      </div>;
    })}
    <Button variant="outline" size="sm" disabled={children.length >= 30} onClick={() => change({ ...field,
      children: [...children, fieldFor('TEXT', nextKey('col', children), 'Cột mới')] })}><Plus size={14} />Thêm cột</Button>
  </div>;
}

export function FieldProperties({ field, entity, entities, change, remove }: {
  field: Field; entity: Entity; entities: Entity[]; change: Change; remove: () => void;
}) {
  const sources = entity.fields.filter(f => f.key !== field.key && !f.visibleWhen && !f.sensitive &&
    ['TEXT', 'CHOICE', 'BOOLEAN', 'INTEGER', 'DATE'].includes(f.type));
  const source = sources.find(f => f.key === field.visibleWhen?.field);
  const locked = entity.master && field.key === 'code';
  const indexable = !['LONG_TEXT', 'MULTI_CHOICE', 'ARRAY'].includes(field.type);
  return <div className="min-w-0 space-y-3">
    <div className="text-xs text-slate-500">{fieldTypes[field.type]} · {field.key}</div>
    <Settings field={field} change={change} />
    {field.type === 'REFERENCE' && <Labelled label="Dữ liệu liên kết">
      <Picker label="Dữ liệu liên kết" items={Object.fromEntries(entities.map(e => [e.key, e.label ?? e.key]))} value={field.referenceEntity}
        change={referenceEntity => change({ ...field, referenceEntity })} /></Labelled>}
    {field.type === 'COMPUTED' && <FormulaPanel field={field} change={change} fields={entity.fields} />}
    {field.type === 'ARRAY' && <Columns field={field} change={change} />}
    {!locked && <>
      {field.type !== 'COMPUTED' && <Check label="Bắt buộc" value={field.required} disabled={field.sensitive} change={required => change({ ...field, required })} />}
      {indexable && <Check label="Cho phép lọc và nhóm" value={field.indexed} disabled={field.sensitive} change={indexed => change({ ...field, indexed })} />}
      {indexable && !['COMPUTED', 'BOOLEAN'].includes(field.type) &&
        <Check label="Không trùng giá trị" value={field.unique} disabled={field.sensitive} change={unique => change({ ...field, unique })} />}
      {field.type !== 'COMPUTED' && <>
        <Check label="Dữ liệu nhạy cảm" value={field.sensitive} change={sensitive => change({ ...field, sensitive,
          ...(sensitive ? { required: false, indexed: false, unique: false } : {}) })} />
        <Labelled label="Hiển thị khi">
          <Picker label="Hiển thị khi" value={source?.key ?? '-'} items={{ '-': 'Luôn hiển thị', ...Object.fromEntries(sources.map(f => [f.key, f.label])) }}
            change={key => { const selected = sources.find(f => f.key === key); change({ ...field, visibleWhen: selected ? {
              field: key, equals: selected.type === 'BOOLEAN' ? true : selected.type === 'INTEGER' ? 0 : selected.choices?.[0] ?? '',
            } : undefined }); }} />
        </Labelled>
        {source && <FieldInput field={{ ...source, label: 'Bằng giá trị', required: false }} value={field.visibleWhen?.equals}
          change={equals => change({ ...field, visibleWhen: { field: source.key, equals: (equals ?? '') as string | number | boolean } })} />}
      </>}
      <Button variant="ghost" className="text-red-600" onClick={remove} disabled={entity.fields.length === 1}><Trash2 size={15} />Xóa trường</Button>
    </>}
  </div>;
}
