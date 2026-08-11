import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

test('document intake uses the shared date picker for validity dates', () => {
  const page = fs.readFileSync(
    path.join(process.cwd(), 'app/(dashboard)/documents/page.tsx'),
    'utf8',
  );

  expect(page).toContain('import { DatePicker } from "@/components/ui/date-picker"');
  expect(page).toContain('<DatePicker id="effective-date"');
  expect(page).toContain('<DatePicker id="expiration-date"');
  expect(page).toContain('min={effectiveDate || undefined}');
  expect(page).not.toContain('id="effective-date" type="date"');
  expect(page).not.toContain('id="expiration-date" type="date"');
});
