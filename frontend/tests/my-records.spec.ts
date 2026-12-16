import { expect, test, type Page } from '@playwright/test';

const base = {
  revision_no: 1, created_at: '2026-12-01T02:00:00Z', updated_at: '2026-12-02T04:30:00Z',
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
