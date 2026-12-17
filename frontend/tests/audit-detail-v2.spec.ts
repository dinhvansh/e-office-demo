import { expect, test, type Page } from '@playwright/test';

const user = { id: 7, full_name: 'Nguyễn An', email: 'an@example.test', role: 'user' };
const logs = ['workflow.approval.approved', 'sign.external_signed', 'document.viewed', 'authz.document.read.allowed'].map((event, index) => ({
  id: index + 1, document_id: 81, event, created_at: '2026-12-15T02:15:20Z', user, user_id: user.id,
  metadata: index ? {} : { comment: 'Đã đối chiếu hồ sơ', private_value: 'never-display-this' }, ua: 'Chrome/100', ip: '192.0.2.1',
}));
const summary = {
  totalViews: 1, totalDownloads: 0, totalSignedViews: 0, totalSignedDownloads: 0, totalAttachmentDownloads: 0,
  viewers: [{ ...user, user_id: user.id, views: 1, downloads: 0, signedViews: 0, signedDownloads: 0, attachmentDownloads: 0, lastActivityAt: logs[0].created_at }],
};

async function setup(page: Page, locale = 'vi') {
  await page.addInitScript(({ user, locale }) => {
    localStorage.setItem('esign.locale', locale);
    localStorage.setItem('esign.auth', JSON.stringify({ tokens: { accessToken: 'audit-fixture' }, tenant: { id: 2, name: 'Văn phòng' }, user, permissions: ['documents:read'] }));
  }, { user, locale });
  const state = { status: 200, logs, calls: [] as string[] };
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/roles/my-permissions')) return route.fulfill({ json: { data: [{ resource: 'documents', action: 'read' }] } });
    if (!path.includes('/audit/')) return route.fulfill({ json: { count: 0, notifications: [] } });
    state.calls.push(route.request().method() + ' ' + path);
    return route.fulfill({ status: state.status, json: state.status === 200 ? { success: true, data: { logs: state.logs, summary } } : { success: false, error: 'private-debug-message' } });
  });
  return state;
}

test('owner can inspect, filter and navigate document history without a global grant', async ({ page }) => {
  const state = await setup(page);
  await page.goto('/audit/81');
  await expect(page.getByText('Đã đối chiếu hồ sơ')).toBeVisible();
  await expect(page.getByText('authz.document.read.allowed')).toHaveCount(0);
  await expect(page.getByText('never-display-this')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Quay lại tài liệu' })).toHaveAttribute('href', '/documents/81/flow');
  for (const [width, height] of [[360, 800], [390, 844], [430, 932], [768, 1024], [1024, 768], [1366, 768], [1648, 928], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (width === 390 || width === 1366) await page.screenshot({ path: 'test-results/audit-detail-' + width + '.png', animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
  }
  await page.getByText('Thống kê theo người dùng', { exact: false }).click();
  await expect(page.getByText(/Lần cuối ·/)).toBeVisible();
  const select = page.getByRole('combobox', { name: 'Loại hoạt động' });
  await select.click();
  await page.getByRole('option', { name: /Log kỹ thuật/ }).click();
  await expect(page.getByText('authz.document.read.allowed')).toBeVisible();
  await expect(page.getByText('Đã đối chiếu hồ sơ')).toHaveCount(0);
  const input = page.getByRole('textbox', { name: /Tìm người/ });
  await input.fill('not-a-match');
  await expect(page.getByText('Không có hoạt động phù hợp')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
  await expect(input).toBeFocused();
  await input.fill('đối chiếu');
  await expect(page.getByText('Đã đối chiếu hồ sơ')).toBeVisible();
  await expect(page.getByText('Người ký bên ngoài đã ký')).toHaveCount(0);
  expect(state.calls).toEqual(['GET /api/v1/audit/81']);
});

test('failed reads have no fake counts, retry works and access revocation removes prior evidence', async ({ page }) => {
  const state = await setup(page, 'en');
  state.status = 500;
  await page.goto('/audit/81');
  await expect(page.getByText('Could not load document history.')).toBeVisible();
  await expect(page.getByText('Views', { exact: true })).toHaveCount(0);
  await expect(page.getByText('private-debug-message')).toHaveCount(0);
  state.status = 200;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Document approved')).toBeVisible();
  state.status = 403;
  await page.getByRole('button', { name: 'Refresh history' }).click();
  await expect(page.getByText(/access was denied/)).toBeVisible();
  await expect(page.getByText('Document approved')).toHaveCount(0);
  await expect(page.getByText('private-debug-message')).toHaveCount(0);
});

test('invalid identifiers are not requested and empty responses stay distinct', async ({ page }) => {
  const state = await setup(page);
  await page.goto('/audit/invalid');
  await expect(page.getByText('Mã tài liệu không hợp lệ.')).toBeVisible();
  expect(state.calls).toEqual([]);
  state.logs = [];
  await page.goto('/audit/81');
  await expect(page.getByText('Chưa có hoạt động', { exact: true })).toBeVisible();
});
