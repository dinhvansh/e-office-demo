import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

function sourceFiles(root: string): string[] {
  return fs.readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const item = path.join(root, entry.name);
    if (entry.isDirectory()) return sourceFiles(item);
    return /\.(tsx|jsx)$/.test(entry.name) ? [item] : [];
  });
}

test('product UI does not use browser-native date or time pickers', () => {
  const roots = ['app', 'components'].map((folder) => path.join(process.cwd(), folder));
  const nativeControl = /type\s*=\s*["'](?:date|datetime-local|time)["']/;
  const violations = roots
    .flatMap(sourceFiles)
    .filter((file) => nativeControl.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(process.cwd(), file));

  expect(violations).toEqual([]);
});

test('Dynamic Form uses shared date controls and keeps canonical values', () => {
  const renderer = fs.readFileSync(path.join(process.cwd(), 'components/dynamic-forms/dynamic-form-renderer.tsx'), 'utf8');
  expect(renderer).toContain("field.type === 'DATE'");
  expect(renderer).toContain('<DatePicker');
  expect(renderer).toContain("field.type === 'DATETIME'");
  expect(renderer).toContain('<DateTimePicker');
  expect(renderer).not.toContain('datetime-local');
});
