import { test, expect, type Page } from '@playwright/test';
import { starter, starters } from '../features/applications/model/templates';
import { moveField, visible, writable } from '../features/applications/model/layout';
import type { App, Manifest, Role } from '../features/applications/model/types';

const screenSizes = [[1366, 768], [360, 800], [390, 844], [430, 932], [768, 1024], [1648, 928], [1920, 1080]];
const appId = '3b86cf4d-44b7-45fe-8b1a-10f30bfc0001';
const root = '/applications/' + appId + '/DEV';
const digest = 'f8c3'.repeat(16);
async function fixture(page: Page, role: Role = 'OWNER', fail = false) {
  const permissions = ['document_types:read', 'document_type_release:read', 'applications:read'];
  await page.addInitScript(permissions => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'studio-test' }, user: { id: 8, role: 'user', email: 'test@example.test', full_name: 'Nguyễn An' },
    tenant: { id: 2, name: 'Minh An' }, permissions,
  })), permissions);
  let manifest = starter('PAYMENT', 'Đề nghị thanh toán', starters[0]);
  let app: App = { id: appId, name: manifest.name, code: manifest.code, environment: 'DEV', role, owner_id: 8, active_release_id: null };
  const calls: { path: string; body: { manifest?: Manifest; hash?: string; lock_version?: number } }[] = [];
  let lock = 3;
  let reviewed = role === 'PUBLISHER';
  await page.route('**/api/v1/**', route => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    let data: unknown = [];
    if (path === '/roles/my-permissions') data = permissions.map(value => {
      const [resource, action] = value.split(':'); return { resource, action };
    });
    if (req.method() !== 'GET') {
      const body = req.postDataJSON();
      calls.push({ path, body });
      if (path === '/applications') {
        manifest = body.manifest; app = { ...app, code: body.code, name: body.name, environment: body.environment };
        data = app;
      }
      if (path.endsWith('/draft')) {
        if (fail) return route.fulfill({ status: 409, json: { error: 'PRIVATE' } });
        manifest = body.manifest; lock++;
      }
      if (path.endsWith('/review')) reviewed = true;
      if (path.endsWith('/preview')) data = { values: { ...body.values, total: '123.45' } };
    } else if (path === '/applications') data = { canCreate: role === 'OWNER', apps: [app] };
    else if (path === '/applications/dependencies') data = [
      { id: 6, name: 'Hợp đồng', document_type_id: 4, workflow: true, documentTemplate: true, integration: false, version_no: 2 },
    ];
    else if (path === root) data = { app, draft: { manifest, lock_version: lock, hash: digest,
      author_id: 3, reviewer_id: reviewed ? 10 : null }, releases: [], active: null, members: [{ user_id: 8, role: 'OWNER' }],
      diff: { compatible: true, changes: [{ kind: 'ADDED', path: 'requests.total', breaking: false }] } };
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/applications');
  const open = page.getByRole('button', { name: 'Mở Đề nghị thanh toán' });
  await expect(open).toBeVisible({ timeout: 30000 });
  return { open, calls };
}

test('application layout preserves stable keys and excludes hidden and computed writes', () => {
  const form = starter('TEST', 'Demo', starters[0]);
  const groups = moveField(form.forms[0].sections, 'vendor', 0, 2);
  expect(groups[0].fields[2]).toBe('vendor');
  const values = { vendor: 'Mẫu', bank: 'Ẩn', method: 'Tiền mặt', total: '9999' };
  expect(writable(form.entities[0], values)).toEqual({ vendor: 'Mẫu', method: 'Tiền mặt' });
  expect(visible(form.entities[0].fields[2], { method: 'Chuyển khoản' })).toBeTruthy();
});

test('seven viewport canvas, tabs, native drag, button reorder, and optimistic save', async ({ page }) => {
  test.setTimeout(90000);
  const { open, calls } = await fixture(page);
  await open.click();
  const form = page.getByRole('tab', { name: 'Biểu mẫu', exact: true });
  await expect(form).toBeVisible();
  for (const [width, height] of screenSizes) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('button', { name: 'Sửa Người nhận', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    if ([390, 1366].includes(width) && process.env.APP_STUDIO_EVIDENCE) await page.screenshot({
      path: 'test-results/app-studio-' + width + '.png', animations: 'disabled', style: 'nextjs-portal{visibility:hidden}',
    });
    await form.focus();
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'Thành viên' })).toBeFocused();
    await expect(page.getByRole('tab', { name: 'Thành viên' })).toBeInViewport();
    await page.keyboard.press('Home');
    await expect(form).toBeFocused();
  }
  const row = page.getByRole('button', { name: 'Sửa Người nhận', exact: true }).locator('..');
  await row.dragTo(page.getByRole('button', { name: 'Sửa Ngân hàng' }));
  await expect(page.getByText('Có thay đổi chưa lưu')).toBeVisible();
  await page.getByRole('button', { name: 'Đưa lên Người nhận' }).press('Enter');
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect(page.getByText('Bản nháp 4 · Chờ kiểm tra')).toBeVisible();
  expect(calls).toHaveLength(1);
  expect(calls[0].body.lock_version).toBe(3);
  expect(calls[0].body.manifest?.forms[0].sections[0].fields.slice(0, 3)).toEqual(['method', 'vendor', 'bank']);
});

test('create from template, edit on mobile, guard stale drafts and preserve work', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { calls } = await fixture(page, 'OWNER', true);
  await page.getByRole('button', { name: 'Tạo ứng dụng' }).click();
  const modal = page.getByRole('dialog');
  await modal.getByRole('button', { name: /Chi phí công tác/ }).click();
  await modal.getByRole('button', { name: 'Tạo bản nháp' }).click();
  await page.getByRole('button', { name: 'Thêm trường', exact: true }).click();
  await page.getByRole('button', { name: 'Thêm Văn bản', exact: true }).click();
  await page.getByLabel('Nhãn hiển thị').fill('Mục đích');
  await page.getByRole('button', { name: 'Xong' }).click();
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect(page.getByText(/Phiên bản đã thay đổi/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sửa Mục đích' })).toBeVisible();
  await page.getByRole('button', { name: 'Ứng dụng', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Bỏ thay đổi');
  await page.keyboard.press('Escape');
  expect(calls[0].body.manifest?.code).toBe('TRAVEL');
  expect(calls[1].body.lock_version).toBe(3);
});

test('synthetic preview follows visibility and only calls preview API', async ({ page }) => {
  const { open, calls } = await fixture(page, 'BUILDER');
  await open.click();
  await page.getByRole('tab', { name: 'Xem trước' }).click();
  await expect(page.getByLabel('Ngân hàng')).toHaveCount(0);
  await page.getByLabel('Người nhận').fill('Công ty A');
  await page.getByRole('combobox', { name: 'Hình thức' }).click();
  await page.getByRole('option', { name: 'Chuyển khoản' }).click();
  await page.getByLabel('Ngân hàng').fill('Demo');
  await page.getByRole('button', { name: 'Thêm dòng' }).click();
  await page.getByLabel('Khoản chi').fill('Vé');
  await page.getByLabel('Thành tiền').fill('123.45');
  await page.getByRole('button', { name: 'Kiểm tra dữ liệu thử' }).click();
  await expect(page.getByText('123.45', { exact: true })).toBeVisible();
  expect(calls.map(row => row.path)).toEqual([root + '/preview']);
  expect(calls[0].body).toMatchObject({ values: { lines: [{ expense: 'Vé', amount: '123.45' }] } });
});

for (const role of ['REVIEWER', 'PUBLISHER'] as const) test(role + ' can only attest the exact saved draft', async ({ page }) => {
  const { open, calls } = await fixture(page, role);
  await open.click();
  await expect(page.getByRole('tab', { name: 'Biểu mẫu', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lưu bản nháp' })).toHaveCount(0);
  await page.getByText('Xem cấu hình đã lưu').click();
  await expect(page.locator('details pre')).toContainText('"policyRef": "owner"');
  const name = role === 'REVIEWER' ? 'Xác nhận kiểm tra' : 'Xuất bản';
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]).toEqual({ path: root + (role === 'REVIEWER' ? '/review' : '/publish'), body: { lock_version: 3, hash: digest } });
});

test('builder can pin only published dependencies and configure a grouped report', async ({ page }) => {
  const { open, calls } = await fixture(page, 'BUILDER');
  await open.click();
  await page.getByRole('tab', { name: 'Văn bản và ERP' }).click();
  await page.getByRole('combobox', { name: 'Phiên bản văn bản' }).click();
  await page.getByRole('option', { name: 'Hợp đồng · v2' }).click();
  await expect(page.getByRole('checkbox', { name: 'Ánh xạ ERP' })).toBeDisabled();
  await page.getByRole('tab', { name: 'Menu và báo cáo' }).click();
  await page.getByRole('button', { name: 'Thêm màn hình' }).click();
  await page.getByRole('combobox', { name: 'Kiểu hiển thị' }).click();
  await page.getByRole('option', { name: 'Báo cáo' }).click();
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0].body.manifest).toMatchObject({ workflowRef: 'release:6', documentTemplateRef: 'release:6' });
  expect(calls[0].body.manifest?.views?.at(-1)).toMatchObject({ type: 'REPORT', groupBy: 'vendor', aggregate: { op: 'COUNT' } });
});

test('owner adds a master entity, protects owner membership and grants scoped access', async ({ page }) => {
  const { open, calls } = await fixture(page);
  await open.click();
  await page.getByRole('tab', { name: 'Dữ liệu', exact: true }).click();
  await page.getByLabel('Tên nhóm', { exact: true }).fill('Nhà cung cấp');
  await page.getByLabel('Mã nhóm', { exact: true }).fill('vendors');
  await page.getByRole('checkbox', { name: 'Danh mục dùng chung' }).click();
  await page.getByRole('button', { name: 'Thêm nhóm dữ liệu' }).click();
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect(page.getByText('Bản nháp 4 · Chờ kiểm tra')).toBeVisible();
  expect(calls[0].body.manifest?.entities[1].fields[0]).toMatchObject({ key: 'code', required: true, unique: true, indexed: true });
  await page.getByRole('tab', { name: 'Thành viên' }).click();
  const user = page.getByLabel('Mã người dùng');
  await user.fill('8');
  const grant = page.getByRole('button', { name: 'Cập nhật quyền' });
  await expect(grant).toBeDisabled();
  await user.fill('18');
  await grant.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1]).toEqual({ path: root + '/members', body: { user_id: 18, role: 'USER' } });
});

test('import rejects broken JSON and keeps the current app code and lock', async ({ page }) => {
  const { open, calls } = await fixture(page);
  await open.click();
  await page.getByRole('button', { name: 'Nhập', exact: true }).click();
  const input = page.getByLabel('Tệp cấu hình');
  const file = { name: 'demo.json', mimeType: 'application/json' };
  const replace = page.getByRole('button', { name: 'Thay bản nháp' });
  await input.setInputFiles({ ...file, buffer: Buffer.from('{') });
  await replace.click();
  await expect(page.getByText(/Kiểm tra định dạng/)).toBeVisible();
  expect(calls).toHaveLength(0);
  await input.setInputFiles({ ...file, buffer: Buffer.from(JSON.stringify(starter('OTHER', 'Công tác', starters[1]))) });
  await replace.click();
  await expect(page.getByText('Bản nháp 4 · Chờ kiểm tra')).toBeVisible();
  expect(calls[0]).toMatchObject({ path: root + '/draft', body: { lock_version: 3, manifest: { code: 'PAYMENT', name: 'Công tác' } } });
});

test('AI assistant generates a synthetic proposal and applies only to the draft', async ({ page }) => {
  const { open, calls } = await fixture(page, 'BUILDER');
  await open.click();
  await page.getByRole('tab', { name: 'Trợ lý AI' }).click();
  await page.getByLabel('Mô tả nhu cầu').fill('Theo dõi đề nghị mua hàng theo nhà cung cấp');
  await page.getByRole('button', { name: 'Tạo đề xuất thử' }).click();
  await expect(page.getByText('Đề xuất đã kiểm tra')).toBeVisible();
  await page.getByRole('button', { name: 'Áp dụng vào bản nháp' }).click();
  await expect(page.getByText('Đã thêm vào bản nháp')).toBeVisible();
  expect(calls).toHaveLength(0);
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0].path).toBe(root + '/draft');
});
