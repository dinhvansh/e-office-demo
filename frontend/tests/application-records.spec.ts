import { expect, test, type Page } from '@playwright/test';

const sizes = [[360, 800], [390, 844], [430, 932], [768, 1024], [1366, 768], [1648, 928], [1920, 1080]];
const date = '2026-12-02T04:00:00Z';
const request = { key: 'request', label: 'Đề nghị', fields: [
  { key: 'name', type: 'TEXT', label: 'Nội dung', required: true },
  { key: 'stage', type: 'CHOICE', label: 'Giai đoạn', choices: ['Mới', 'Gấp'], indexed: true },
  { key: 'note', type: 'LONG_TEXT', label: 'Lý do', visibleWhen: { field: 'stage', equals: 'Gấp' } },
  { key: 'amount', type: 'MONEY', currency: 'VND', label: 'Số tiền', indexed: true },
  { key: 'total', type: 'COMPUTED', label: 'Tổng tiền' },
  { key: 'secret', type: 'TEXT', label: 'Nội bộ', sensitive: true },
] };
const master = { key: 'branch', label: 'Chi nhánh', master: true, fields: [
  { key: 'code', label: 'Mã', type: 'TEXT' }, { key: 'name', label: 'Tên', type: 'TEXT' },
] };
const active = { entities: [request, master], forms: [], views: [
  { entity: 'request', type: 'LIST', label: 'Danh sách', fields: ['name', 'stage', 'amount'], key: 'list' },
  { entity: 'request', type: 'KANBAN', label: 'Theo giai đoạn', fields: ['name', 'amount'], groupBy: 'stage', key: 'board' },
  { entity: 'request', type: 'REPORT', label: 'Báo cáo', fields: [], groupBy: 'stage', aggregate: { field: 'amount' }, key: 'report' },
] };

async function fixture(page: Page, role = 'USER', staleCursor = false) {
  const app = { id: 'app1', code: 'PAYMENT', name: 'Đề nghị thanh toán', environment: 'DEV', role, owner_id: 2, active_release_id: 'r1' };
  const writes: { path: string; method: string; body: unknown }[] = [];
  const reads: URL[] = [];
  await page.addInitScript(() => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'fixture' }, user: { id: 1, role: 'user', email: 'test@example.test', full_name: 'Nguyễn An' },
    tenant: { id: 1, name: 'Demo' }, permissions: ['documents:read'],
  })));
  await page.route('**/api/v1/**', route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    let data: unknown = [];
    if (path.endsWith('/roles/my-permissions')) data = [{ resource: 'documents', action: 'read' }];
    if (path.endsWith('/applications')) data = { apps: [app], canCreate: false };
    if (path.endsWith('/app1/DEV')) data = { app, active, releases: [], draft: null, members: [], diff: null };
    if (path.includes('/records/')) {
      const branch = path.includes('/branch');
      const entity = branch ? master : request;
      const row = { id: 'row1', release_id: 'r1', entity_key: entity.key, row_version: 4, created_at: date, updated_at: date,
        field_keys: entity.fields.map(f => f.key), state: branch ? 'ACTIVE' : 'DRAFT',
        values: branch ? { code: 'HN', name: 'Hà Nội' } :
          { name: 'Chi phí công tác', stage: 'Mới', amount: '1250000.50', total: '1250000.50', secret: 'PRIVATE' } };
      if (req.method() !== 'GET') {
        writes.push({ path, method: req.method(), body: req.postDataJSON() });
        if (req.method() === 'PUT' && !branch) return route.fulfill({ status: 409, json: { success: false, message: 'stale' } });
        data = path.endsWith('/import') ? { created: 1 } : row;
      } else {
        reads.push(url);
        if (path.endsWith('/row1')) data = row;
        else if (path.endsWith('/history')) data = { items: [{ id: 'h', kind: 'created', actor_id: 1, created_at: date }] };
        else if (path.endsWith('/report')) data = { groups: [{ value: 'Mới', count: 1, total: '1250000.50' }], truncated: true };
        else if (staleCursor && url.searchParams.has('cursor')) return route.fulfill({ status: 409, json: { success: false } });
        else if (url.searchParams.has('cursor')) data = { items: [], total: 1, nextCursor: null };
        else data = { items: [row], total: 1, nextCursor: branch ? null : 'next' };
      }
    }
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/applications');
  await page.getByRole('button', { name: 'Mở ' + app.name }).click();
  await expect(page.getByText('Chi phí công tác')).toBeVisible();
  return { reads, writes };
}
async function pick(page: Page, name: string, option: string) {
  await page.getByRole('combobox', { name, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}
async function capture(page: Page, width: number, name: string) {
  if (process.env.RECORD_UI_EVIDENCE && [390, 1366].includes(width)) await page.screenshot({
    path: 'test-results/app-records-' + name + '-' + width + '.png', animations: 'disabled', style: 'nextjs-portal{visibility:hidden}',
  });
}
for (const [width, height] of sizes) test('record list and details ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await fixture(page);
  await expect(page.getByText('1.250.000,50 VND')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await capture(page, width, 'list');
  const opener = page.getByRole('button', { name: /Chi phí công tác/ });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Chi phí công tác')).toBeVisible();
  await expect(dialog).not.toContainText('PRIVATE');
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await capture(page, width, 'detail');
  await dialog.getByRole('button', { name: 'Lịch sử' }).click();
  await expect(dialog.getByText(/Tạo mới · #1/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await page.getByRole('combobox', { name: 'Chế độ xem' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
});

test('filters, cursor navigation, board and report', async ({ page }) => {
  const { reads } = await fixture(page);
  await page.getByRole('button', { name: 'Trang sau' }).click();
  await expect(page.getByText(/Trang 2/)).toBeVisible();
  expect(reads.at(-1)?.searchParams.get('cursor')).toBe('next');
  await page.getByRole('button', { name: 'Trang trước' }).click();
  await page.getByRole('button', { name: 'Bộ lọc' }).click();
  await pick(page, 'Trường lọc', 'Số tiền');
  await page.getByRole('textbox', { name: 'Số tiền' }).fill('1250000,50');
  await expect(page.getByRole('button', { name: 'Áp dụng' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Số tiền' }).fill('1250000.50');
  await page.getByRole('button', { name: 'Áp dụng' }).click();
  await expect.poll(() => reads.at(-1)?.searchParams.get('value')).toBe('1250000.50');
  expect(reads.at(-1)?.searchParams.get('filter')).toBe('amount');
  await pick(page, 'Chế độ xem', 'Theo giai đoạn');
  await expect(page.getByRole('heading', { name: 'Mới · 1' })).toBeVisible();
  await pick(page, 'Chế độ xem', 'Báo cáo');
  await expect(page.getByText(/Số tiền · 1.250.000,50 VND/)).toBeVisible();
  await expect(page.getByText(/Đã đạt giới hạn/)).toBeVisible();
  expect(reads.at(-1)?.searchParams.get('sum')).toBe('amount');
});

test('a stale cursor can restart pagination', async ({ page }) => {
  const { reads } = await fixture(page, 'USER', true);
  await page.getByRole('button', { name: 'Trang sau' }).click();
  await page.getByRole('button', { name: 'Về trang đầu' }).click();
  await expect(page.getByText(/Trang 1/)).toBeVisible();
  expect(reads.at(-1)?.searchParams.has('cursor')).toBe(false);
});

test('conditional fields, stale edit, discard and archive', async ({ page }) => {
  const { writes } = await fixture(page);
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Tạo hồ sơ' }).click();
  await dialog.getByLabel('Nội dung').fill('Đi công tác');
  await pick(page, 'Giai đoạn', 'Gấp');
  await dialog.getByLabel('Lý do').fill('Tạm ứng');
  await pick(page, 'Giai đoạn', 'Mới');
  await expect(dialog.getByLabel('Lý do')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Lưu hồ sơ' }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes[0].body).toEqual({ values: { name: 'Đi công tác', stage: 'Mới' } });
  await page.getByRole('button', { name: /Chi phí công tác/ }).click();
  await dialog.getByRole('button', { name: 'Chỉnh sửa' }).click();
  await dialog.getByLabel('Nội dung').fill('Đã sửa');
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(dialog.getByText(/Phiên bản đã thay đổi/)).toBeVisible();
  expect(writes[1].body).toEqual({ row_version: 4, values: { name: 'Đã sửa', stage: 'Mới', amount: '1250000.50' } });
  await page.keyboard.press('Escape');
  await expect(page.getByText('Bỏ thay đổi chưa lưu?')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog.getByLabel('Nội dung')).toHaveValue('Đã sửa');
  await dialog.getByRole('button', { name: 'Đóng hộp thoại' }).click();
  await page.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: /Chi phí công tác/ }).click();
  await dialog.getByRole('button', { name: 'Lưu trữ' }).click();
  expect(writes).toHaveLength(2);
  await dialog.getByRole('button', { name: 'Xác nhận lưu trữ' }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toHaveLength(3);
  expect(writes[2]).toMatchObject({ method: 'DELETE', body: { row_version: 4 } });
});

for (const role of ['USER', 'STEWARD']) test('master access ' + role, async ({ page }) => {
  const { writes } = await fixture(page, role);
  await pick(page, 'Loại hồ sơ', 'Chi nhánh');
  await page.getByRole('button', { name: /Hà Nội/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Hà Nội')).toBeVisible();
  if (role === 'USER') {
    await expect(dialog.getByRole('button', { name: /Chỉnh sửa|Lịch sử|Tạm ngưng/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /Nhập danh mục|Thêm mục/ })).toHaveCount(0);
    return;
  }
  await dialog.getByRole('button', { name: 'Tạm ngưng' }).click();
  await dialog.getByRole('button', { name: 'Xác nhận tạm ngưng' }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes[0]).toMatchObject({ method: 'PUT', body: { row_version: 4, active: false } });
  await page.getByRole('button', { name: 'Nhập danh mục' }).click();
  await dialog.getByLabel('Dữ liệu danh mục').fill('[]');
  await expect(dialog.getByRole('button', { name: 'Nhập 0 mục' })).toBeDisabled();
  const rows = [{ code: 'DN', name: 'Đà Nẵng' }];
  await dialog.getByLabel('Dữ liệu danh mục').fill(JSON.stringify(rows));
  await dialog.getByRole('button', { name: 'Nhập 1 mục' }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes[1]).toMatchObject({ method: 'POST', body: { rows } });
});
