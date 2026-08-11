'use client';

import { Check, ChevronsUpDown } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export type DepartmentMultiSelectOption = {
  id: number;
  name: string;
  code?: string | null;
};

export function DepartmentMultiSelect({
  departments,
  values,
  onChange,
  disabled = false,
}: {
  departments: DepartmentMultiSelectOption[];
  values: number[];
  onChange: (values: number[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selectedDepartments = departments.filter((department) => values.includes(department.id));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="h-11 w-full justify-between px-3 font-normal"
        >
          <span className={cn('truncate', selectedDepartments.length === 0 && 'text-muted-foreground')}>
            {selectedDepartments.length === 0
              ? 'Chọn phòng ban...'
              : `Đã chọn ${selectedDepartments.length} phòng ban`}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start" portalled={false}>
        <Command>
          <CommandInput placeholder="Tìm phòng ban..." />
          <CommandEmpty>Không tìm thấy phòng ban phù hợp.</CommandEmpty>
          <CommandGroup className="max-h-64 overflow-y-auto p-1">
            {departments.map((department) => (
              <CommandItem
                key={department.id}
                value={`${department.name} ${department.code || ''}`}
                onSelect={() => onChange(
                  values.includes(department.id)
                    ? values.filter((id) => id !== department.id)
                    : [...values, department.id],
                )}
                className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2.5"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {department.name}{department.code ? ` (${department.code})` : ''}
                </span>
                <Check className={cn('h-4 w-4 text-primary', values.includes(department.id) ? 'opacity-100' : 'opacity-0')} />
              </CommandItem>
            ))}
          </CommandGroup>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
