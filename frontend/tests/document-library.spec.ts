import { expect, test, type Page } from '@playwright/test';

async function library(page: Page, create = false) {
  await page.addInitScript(create => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'library-test' }, tenant: { id: 1, name: 'Văn phòng' },
    user: { id: 4, role: 'user', full_name: 'Nguyễn An', email: 'an@example.test' },
    permissions: create ? ['documents:create', 'documents:read'] : ['documents:read'],
  })), create);
  const base = { status: 'active', document_type: 'Quy chế', revision_no: 2, created_at: '2026-12-01T00:00:00Z' };
  const docs = [
    { ...base, id: 11, document_number: 'QC-11', original_file_name: 'Quy chế làm việc.pdf', can_download: true },
    { ...base, id: 12, document_number: 'QC-12', original_file_name: 'Quy chế tài chính.pdf', can_download: false },
    { ...base, id: 13, document_number: 'QC-13', original_file_name: 'Quy chế đào tạo.pdf', can_download: undefined },
    { ...base, id: 14, document_number: 'QC-14', original_file_name: 'Quy chế thi đua.pdf', can_download: true,
      status: 'completed', signed_file_path: 'signed.pdf' },
  ];
  const downloads: string[] = [];
  let revoked = false;
  await page.route('**/api/v1/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const reply = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path === '/documents' && request.method() === 'POST') return reply({ document: docs[0] });
    if (path === '/documents') return reply({ documents: docs, pagination: { total: 4, page: 1, totalPages: 1, limit: 10 } });
    if (path === '/document-types') return reply([{ id: 7, name: 'Quy chế', code: 'QC', is_active: true }]);
    if (path.endsWith('/download')) {
      downloads.push(path);
      if (revoked) return route.fulfill({ status: 403, json: { error: 'private-policy-detail' } });
      return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4' });
    }
    return reply([]);
  });
  await page.goto('/documents');
  await expect(page.getByText('QC-11', { exact: false }).filter({ visible: true }).first()).toBeVisible();
  return { downloads, revoke: () => { revoked = true; docs[0].can_download = false; } };
}

test('read-only library respects per-file decisions across widths and keyboard activation', async ({ page }) => {
  const state = await library(page);
  await expect(page.locator('#file-upload-input')).toHaveCount(0);
  const buttons = page.getByRole('button', { name: 'Tải xuống', exact: true });
  for (const [width, height] of [[1366,768],[768,1024],[390,844],[360,800],[430,932],[1024,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect(buttons).toHaveCount(2);
    await expect(buttons.first()).toBeInViewport();
    await expect(page.getByText('4 tài liệu', { exact: true })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Xem', exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await page.screenshot({ animations: 'disabled', style: 'nextjs-portal { visibility:hidden }',
      path: 'test-results/request-picker-library-' + width + '.png' });
    if (width === 390 || width === 1366) {
      const type = page.getByRole('combobox', { name: 'Lọc loại văn bản' });
      await type.click();
      await expect(page.getByRole('listbox')).toBeInViewport({ ratio: 0.98 });
      await page.keyboard.press('Escape');
      await expect(type).toBeFocused();
    }
    const index = width === 390 ? 1 : 0;
    const saved = page.waitForEvent('download');
    await buttons.nth(index).press('Enter');
    expect((await saved).suggestedFilename()).toBe(index ? 'Quy chế thi đua.pdf' : 'Quy chế làm việc.pdf');
    expect(state.downloads.at(-1)).toBe(index ? '/documents/14/download' : '/documents/11/download');
    await expect(page).toHaveURL(/\/documents$/);
  }
  const search = page.getByRole('textbox', { name: 'Tìm tài liệu' });
  const requested = page.waitForRequest(r => new URL(r.url()).searchParams.get('search') === 'Quy chế & mẫu');
  await search.fill('Quy chế & mẫu');
  expect(new URL((await requested).url()).searchParams.get('current_only')).toBe('true');
  await page.getByRole('combobox', { name: 'Lọc loại văn bản' }).click();
  const filtered = page.waitForRequest(r => new URL(r.url()).searchParams.get('document_type_id') === '7');
  await page.getByRole('option', { name: 'Quy chế', exact: true }).click();
  expect(new URL((await filtered).url()).searchParams.get('page')).toBe('1');
  await page.getByRole('button', { name: 'Đặt lại bộ lọc' }).click();
  await expect(search).toHaveValue('');
  state.revoke();
  await buttons.first().click();
  await expect(page.getByText('Không thể tải tệp. Hãy kiểm tra quyền truy cập và thử lại.').first()).toBeVisible();
  await expect(page.getByText('private-policy-detail')).toHaveCount(0);
  await expect(buttons).toHaveCount(1);
});

test('phone creator can upload from the library without a catalog link', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await library(page, true);
  await expect(page.getByRole('button', { name: 'Tải file lên', exact: true })).toBeVisible();
  const file = page.locator('#file-upload-input');
  await file.setInputFiles({ name: 'empty.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) });
  await expect(page.getByText('Chọn tệp PDF không rỗng.').first()).toBeVisible();
  await file.setInputFiles({ name: 'new.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await page.getByRole('combobox').filter({ hasText: 'Chọn loại văn bản' }).first().click();
  await page.getByRole('option', { name: /Quy chế/ }).first().click();
  const posted = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/documents'));
  await page.getByRole('button', { name: 'Tải tài liệu', exact: true }).click();
  expect((await posted).postDataJSON()).toMatchObject({
    file_name: 'new.pdf', document_type_id: 7, file_base64: Buffer.from('%PDF-1.4').toString('base64'),
  });
  await expect(page.getByText('new.pdf')).toHaveCount(0);
});

test('library opens from a mobile row and a keyboard-focused desktop row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await library(page);
  await page.route('**/api/v1/documents/*/flow', route => route.fulfill({ status: 404, json: {} }));
  await page.getByRole('row').filter({ hasText: 'QC-12' }).getByText('Không thời hạn').click();
  await expect(page).toHaveURL(/\/documents\/12\/flow$/, { timeout: 25000 });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/documents');
  const title = page.getByRole('link', { name: 'Quy chế làm việc.pdf', exact: true });
  await expect(title).toHaveAttribute('href', '/documents/11/flow');
  await title.press('Enter');
  await expect(page).toHaveURL(/\/documents\/11\/flow$/, { timeout: 25000 });
});
