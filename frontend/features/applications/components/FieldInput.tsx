import type { ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import type { Field, Values } from '../model/types';
import { Labelled, Picker, Check } from './Controls';

export type FieldProps = {
  field: Field; value: unknown; change: (next: unknown) => void;
  reference?: (props: Pick<FieldProps, 'field' | 'value' | 'change'>) => ReactNode;
};

export function FieldInput({ field, value, change, reference }: FieldProps) {
  if (field.sensitive) return null;
  const text = String(value ?? '');
  const title = field.label + (field.required ? ' *' : '') + (field.currency ? ' · ' + field.currency : '');
  const control = () => {
    switch (field.type) {
      case 'DATE': return <DatePicker aria-label={field.label} value={text} onChange={v => change(v || null)} />;
      case 'DATETIME': return <Input aria-label={field.label} placeholder="2026-12-20T09:00:00.000Z" value={text} onChange={e => change(e.target.value || null)} />;
      case 'LONG_TEXT': return <Textarea aria-label={field.label} value={text} onChange={e => change(e.target.value || null)} />;
      case 'BOOLEAN': return <Picker label={field.label} value={text || '-'} items={{ '-': 'Chưa chọn', true: 'Có', false: 'Không' }} change={v => change(v === '-' ? null : v === 'true')} />;
      case 'CHOICE': return <Picker label={field.label} value={text ? 'c:' + text : '-'}
        items={{ '-': 'Chưa chọn', ...Object.fromEntries(field.choices?.map(item => ['c:' + item, item]) ?? []) }}
        change={v => change(v === '-' ? null : v.slice(2))} />;
      case 'MULTI_CHOICE': {
        const selected = Array.isArray(value) ? value : [];
        return <div className="flex flex-wrap gap-x-4">{field.choices?.map(item => <Check key={item} label={item}
          value={selected.includes(item)} change={v => change(v ? [...selected, item] : selected.filter(x => x !== item))} />)}</div>;
      }
      case 'REFERENCE': return reference ? reference({ field, value, change }) :
        <Input aria-label={field.label} value={text} onChange={e => change(e.target.value || null)} placeholder="00000000-0000-4000-8000-000000000001" />;
      case 'COMPUTED': return <output className="block rounded-lg border border-dashed bg-slate-50 p-2 text-sm font-medium">{text || 'Tính khi kiểm tra'}</output>;
      case 'ARRAY': {
        const rows: Values[] = Array.isArray(value) ? value : [];
        return <div className="space-y-2">
          {rows.map((row, i) => <div key={i} className="rounded-xl border bg-slate-50 p-3">
            <div className="flex items-center justify-between"><span className="text-xs font-medium text-slate-600">Dòng {i + 1}</span>
              <Button type="button" size="icon" variant="ghost" aria-label={'Xóa dòng ' + (i + 1)} onClick={() => change(rows.filter((_, j) => i !== j))}><Trash2 size={15} /></Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">{field.children?.map(child => <FieldInput key={child.key} field={child}
              value={row[child.key]} change={v => change(rows.map((r, j) => j === i ? { ...r, [child.key]: v } : r))} />)}</div>
          </div>)}
          <Button type="button" variant="outline" size="sm" disabled={rows.length >= (field.maxRows ?? 100)}
            onClick={() => change([...rows, {}])}><Plus size={15} />Thêm dòng</Button>
        </div>;
      }
      default: return <Input aria-label={field.label} value={text} placeholder={['MONEY', 'DECIMAL'].includes(field.type) ? 'Ví dụ 1250.25' : undefined} inputMode={field.type === 'TEXT' ? 'text' : 'decimal'}
        onChange={e => change(!e.target.value ? null : field.type === 'INTEGER' && /^-?\d+$/.test(e.target.value) && Number.isSafeInteger(Number(e.target.value)) ? Number(e.target.value) : e.target.value)} />;
    }
  };
  return <Labelled label={title}>{control()}</Labelled>;
}
