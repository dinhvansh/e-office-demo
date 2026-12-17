import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

test('internal signing polling keeps the current PDF viewer mounted until the artifact changes', () => {
  const page = fs.readFileSync(
    path.join(process.cwd(), 'app/(dashboard)/sign-requests/[id]/internal-sign/page.tsx'),
    'utf8',
  );

  expect(page).toContain('const pdfSourceKeyRef = useRef<string | null>(null)');
  expect(page).toContain('if (pdfSourceKeyRef.current === pdfSourceKey) return;');
  expect(page).toContain('pdfSourceKeyRef.current = pdfSourceKey');
  expect(page).toContain('const previousUrl = pdfUrlRef.current');
  expect(page).toContain('if (previousUrl) URL.revokeObjectURL(previousUrl)');
  expect(page).not.toContain('[data, fetchJson, pdfUrl, router, signRequestId, tokens, user]');
});
