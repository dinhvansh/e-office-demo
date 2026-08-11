import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('completed sign request runs document actions directly from the shared overflow menu', () => {
  const source = fs.readFileSync(
    path.join(process.cwd(), 'app', '(dashboard)', 'sign-requests', '[id]', 'page.tsx'),
    'utf8',
  );

  expect(source).toContain('request.status === "completed"');
  expect(source).toContain('aria-label="Thêm thao tác"');
  expect(source).not.toContain('router.push(`/documents/${request.document.id}/flow`)');
  expect(source).not.toContain('Xem chi tiết tài liệu');
  expect(source).toContain('<DocumentDownloadMenu');
  expect(source).toContain('itemsOnly');
});
