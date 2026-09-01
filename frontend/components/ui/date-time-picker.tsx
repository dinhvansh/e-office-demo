'use client';

import { DatePicker } from '@/components/ui/date-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

const HOURS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'));

function parseValue(value?: string) {
  const match = value?.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?/);
  return {
    date: match?.[1] ?? '',
    hour: match?.[2] ?? '00',
    minute: match?.[3] ?? '00',
  };
}

export interface DateTimePickerProps {
  value?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

export function DateTimePicker({
  value,
  onChange,
  disabled = false,
  className,
  id,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
}: DateTimePickerProps) {
  const parsed = parseValue(value);
  const emit = (date: string, hour = parsed.hour, minute = parsed.minute) => {
    onChange(date ? `${date}T${hour}:${minute}` : '');
  };

  return (
    <div className={cn('grid grid-cols-[minmax(0,1fr)_4.75rem_auto_4.75rem] items-center gap-2', className)}>
      <DatePicker
        id={id}
        value={parsed.date}
        onChange={(date) => emit(date)}
        disabled={disabled}
        placeholder="Chọn ngày"
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
      />
      <Select value={parsed.hour} disabled={disabled || !parsed.date} onValueChange={(hour) => emit(parsed.date, hour)}>
        <SelectTrigger aria-label="Giờ" aria-invalid={ariaInvalid}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>{HOURS.map((hour) => <SelectItem key={hour} value={hour}>{hour}</SelectItem>)}</SelectContent>
      </Select>
      <span aria-hidden="true" className="text-center font-semibold text-slate-500">:</span>
      <Select value={parsed.minute} disabled={disabled || !parsed.date} onValueChange={(minute) => emit(parsed.date, parsed.hour, minute)}>
        <SelectTrigger aria-label="Phút" aria-invalid={ariaInvalid}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>{MINUTES.map((minute) => <SelectItem key={minute} value={minute}>{minute}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}
