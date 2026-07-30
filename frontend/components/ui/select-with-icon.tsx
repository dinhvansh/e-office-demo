import { cn } from '@/lib/utils';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface Option {
  value: string | number;
  label: string;
  icon?: string;
}

interface SelectWithIconProps {
  options: Option[];
  value: string | number | null;
  onChange: (value: string | number) => void;
  placeholder?: string;
  className?: string;
}

export function SelectWithIcon({
  options,
  value,
  onChange,
  placeholder = 'Chọn...',
  className,
}: SelectWithIconProps) {
  return (
    <Select
      value={value === null ? '' : String(value)}
      onValueChange={(nextValue) => {
        const option = options.find((item) => String(item.value) === nextValue);
        if (option) onChange(option.value);
      }}
    >
      <SelectTrigger className={cn('w-full', className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={String(option.value)} value={String(option.value)}>
            <span className="flex items-center gap-2">
              {option.icon && <span aria-hidden="true">{option.icon}</span>}
              <span>{option.label}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
