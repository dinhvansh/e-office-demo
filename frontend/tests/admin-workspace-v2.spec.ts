import { test, expect, type Page } from '@playwright/test';

async function setup(page: Page, extra: string[] = [], failSettings = false) {
  const tenant = { id: 5, name: 'Công ty Minh An', status: 'active', plan: 'enterprise', created_at: '2026-01-04' };
  const permissions = ['roles', 'settings', 'webhooks', 'external_orgs', 'document_types', 'workflows'].map(key => key + ':read').concat(extra);
  await page.addInitScript(session => localStorage.setItem('esign.auth', JSON.stringify(session)), {
    tokens: { accessToken: 'fixture' }, tenant, permissions,
    user: { id: 4, role: 'user', full_name: 'Nguyễn An', email: 'an@example.test' },
  });
  const writes: string[] = [];
  const fixtures: Record<string, unknown> = {
    '/roles/my-permissions': { data: permissions.map(entry => {
      const [resource, action] = entry.split(':');
      return { resource, action };
    }) },
    '/document-types': [
      { id: 1, name: 'Hợp đồng dịch vụ', code: 'HD-DV', category: 'contract', is_active: true, default_workflow_id: 1, _count: { documents: 25 } },
      { id: 2, name: 'Phiếu tạm ứng', code: 'TU', is_active: false },
    ],
    '/workflows': [{ id: 1, name: 'Duyệt hợp đồng', steps: [
      { id: 1, step_name: 'Trưởng phòng', step_type: 'APPROVAL', step_order: 1, assignments: [] },
    ], is_active: true, updated_at: '2026-12-01' }],
    '/roles': [{ id: 1, name: 'Điều phối viên', description: 'Điều phối hồ sơ', role_permissions: [], _count: { user_roles: 3 } }],
    '/external-orgs': { orgs: [{ id: 1, name: 'Đối tác Minh An', email: 'lienhe@example.test', code: 'MA', contact_person: 'Trần An' }],
      pagination: { page: 1, limit: 10, total: 11, totalPages: 2, hasNext: true, hasPrev: false } },
    '/tenants/me': { tenant },
    '/tenants/me/stats': { stats: { users: { active: 24, total: 30 }, documents: { total: 128 } } },
    '/settings/email': { success: true, data: null },
    '/settings/watermark': { success: true, data: {} },
    '/webhooks': [{ id: 1, name: 'Thông báo ký', url: 'https://example.test/events?token=hidden-value', events: ['sign.completed'], active: true }],
    '/webhooks/api-tokens': [{ id: 3, name: 'Kết nối nội bộ', token_prefix: 'test_12' }],
    '/webhooks/events': ['sign.completed'],
  };
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (route.request().method() !== 'GET') writes.push(path);
    if (failSettings && path === '/settings/email') {
      failSettings = false;
      return route.fulfill({ status: 503, json: { success: false } });
    }
    return route.fulfill({ json: fixtures[path] ?? (path.includes('notifications') ? { notifications: [], count: 0 } : []) });
  });
  return writes;
}

for (const [path, text] of [
  ['roles', 'Điều phối viên'], ['document-types', 'Hợp đồng dịch vụ'], ['workflows', 'Duyệt hợp đồng'],
  ['external-orgs', 'Đối tác Minh An'], ['settings/tenant', '128'], ['settings/system', 'Cấu hình Email SMTP'], ['webhooks', 'Thông báo ký'],
]) {
  test(path + ' fits the workspace and respects read access', async ({ page }) => {
    test.setTimeout(90000);
    const writes = await setup(page);
    await page.goto('/' + path);
    if (path === 'roles') await page.getByRole('tab', { name: 'Vai trò hệ thống' }).click();
    const main = page.locator('main').first();
    await expect(main).toContainText(text, { timeout: 20000 });
    await expect(page.getByRole('button', { name: /^(Thêm loại văn bản|Thêm tổ chức|Tạo quy trình mới|Thêm webhook|Gửi thử|Chỉnh sửa|Tạo vai trò mới)$/ })).toHaveCount(0);
    for (const [width, height] of [[1366,768],[390,844],[360,800],[430,932],[768,1024],[1024,768],[1648,928],[1920,1080]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => main.evaluate(el => [el, ...el.querySelectorAll('.admin-table-panel')].every(node => node.scrollWidth <= node.clientWidth + 1))).toBe(true);
      if (width === 1366 || width === 390) await page.screenshot({
        path: 'test-results/admin-' + path.replace('/', '-') + '-' + width + '.png',
        animations: 'disabled', style: 'nextjs-portal {visibility:hidden}',
      });
    }
    if (path === 'workflows') {
      await page.getByLabel('Tìm quy trình').fill('WF-PR-001');
      await page.locator('tbody tr').getByText('Đang hoạt động', { exact: true }).click();
      await expect(page.getByRole('dialog')).toContainText('Duyệt hợp đồng');
      await page.keyboard.press('Escape');
    }
    if (path === 'roles') {
      await page.getByLabel('Tìm vai trò').fill('xyz');
      await expect(main).toContainText('Không tìm thấy vai trò');
    }
    if (path === 'document-types') {
      await page.getByLabel('Tìm loại văn bản').fill('hd-dv');
      await expect(main).not.toContainText('Phiếu tạm ứng');
      await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
      await expect(main).toContainText('Phiếu tạm ứng');
    }
    if (path === 'settings/system') await expect(main.getByRole('button', { name: 'Lưu cấu hình' })).toBeDisabled();
    if (path === 'webhooks') {
      await expect(main).not.toContainText('hidden-value');
      await page.getByRole('tab', { name: 'API Token' }).click();
      await expect(main).toContainText('Kết nối nội bộ');
      await expect(main.getByRole('button', { name: 'Tạo API token' })).toHaveCount(0);
    }
    expect(writes).toEqual([]);
  });
}

test('settings load failure blocks saving until retry', async ({ page }) => {
  const writes = await setup(page, ['settings:update'], true);
  await page.goto('/settings/system');
  await expect(page.locator('main fieldset')).toHaveCount(0);
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByRole('button', { name: 'Lưu cấu hình' })).toBeEnabled();
  expect(writes).toEqual([]);
});
