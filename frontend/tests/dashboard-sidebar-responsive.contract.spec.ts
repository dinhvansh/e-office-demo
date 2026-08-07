import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

test('expanded dashboard sidebar is visible at desktop xl widths', () => {
  const layout = fs.readFileSync(
    path.join(process.cwd(), 'app/(dashboard)/layout.tsx'),
    'utf8',
  );

  expect(layout).toContain('xl:grid-cols-[280px_1fr]');
  expect(layout).toContain('md:hidden xl:block');
  expect(layout).not.toContain('2xl:grid-cols-[280px_1fr]');
});
