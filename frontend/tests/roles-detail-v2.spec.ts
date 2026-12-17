import { expect, test, type Page } from '@playwright/test';

const catalog = [
  { id: 1, resource: 'documents', action: 'read', description: 'Xem hồ sơ' },
  { id: 2, resource: 'documents', action: 'update', description: 'Sửa hồ sơ' },
  { id: 3, resource: 'workflows', action: 'read', description: 'Xem quy trình' },
  { id: 4, resource: 'documents', action: 'delete', description: 'Xóa hồ sơ' },
];
async function openRoles(page: Page, options: { viewer?: boolean; system?: boolean; failCatalog?: boolean; denySave?: boolean } = {}) {
  const permissions = options.viewer ? ['roles:read'] : ['roles:read', 'roles:update', 'roles:create', 'roles:delete'];
  await page.addInitScript(session => localStorage.setItem('esign.auth', JSON.stringify(session)), {
    tokens: { accessToken: 'fixture' }, tenant: { id: 5, name: 'Minh An', status: 'active', plan: 'enterprise' },
    user: { id: 4, role: 'user', full_name: 'An', email: 'an@example.test' }, permissions,
  });
  const writes: { path: string; method: string; body: unknown }[] = [];
  let assigned = [1, 3];
  await page.route('**/api/v1/**', route => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    if (path === '/roles/my-permissions') return route.fulfill({ json: { data: permissions.map(value => {
      const [resource, action] = value.split(':');
      return { resource, action };
    }) } });
    if (path === '/roles/permissions') {
      if (options.failCatalog) {
        options.failCatalog = false;
        return route.fulfill({ status: 503, json: { success: false } });
      }
      return route.fulfill({ json: [...catalog, catalog[0]] });
    }
    if (path === '/roles/8/users') return route.fulfill({ json: { users: [
      { id: 9, full_name: 'Hoàng Anh', email: 'anh@example.test', status: 'active', department: { name: 'Tài chính' } },
      { id: 10, full_name: 'Văn Nam', email: 'nam@example.test', status: 'active', department: { name: 'Kế hoạch' } },
    ] } });
    if (req.method() !== 'GET' && path.startsWith('/roles')) {
      writes.push({ path, method: req.method(), body: req.postDataJSON() });
      if (options.denySave) return route.fulfill({ status: 403, json: { success: false, error: 'Forbidden' } });
      if (req.method() === 'DELETE') assigned = assigned.filter(id => !path.endsWith('/' + id));
      else assigned = req.postDataJSON().permission_ids;
      return route.fulfill({ json: { success: true, data: {} } });
    }
    if (path === '/roles') return route.fulfill({ json: [{
      id: 8, name: 'Điều phối viên', description: 'Điều phối quy trình', is_system: !!options.system,
      role_permissions: catalog.filter(permission => assigned.includes(permission.id)).map(permission => ({ permission })),
      _count: { user_roles: 2 },
    }] });
    return route.fulfill({ json: path.includes('notifications') ? { notifications: [], count: 0 } : [] });
  });
  await page.goto('/roles');
  await page.getByRole('tab', { name: 'Vai trò hệ thống' }).click();
  await expect(page.getByRole('heading', { name: /^Điều phối viên/ })).toBeVisible();
  return writes;
}

test('role editor counts unique grants, limits bulk actions to matches and retains filtered grants', async ({ page }) => {
  const writes = await openRoles(page);
  const trigger = page.getByRole('button', { name: 'Chỉnh sửa vai trò Điều phối viên' });
  await trigger.click();
  const modal = page.getByRole('dialog');
  await expect(modal.getByText('Đã chọn 2/4 quyền')).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Cập nhật', exact: true })).toBeDisabled();
  for (const [width, height] of [[360, 800], [390, 844], [430, 932], [768, 1024], [1366, 768], [1648, 928], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await expect(modal.getByRole('button', { name: 'Cập nhật', exact: true })).toBeInViewport({ ratio: 1 });
    await expect.poll(() => modal.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    if (width === 390 || width === 1366) await page.screenshot({ path: 'test-results/role-editor-' + width + '.png', animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
  }
  const search = modal.getByLabel('Tìm quyền');
  await search.fill('sua ho so');
  await search.press('Enter');
  expect(writes).toEqual([]);
  await modal.getByRole('button', { name: 'Chọn kết quả Tài liệu' }).click();
  await expect(modal.getByText('Đã chọn 3/4 quyền')).toBeVisible();
  await search.clear();
  await modal.getByText('Chỉ hiện đã chọn').click();
  await expect(modal.getByRole('switch')).toHaveCount(3);
  await modal.getByRole('button', { name: 'Cập nhật', exact: true }).click();
  await expect(modal).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(writes).toEqual([{ path: '/roles/8', method: 'PUT', body: { name: 'Điều phối viên', description: 'Điều phối quy trình', permission_ids: [1, 3, 2] } }]);
});

test('catalog retry, failed save and escape keep a role draft until explicit discard', async ({ page }) => {
  const writes = await openRoles(page, { failCatalog: true, denySave: true });
  await page.getByRole('button', { name: 'Tạo vai trò mới' }).click();
  const modal = page.getByRole('dialog', { name: 'Tạo vai trò mới' });
  await modal.locator('#name').fill('Kiểm soát');
  const save = modal.getByRole('button', { name: 'Tạo', exact: true });
  await expect(save).toBeDisabled();
  await modal.getByRole('button', { name: 'Thử lại' }).click();
  await modal.getByRole('switch', { name: 'Quy trình · Xem' }).click();
  await save.click();
  await expect(modal.getByRole('alert')).toContainText('Không thể lưu');
  await expect(modal.getByRole('switch', { name: 'Quy trình · Xem' })).toBeChecked();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' }).getByRole('button', { name: 'Hủy' }).click();
  await expect(modal.locator('#name')).toHaveValue('Kiểm soát');
  await modal.getByRole('button', { name: 'Hủy' }).click();
  await page.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(writes).toHaveLength(1);
});

test('confirmed revocation refreshes the open detail and member search uses department labels', async ({ page }) => {
  const writes = await openRoles(page);
  await page.getByRole('button', { name: 'Xem chi tiết' }).click();
  await page.getByRole('button', { name: 'Xóa quyền documents:read' }).click();
  expect(writes).toEqual([]);
  await page.getByRole('button', { name: 'Xóa quyền', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('1 quyền', { exact: true })).toBeVisible();
  await expect(page.getByText('documents:read', { exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Xem danh sách' }).click();
  await page.getByLabel('Tìm người dùng có vai trò').fill('tai chinh');
  await expect(page.getByText('anh@example.test')).toBeVisible();
  await expect(page.getByText('nam@example.test')).toHaveCount(0);
  expect(writes.map(write => write.path)).toEqual(['/roles/8/permissions/1']);
});

for (const restriction of ['viewer', 'system'] as const) {
  test(restriction + ' cannot change protected permission sets', async ({ page }) => {
    const writes = await openRoles(page, { [restriction]: true });
    await expect(page.getByRole('button', { name: /Chỉnh sửa vai trò|Xóa vai trò/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Xem chi tiết' }).click();
    await page.getByLabel('Tìm quyền').fill('workflows:read');
    await expect(page.getByText('workflows:read', { exact: true })).toBeVisible();
    await expect(page.getByText('documents:read', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Xóa quyền/ })).toHaveCount(0);
    expect(writes).toEqual([]);
  });
}

test('removing a grant from the editor requires confirmation and preserves other grants', async ({ page }) => {
  const writes = await openRoles(page);
  await page.getByRole('button', { name: 'Chỉnh sửa vai trò Điều phối viên' }).click();
  await page.getByRole('switch', { name: 'Tài liệu · Xem' }).click();
  const editor = page.getByRole('dialog', { name: 'Chỉnh sửa vai trò' });
  await editor.getByRole('button', { name: 'Cập nhật', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Xác nhận thay đổi quyền' });
  await expect(confirm).toContainText('Bỏ 1 quyền');
  expect(writes).toEqual([]);
  await confirm.getByRole('button', { name: 'Cập nhật' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(writes).toEqual([{ path: '/roles/8', method: 'PUT', body: { name: 'Điều phối viên', description: 'Điều phối quy trình', permission_ids: [3] } }]);
});
