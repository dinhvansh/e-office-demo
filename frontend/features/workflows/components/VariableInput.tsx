import { useRef, useState } from 'react';
import { Braces, ChevronDown, Globe, UserRound, FileText, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { insertVariable, type Variable } from '../model/previewVariables';

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd');

function sample(value: unknown) {
  if (value === undefined) return 'Chưa nhập';
  if (Array.isArray(value)) return value.length + ' phần tử';
  if (value && typeof value === 'object') return Object.keys(value).length + ' trường';
  if (typeof value === 'number') return value.toLocaleString('vi-VN');
  return String(value);
}

export function VariableInput({ label, value, onChange, variables, json = false, singleLine = false }: {
  label: string; value: string; onChange: (value: string) => void; variables: Variable[]; json?: boolean; singleLine?: boolean;
}) {
  const field = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const [open, setOpen] = useState(false);
  const cursor = useRef<number | null>(null);
  const groups = new Map<string, Variable[]>();
  for (const v of variables) {
    if (!groups.has(v.group)) groups.set(v.group, []);
    groups.get(v.group)!.push(v);
  }

  function insert(key: string) {
    const input = field.current;
    if (!input) return;
    const next = insertVariable(value, input.selectionStart ?? value.length, input.selectionEnd ?? value.length, key, json);
    cursor.current = next.cursor;
    onChange(next.value);
    setOpen(false);
  }

  return <div className="min-w-0 space-y-1">
    <span className="text-sm font-medium">{label}</span>
    {singleLine
      ? <Input aria-label={label} ref={el => { field.current = el; }} value={value} onChange={e => onChange(e.target.value)} />
      : <Textarea aria-label={label} ref={el => { field.current = el; }} className={json ? 'min-h-24 font-mono text-xs' : 'min-h-20'}
          placeholder={json ? 'Nhập JSON hoặc chọn một biến bên dưới' : 'Soạn nội dung thư'}
          value={value} onChange={e => onChange(e.target.value)} />}
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" role="combobox" aria-expanded={open} aria-label={'Chèn dữ liệu vào ' + label}
          variant="outline" className="h-9 w-full justify-start gap-2 border-slate-300 bg-slate-50 px-3 text-sm font-normal text-slate-700">
          <Braces className="h-4 w-4 text-blue-600" />Chọn biến từ bước trước<ChevronDown className="ml-auto h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent portalled={false} align="start" collisionPadding={10} className="z-[60] w-[var(--radix-popover-trigger-width)] overflow-hidden rounded-xl bg-white p-0 shadow-lg"
        onCloseAutoFocus={event => {
          if (cursor.current === null) return;
          event.preventDefault();
          field.current?.focus();
          field.current?.setSelectionRange(cursor.current, cursor.current);
          cursor.current = null;
        }}>
        <Command label="Chọn biến" filter={(_, query, keywords) => normalize((keywords ?? []).join(' ')).includes(normalize(query.trim())) ? 1 : 0}>
          <CommandInput aria-label="Tìm dữ liệu" placeholder="Tìm theo bước hoặc tên trường…" />
          <CommandList aria-label="Biến theo bước" className="max-h-[min(320px,calc(var(--radix-popover-content-available-height)-48px))] overscroll-contain">
            <CommandEmpty>Không tìm thấy biến phù hợp.</CommandEmpty>
            {[...groups].reverse().sort((a, b) => Number(b[1][0].key.startsWith('api.')) - Number(a[1][0].key.startsWith('api.'))).map(([name, entries]) => {
              const key = entries[0].key;
              const Icon = key.startsWith('api.') ? Globe : key.startsWith('steps.') ? CheckCircle2 : key.startsWith('creator.') ? UserRound : FileText;
              return <CommandGroup key={name} value={name} heading={<span className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                <Icon size={14} className="shrink-0" /><span className="truncate" title={name}>{name}</span>
              </span>} className="border-b border-slate-100 p-1 last:border-0">
                {entries.map(v => {
                  const short = v.label.replace(/^Phản hồi › /, '');
                  const text = sample(v.value);
                  return <CommandItem key={v.key} value={v.key} keywords={[v.group, v.label, v.key]}
                    onSelect={() => insert(v.key)} disabled={v.value === undefined}
                    className="min-h-9 cursor-pointer justify-between rounded-md pl-8 data-[selected=true]:bg-blue-50">
                    <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">{short}</span>
                    <span className="max-w-[42%] truncate text-xs text-slate-500" title={text}>{text}</span>
                  </CommandItem>;
                })}
              </CommandGroup>;
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  </div>;
}
