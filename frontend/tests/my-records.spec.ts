import { expect, test, type Page } from '@playwright/test';

const base = {
  lock_version: 3, revision_no: 1, created_at: '2026-12-01T02:00:00Z', updated_at: '2026-12-02T04:30:00Z',
  release: { version_no: 3 }, document_type: { code: 'PAY', name: 'Đề nghị thanh toán' },
};
const rows = [
  { ...base, id: 8, status: 'DRAFT' }, { ...base, id: 9, status: 'MATERIALIZED' },
  { ...base, id: 10, status: 'CANCELLED' }, { ...base, id: 11, status: 'READY' },
];

async function setup(page: Page, read = true) {
  const calls: string[] = [];
  let changed = false;
  await page.addInitScript(canRead => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'records-test' }, tenant: { id: 1, name: 'Văn phòng' },
    user: { id: 4, role: 'user', full_name: 'Nguyễn An', email: 'an@example.test' },
    permissions: canRead ? ['documents:create', 'documents:read'] : ['documents:create'],
  })), read);
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    calls.push(route.request().method() + ' ' + path + url.search);
    const reply = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (path === '/notifications/unread-count') return reply({ count: 0 });
    if (path === '/dynamic-form-capabilities') return reply({ dynamic_forms: true });
    if (path === '/form-instances/mine') {
      const items = url.searchParams.get('q') === 'none' ? [] :
        url.searchParams.get('view') === 'drafts' ? [rows[0]] : rows;
      return reply({ items, total: items.length, page: 1, totalPages: 1 });
    }
    if (path === '/form-instances/mine/11') return reply({ ...rows[3], status: 'MATERIALIZED', document_id: 62, generation_runs: [] });
    if (path === '/form-instances/mine/9') return reply({
      ...rows[1], document_id: 62, materialized_at: rows[1].updated_at,
      generation_runs: [{ id: 14, purpose: 'OFFICIAL', status: 'READY', output_page_count: 3, created_at: '2026-12-02T03:00:00Z' }],
    });
    if (path === '/documents/62/flow') return reply({ document: { id: 62, created_at: base.created_at }, steps: [] });
    if (path === '/form-instances/8/data') {
      expect(route.request().postDataJSON()).toEqual({ expected_lock_version: 1, user_input: { reason: 'Chưa lưu' } });
      changed = true;
      return route.fulfill({ status: 409, json: { success: false, error: { message: 'internal diagnostic' } } });
    }
    if (path === '/form-instances/11/materialize') return reply({ id: 62 });
    if (['/form-instances/8', '/form-instances/9', '/form-instances/11'].includes(path)) return reply({
      ...rows.find(row => path === '/form-instances/' + row.id), lock_version: changed ? 2 : 1,
      user_input_json: { reason: changed ? 'Bản mới' : 'Bản cũ' }, computed_json: {},
      form_schema_version: { compiled_schema_json: { definition: { sections: [
        { id: 'general', title: 'Thông tin', columns: 1, fields: [{ key: 'reason', type: 'TEXT', label: 'Lý do' }] },
      ] } } },
    });
    if (path.includes('/mine/999')) return route.fulfill({ status: 404, json: { success: false, error: { message: 'private metadata' } } });
    return reply([]);
  });
  return calls;
}

test('records retain filters across widths and expose a keyboard-reachable draft', async ({ page }) => {
  const calls = await setup(page);
  await page.goto('/requests');
  const list = page.getByRole('tablist', { name: 'Trạng thái hồ sơ' });
  await expect(page.getByText('4 hồ sơ')).toBeVisible();
  for (const width of [360, 390, 430, 768, 1366, 1648, 1920]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (process.env.RECORD_EVIDENCE && [390, 1366].includes(width)) {
      await page.screenshot({ animations: "disabled", path: process.env.RECORD_EVIDENCE + '/records-' + width + '.png' });
    }
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await list.getByText('Tất cả').press('End');
  const last = list.getByText('Đã đóng');
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 0.95 });
  await last.press('Home');
  await list.getByText('Tất cả').press('ArrowRight');
  await expect(page.getByText('1 hồ sơ')).toBeVisible();
  await page.getByRole('searchbox').fill('none');
  await page.getByRole('searchbox').press('Enter');
  await expect(page.getByText('Không có hồ sơ phù hợp.')).toBeVisible();
  expect(calls.some(call => call.includes('view=drafts') && call.includes('q=none'))).toBeTruthy();
  await page.getByRole('button', { name: 'Đặt lại' }).click();
  await page.getByRole('link', { name: 'Tiếp tục', exact: true }).click();
  await expect(page.getByLabel('Lý do')).toHaveValue('Bản cũ');
});

test('a stale draft keeps local input until confirmed reload', async ({ page }) => {
  const calls = await setup(page);
  await page.goto('/requests/drafts/8');
  const input = page.getByLabel('Lý do');
  await input.fill('Chưa lưu');
  await page.getByRole('button', { name: 'Hồ sơ của tôi', exact: true }).click();
  await page.getByRole('button', { name: 'Ở lại' }).click();
  await expect(input).toHaveValue('Chưa lưu');
  const save = page.getByRole('button', { name: 'Lưu bản nháp', exact: true });
  await save.click();
  await expect(input).toHaveValue('Chưa lưu');
  await expect(save).toBeDisabled();
  await expect(page.locator('body')).not.toContainText('internal diagnostic');
  const reload = page.getByRole('button', { name: 'Tải phiên bản mới' });
  await reload.click();
  await page.getByRole('button', { name: 'Giữ nội dung' }).click();
  await expect(input).toHaveValue('Chưa lưu');
  await reload.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Tải lại' }).click();
  await expect(input).toHaveValue('Bản mới');
  await expect(save).toBeEnabled();
  expect(calls.filter(call => call.startsWith('PUT '))).toHaveLength(1);
});

test('timeline delegates to authorized flow and keeps materialized fields immutable', async ({ page }) => {
  const calls = await setup(page);
  await page.goto('/requests/9');
  await expect(page.getByText('PDF chính thức · Đã tạo · 3 trang')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Xem tiến trình và tệp' })).toHaveAttribute('href', '/documents/62/flow');
  await expect.poll(() => calls.includes('GET /documents/62/flow')).toBe(true);
  if (process.env.RECORD_EVIDENCE) await page.screenshot({ animations: "disabled", path: process.env.RECORD_EVIDENCE + '/record-detail.png' });
  await page.getByRole('link', { name: 'Xem biểu mẫu và chứng từ' }).click();
  await expect(page.getByLabel('Lý do')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Lưu bản nháp' })).toHaveCount(0);
  expect(calls.some(call => /^(POST|PUT|DELETE)/.test(call))).toBe(false);
});

test('no document read does not fetch a flow or reveal inaccessible records', async ({ page }) => {
  const calls = await setup(page, false);
  await page.goto('/requests/9');
  await expect(page.getByText('Lịch sử hồ sơ')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Xem tiến trình và tệp' })).toHaveCount(0);
  await page.goto('/requests/999');
  await expect(page.getByText(/Không tìm thấy hồ sơ/)).toBeVisible();
  await expect(page.locator('body')).not.toContainText('private metadata');
  expect(calls.some(call => call.includes('/documents/'))).toBe(false);
});

test('ready PDF can be materialized from mobile without navigating to a missing document page', async ({ page }) => {
  const calls = await setup(page, false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/requests/drafts/11');
  await page.getByRole('button', { name: 'Tạo hồ sơ / Tiếp tục' }).click();
  await expect(page).toHaveURL(/\/requests\/11$/);
  await expect(page.getByText('Lịch sử hồ sơ')).toBeVisible();
  expect(calls.filter(call => call.startsWith('POST '))).toEqual(['POST /form-instances/11/materialize']);
  expect(calls.some(call => call.includes('/documents/'))).toBe(false);
});

test('M2.10 switches languages without losing filters, keyboard focus or access at four widths', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  const calls = await setup(page, false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/requests');
  await page.getByRole('tab', { name: 'Bản nháp' }).click();
  await page.getByRole('searchbox').fill('PAY');
  await page.getByRole('button', { name: /^Tài khoản/ }).click();
  await page.getByRole('menuitemradio', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('searchbox', { name: 'Search records' })).toHaveValue('PAY');
  await expect(page.getByRole('tab', { name: 'Draft', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('1 record', { exact: true })).toBeVisible();
  for (const width of [390, 768, 1366, 1920]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
    const tabs = page.getByRole('tablist', { name: 'Record status' });
    await tabs.getByText('Draft', { exact: true }).press('End');
    const last = tabs.getByRole('tab', { name: 'Closed' });
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport({ ratio: 0.95 });
    await last.press('Home');
    await tabs.getByText('All', { exact: true }).press('ArrowRight');
    await expect(tabs.getByText('Draft', { exact: true })).toBeFocused();
    await expect(page.getByText('1 record', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
    if (process.env.CI) await page.screenshot({
      animations: 'disabled', style: 'nextjs-portal { visibility: hidden }',
      path: 'test-results/request-picker-records-en-' + width + '.png',
    });
  }
  await page.goto('/requests/9');
  await expect(page.getByText('Official PDF · Generated · 3 pages')).toBeVisible();
  await expect(page.getByRole('link', { name: 'View progress and files' })).toHaveCount(0);
  expect(calls.some(call => call.includes('/documents/62'))).toBeFalsy();
  await page.getByRole('button', { name: /^Account/ }).click();
  await page.getByRole('menuitem', { name: 'Language', exact: true }).hover();
  await page.getByRole('menuitemradio', { name: 'Tiếng Việt' }).click();
  await expect(page.getByText('Lịch sử hồ sơ')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  expect(errors).toEqual([]);
});

test('draft actions stay reachable across both toolbar breakpoints', async ({ page }) => {
  await setup(page);
  await page.goto('/requests/drafts/8');
  for (const width of [390, 640, 767, 768]) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of ['Kiểm tra', 'Xem trước', 'Hủy', 'Tạo PDF']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expect(page.getByRole('button', { name: width < 768 ? 'Lưu nháp' : 'Lưu bản nháp', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
});

test('M2.10 keeps unsaved draft input across language and viewport changes', async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/requests/drafts/8');
  const reason = page.getByLabel('Lý do');
  await reason.fill('Chưa lưu');
  await page.getByRole('button', { name: /^Tài khoản/ }).click();
  await page.getByRole('menuitemradio', { name: 'English' }).click();
  await expect(page.getByRole('button', { name: 'Save first' })).toBeDisabled();
  await expect(page.getByText('Attachments', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1366, height: 900 });
  await expect(reason).toHaveValue('Chưa lưu');
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeEnabled();
});

test('K03 restores only scoped view settings and groups the current page without writes', async ({ page }) => {
  const calls = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/requests');
  await page.getByRole('searchbox').fill('PAY');
  await page.getByRole('searchbox').press('Enter');
  await page.getByRole('button', { name: 'Bảng Kanban' }).click();
  const group = page.getByRole('combobox', { name: 'Nhóm theo' });
  await expect(page.getByRole('heading', { name: /Bản nháp/ })).toBeVisible();
  for (const width of [390, 768, 1366, 1920]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (process.env.CI) await page.screenshot({ animations: 'disabled', style: 'nextjs-portal { visibility:hidden }',
      path: 'test-results/request-picker-kanban-' + width + '.png' });
  }
  await group.press('Enter');
  await page.getByRole('option', { name: 'Loại hồ sơ' }).click();
  await expect(page.getByRole('heading', { name: /PAY · Đề nghị thanh toán/ })).toBeVisible();
  const saved = page.getByRole('button', { name: 'Chế độ xem đã lưu' });
  await saved.click();
  await page.getByLabel('Tên chế độ xem').fill('Thanh toán tháng');
  await page.getByRole('button', { name: 'Lưu chế độ xem' }).click();
  await expect(page.getByRole('button', { name: 'Thanh toán tháng', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(saved).toBeFocused();
  await page.reload();
  await saved.click();
  await page.getByRole('button', { name: 'Thanh toán tháng', exact: true }).click();
  await expect(group).toContainText('Loại hồ sơ');
  await expect(page.getByRole('searchbox')).toHaveValue('PAY');
  const stored = await page.evaluate(() => localStorage.getItem('eoffice.recordViews.v1.1.4'));
  expect(JSON.parse(stored!)).toEqual([{ name: 'Thanh toán tháng', view: 'all', layout: 'type', q: 'PAY' }]);
  await saved.click();
  await page.getByRole('button', { name: /Xóa chế độ xem/ }).click();
  await expect(page.getByRole('button', { name: 'Thanh toán tháng', exact: true })).toHaveCount(0);
  expect(calls.some(c => c.startsWith('POST'))).toBeFalsy();
});

test('K03 requires confirmation, sends only displayed draft versions and reports partial failure', async ({ page }) => {
  await setup(page);
  const writes: string[] = [];
  let cancelled = false;
  await page.route('**/form-instances/mine?*', route => {
    const items = [...(cancelled ? [] : [rows[0]]), { ...rows[0], id: 15 }, rows[1]];
    return route.fulfill({ json: { success: true, data: { items, total: items.length, page: 1, totalPages: 1 } } });
  });
  await page.route('**/form-instances/*/cancel', route => {
    expect(route.request().postDataJSON()).toEqual({ expected_lock_version: 3, draft_only: true });
    const id = new URL(route.request().url()).pathname.split('/').at(-2)!;
    writes.push(id);
    if (id === '15') return route.fulfill({ status: 409, json: { success: false, error: { message: 'private conflict' } } });
    cancelled = true;
    return route.fulfill({ json: { success: true, data: { id: 8, status: 'CANCELLED' } } });
  });
  await page.setViewportSize({ width: 390, height: 610 });
  await page.goto('/requests');
  await expect(page.getByRole('checkbox')).toHaveCount(2);
  await page.getByRole('button', { name: 'Chọn bản nháp trên trang' }).click();
  const action = page.getByRole('button', { name: /Hủy bản nháp đã chọn/ });
  await action.click();
  await page.getByRole('button', { name: 'Giữ bản nháp' }).click();
  expect(writes).toHaveLength(0);
  await action.click();
  await page.getByRole('button', { name: 'Xác nhận hủy' }).click();
  await expect(page.getByText('#8 · Đã hủy')).toBeVisible();
  await expect(page.getByText(/#15 · Hồ sơ đã thay đổi/)).toBeVisible();
  expect(writes.sort()).toEqual(['15', '8']);
  await expect(page.locator('body')).not.toContainText('private conflict');
  await expect(page.getByRole('checkbox')).toHaveCount(1);
});

test('K03 ignores another user or tenant and malformed stored views', async ({ page }) => {
  await setup(page);
  await page.addInitScript(() => {
    const other = JSON.stringify([{ name: 'Private view', q: 'restricted', layout: 'type', view: 'all' }]);
    localStorage.setItem('eoffice.recordViews.v1.2.4', other);
    localStorage.setItem('eoffice.recordViews.v1.1.8', other);
    localStorage.setItem('eoffice.recordViews.v1.1.4', '[{"name":"Invalid","layout":"bad","view":"all","q":""}]');
  });
  await page.goto('/requests');
  await page.getByRole('button', { name: 'Chế độ xem đã lưu' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toContainText('Private view');
  await expect(dialog).not.toContainText('Invalid');
  await page.keyboard.press('Escape');
  await page.getByRole('checkbox').click();
  await page.getByRole('tab', { name: 'Bản nháp' }).click();
  await expect(page.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
});
