import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import type { ReactNode } from 'react';

export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0 space-y-1.5"><span className="block text-sm font-medium text-slate-700">{label}</span>{children}</div>;
}

export function Picker({ label, value, items, change, disabled, placeholder }: {
  label: string; value?: string; items: Record<string, string>; change: (value: string) => void;
  disabled?: boolean; placeholder?: string;
}) {
  return <Select value={value ?? ''} onValueChange={change} disabled={disabled || !Object.keys(items).length}>
    <SelectTrigger aria-label={label} className="min-w-0 max-w-full bg-white [&>span]:truncate"><SelectValue placeholder={placeholder ?? label} /></SelectTrigger>
    <SelectContent>{Object.entries(items).map(([key, title]) => <SelectItem value={key} key={key}>{title}</SelectItem>)}</SelectContent>
  </Select>;
}

export function Check({ label, value, change, disabled }: {
  label: string; value?: boolean; change: (value: boolean) => void; disabled?: boolean;
}) {
  return <label className="flex min-h-8 min-w-0 items-center gap-2 text-sm text-slate-700">
    <input type="checkbox" className="h-4 w-4 shrink-0 rounded border-slate-300 accent-blue-600" checked={!!value} onChange={e => change(e.target.checked)} disabled={disabled} aria-label={label} />
    <span className="break-words">{label}</span>
  </label>;
}
