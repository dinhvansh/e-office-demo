import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

test('text and date dialogs are rendered outside transformed PDF field overlays', () => {
  const viewer = fs.readFileSync(
    path.join(process.cwd(), 'components/pdf/PDFSigningViewer.tsx'),
    'utf8',
  );

  const overlayEnd = viewer.indexOf('      {activeValueField ? (');
  const dialogDefinition = viewer.indexOf('function FieldValueDialog');
  const fieldMap = viewer.indexOf('{pageFields.map((field) =>');

  expect(dialogDefinition).toBeGreaterThan(-1);
  expect(fieldMap).toBeGreaterThan(-1);
  expect(overlayEnd).toBeGreaterThan(fieldMap);
  expect(viewer).toContain('className="fixed inset-0 z-[100]');
  expect(viewer).not.toContain("{isActive && field.type !== 'signature' && field.type !== 'checkbox' ? (");
});
