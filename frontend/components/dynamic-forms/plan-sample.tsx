import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Field } from './plan-model';

type Values = Record<string, unknown>;
function object(value: unknown): value is Values {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readSample(sample: string): Values | null {
  try {
    const parsed: unknown = JSON.parse(sample);
    return object(parsed) && object(parsed.user_input) ? parsed : null;
  } catch { return null; }
}

export function PlanSample({ fields, sample, disabled, onChange }: {
  fields: Field[]; sample: string; disabled: boolean; onChange: (value: string) => void;
}) {
  const [advanced, setAdvanced] = useState(false);
  const data = readSample(sample);
  const simple = fields.filter(field => !field.sensitive && !field.key.includes('[]') &&
    ['NUMBER', 'MONEY', 'BOOLEAN', 'TEXT', 'LONG_TEXT', 'CHOICE'].includes(field.type));
  const raw = <Textarea className="min-h-40 font-mono text-xs" value={sample} disabled={disabled}
    aria-label="Dữ liệu mẫu" onChange={event => onChange(event.target.value)} />;
  if (!simple.length) return raw;
  return <>
    {data && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {simple.map(field => {
        const parts = field.key.split('.');
        const zone = ['system', 'creator', 'document'].includes(parts[0]) ? 'system_context' : field.computed ? 'computed' : 'user_input';
        const path = [zone, ...parts];
        const value = path.reduce<unknown>((v, k) => object(v) && Object.hasOwn(v, k) ? v[k] : undefined, data);
        const change = (next: unknown) => {
          const copy = structuredClone(data);
          let target = copy;
          for (const part of path.slice(0, -1)) {
            if (['__proto__', 'constructor', 'prototype'].includes(part)) return;
            if (!Object.hasOwn(target, part) || !object(target[part])) target[part] = {};
            target = target[part] as Values;
          }
          const key = parts[parts.length - 1];
          if (next === undefined) delete target[key];
          else target[key] = next;
          onChange(JSON.stringify(copy, null, 2));
        };
        const numeric = ['NUMBER', 'MONEY'].includes(field.type);
        const label = field.label || field.key;
        return <div key={field.key} className="min-w-0 space-y-1 text-sm">
          <span className="block font-medium [overflow-wrap:anywhere]">{label}</span>
          {field.type === 'BOOLEAN'
            ? <Select disabled={disabled} value={String(value ?? 'unset')} onValueChange={v => change(v === 'unset' ? undefined : v === 'true')}>
                <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="unset">Chưa nhập</SelectItem><SelectItem value="true">Có</SelectItem><SelectItem value="false">Không</SelectItem></SelectContent>
              </Select>
            : <Input aria-label={label} type={numeric ? 'number' : 'text'} disabled={disabled} value={String(value ?? '')}
                onChange={e => change(e.target.value === '' ? undefined : numeric ? e.target.valueAsNumber : e.target.value)} />}
        </div>;
      })}
    </div>}
    <details open={advanced || !data} onToggle={event => setAdvanced(event.currentTarget.open)}>
      <summary className="cursor-pointer py-2 text-sm font-medium text-blue-700">Dữ liệu nâng cao (JSON)</summary>
      {raw}
    </details>
  </>;
}
