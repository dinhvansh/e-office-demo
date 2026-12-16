import { expect, test, type Page } from '@playwright/test';

async function setup(page: Page, read = true) {
  const calls: string[] = [];
  await page.addInitScript(allowed => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'workspace-test' }, tenant: { id: 1, name: 'Văn phòng' },
    user: { id: 4, role: 'user', full_name: 'Nguyễn An', email: 'an@example.test' },
    permissions: allowed ? ['documents:create', 'documents:read'] : ['documents:create'],
  })), read);
  const row = { id: 8, status: 'DRAFT', document_type: { name: 'Đề nghị thanh toán', code: 'PAY' },
    revision_no: 1, release: { version_no: 1 }, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' };
  const note = { id: 4, title: 'Kiểm tra hồ sơ', type: 'approval_request', link: '/admin', is_read: true, created_at: row.created_at };
  await page.route('**/api/v1/**', route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    calls.push(route.request().method() + ' ' + path + url.search);
    const reply = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path === '/dynamic-form-capabilities') return reply({ dynamic_forms: true });
    if (path === '/notifications/unread-count') return reply({ count: 15 });
    if (path === '/notifications') return reply({ notifications: [note], page: 1, totalPages: 1 });
    if (path === '/notifications/4/read') return reply({ destination: null, unavailable: true });
    if (path === '/form-instances/mine') return reply({ items: [row], total: 1, page: 1, totalPages: 1 });
    if (path === '/form-instances/mine/8') return reply({ ...row, generation_runs: [] });
    if (path === '/form-instances/8') return reply({
      ...row, lock_version: 1, user_input_json: { reason: 'Công tác' }, computed_json: {},
      form_schema_version: { compiled_schema_json: { definition: { sections: [
        { id: 'general', title: 'Thông tin', columns: 1, fields: [{ key: 'reason', type: 'TEXT', label: 'Lý do' }] },
      ] } } },
    });
    if (path === '/documents') return reply({ documents: [{ id: 21, document_number: 'TC-21', title: 'Thanh toán công tác phí' }] });
    return reply([]);
  });
  await page.goto('/notifications');
  await expect(page.locator('article').first()).toBeVisible();
  return calls;
}

test('workspace search returns scoped metadata, keeps keyboard focus and opens a record', async ({ page }) => {
  const calls = await setup(page);
  const trigger = page.getByRole('button', { name: /Tìm màn hình/ });
  await trigger.click();
  const input = page.getByRole('dialog').getByRole('combobox');
  await input.fill('thanh toán');
  await expect(page.getByRole('option', { name: /TC-21/ })).toBeVisible();
  const record = page.getByRole('option', { name: /Đề nghị thanh toán/ });
  await expect(record).toBeVisible();
  expect(calls.some(call => call.includes('/documents?projection=workspace&search='))).toBeTruthy();
  for (const width of [1366, 390, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    await expect(record).toBeInViewport();
    const title = await page.getByRole('dialog').getByRole('heading').boundingBox();
    const close = await page.getByRole('dialog').getByRole('button').last().boundingBox();
    expect(title!.x + title!.width - 48).toBeLessThanOrEqual(close!.x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    if (process.env.WORKSPACE_EVIDENCE && width !== 320) await page.screenshot({ path: process.env.WORKSPACE_EVIDENCE + '/w3b-search-' + width + '.png' });
  }
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Control+k');
  await input.fill('thanh toán');
  await record.click();
  await expect(page).toHaveURL(/\/requests\/8$/);
});

test('no document read permission means no document search', async ({ page }) => {
  const calls = await setup(page, false);
  await page.keyboard.press('Control+k');
  await page.getByRole('dialog').getByRole('combobox').fill('PAY');
  await expect(page.getByRole('option', { name: /Đề nghị thanh toán/ })).toBeVisible();
  expect(calls.some(call => call.includes('/documents?'))).toBeFalsy();
});

test('bell and history recheck even read notifications and ignore stale links', async ({ page }) => {
  const calls = await setup(page);
  const bell = page.getByRole('button', { name: 'Mở thông báo' });
  await bell.click();
  await page.locator('#notification-dropdown').getByRole('button', { name: /Kiểm tra hồ sơ/ }).click();
  await expect(page.getByText(/Nội dung không còn khả dụng/).first()).toBeVisible();
  await expect(bell).toContainText('9+');
  await page.keyboard.press('Escape');
  await expect(bell).toBeFocused();
  await page.locator('article').getByText('Kiểm tra hồ sơ').click();
  await expect.poll(() => calls.filter(c => c === 'PATCH /notifications/4/read?open=true').length).toBe(2);
  await expect(page).toHaveURL(/\/notifications$/);
});

test('allowed notification uses the server destination and closes the bell', async ({ page }) => {
  await setup(page);
  await page.route('**/notifications/4/read?open=true', route => route.fulfill({
    json: { success: true, destination: '/requests/drafts/8', unavailable: false },
  }));
  const bell = page.getByRole('button', { name: 'Mở thông báo' });
  await bell.click();
  await page.locator('#notification-dropdown').getByRole('button', { name: /Kiểm tra hồ sơ/ }).click();
  await expect(page).toHaveURL(/\/requests\/drafts\/8$/);
  await expect(page.getByRole('textbox', { name: /Lý do/ })).toHaveValue('Công tác');
  await expect(bell).toHaveAttribute('aria-expanded', 'false');
});

test('M2.10 English notification panel supports keyboard dismissal and a short viewport', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('esign.locale', 'en'));
  await page.setViewportSize({ width: 390, height: 568 });
  await setup(page);
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
  const bell = page.getByRole('button', { name: 'Open notifications' });
  await bell.press('Enter');
  const panel = page.getByRole('region', { name: 'Notifications', exact: true });
  const footer = panel.getByRole('link', { name: 'View all notifications' });
  await expect(footer).toBeInViewport();
  await page.keyboard.press('Tab');
  await expect(panel.getByRole('button', { name: 'Mark all as read' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(panel.getByRole('button', { name: 'Read: Kiểm tra hồ sơ' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(bell).toBeFocused();
  await expect(page.getByRole('button', { name: 'Delete notification' })).toBeVisible();
});
