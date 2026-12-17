import { expect, test, type Page } from '@playwright/test';

async function setup(page: Page, extra: string[] = [], directory = true, status = 'active') {
  const permissions = ['users:read', ...(directory ? ['departments:read', 'positions:read'] : []), ...extra];
  const tenant = { id: 2, name: 'Văn phòng' };
  await page.addInitScript(auth => localStorage.setItem('esign.auth', JSON.stringify(auth)), {
    tokens: { accessToken: 'fixture' }, tenant, permissions,
    user: { id: 7, role: 'user', full_name: 'Nguyễn An', email: 'an@example.test' },
  });
  const department = { id: 1, name: 'Phòng điều phối', code: 'DP', _count: { users: 1 }, children: [] };
  const position = { id: 2, code: 'CV', name: 'Chuyên viên điều phối', is_active: true, _count: { users: 1 } };
  const person = {
    id: 5, full_name: 'Trần Minh Anh', tenant, department, department_id: 1, position, position_id: 2,
    email: 'minhanh.' + 'a'.repeat(45) + '@example.test', status, created_at: '2026-12-01',
    user_roles: [{ role: { id: 1, name: 'Nhân viên' } }],
  };
  const writes: unknown[] = [];
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    if (path === '/roles/my-permissions') return route.fulfill({ json: { data: permissions.map(value => {
      const [resource, action] = value.split(':');
      return { resource, action };
    }) } });
    if (path === '/departments') return route.fulfill({ json: [{ ...department, is_active: true }] });
    if (path === '/roles' && !permissions.includes('roles:read')) return route.fulfill({ status: 403, json: {} });
    if (path === '/roles') return route.fulfill({ json: [{ id: 1, name: 'Nhân viên' }, { id: 2, name: 'Điều phối viên' }] });
    if (path === '/users/5' && request.method() === 'PUT') {
      writes.push(request.postDataJSON());
      Object.assign(person, request.postDataJSON());
      return route.fulfill({ json: person });
    }
    if (path === '/departments/tree') return route.fulfill({ json: [department] });
    if (path === '/departments/1/organization') return route.fulfill({ json: {
      department: { ...department, users: [person], support_managers: [] }, positions: [position], available_users: [person],
    } });
    if (path === '/users') return route.fulfill({ json: [person].filter(item =>
      item.full_name.includes(url.searchParams.get('search') || '')) });
    if (path === '/positions') return route.fulfill({ json: { positions: [position] } });
    if (path === '/positions/2' && request.method() === 'PUT') {
      writes.push(request.postDataJSON());
      Object.assign(position, request.postDataJSON());
      return route.fulfill({ json: { position } });
    }
    return route.fulfill({ json: { notifications: [], count: 0 } });
  });
  return writes;
}

for (const route of ['organization', 'users', 'positions']) {
  test(route + ' adapts to narrow screens and hides write controls for readers', async ({ page }) => {
    test.setTimeout(90000);
    await setup(page);
    await page.goto('/' + route);
    if (route === 'organization') await page.getByRole('tab', { name: 'Danh sách' }).click();
    const table = page.locator('main table').first();
    await expect(table).toContainText(route === 'positions' ? 'Chuyên viên điều phối' : 'Trần Minh Anh');
    await expect(table.locator('button:not([disabled])')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Thêm (người dùng|chức danh)$/ })).toHaveCount(0);
    for (const [width, height] of [[1366,768],[390,844],[360,800],[430,932],[768,1024],[1024,768],[1648,928],[1920,1080]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.locator('main').first().evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await expect.poll(() => table.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      if (width === 1366 || width === 390) await page.screenshot({
        path: 'test-results/admin-' + route + '-' + width + '.png', animations: 'disabled',
        style: 'nextjs-portal {visibility:hidden}',
      });
    }
    if (route === 'users') {
      await page.getByRole('searchbox', { name: 'Tìm theo email hoặc tên' }).fill('Không khớp');
      await expect(page.getByText('Không có kết quả phù hợp')).toBeVisible();
    }
  });
}

test('position editor can search and toggle status without delete access', async ({ page }) => {
  const writes = await setup(page, ['positions:update']);
  await page.goto('/positions');
  const search = page.getByRole('searchbox', { name: 'Tìm theo tên, mã hoặc mô tả' });
  await search.fill('Không khớp');
  await expect(page.getByText('Không có kết quả phù hợp')).toBeVisible();
  await search.fill('cv');
  await page.getByRole('button', { name: 'Tạm dừng Chuyên viên điều phối' }).click();
  await expect(page.getByRole('button', { name: 'Kích hoạt Chuyên viên điều phối' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xóa Chuyên viên điều phối' })).toHaveCount(0);
  expect(writes).toEqual([{ is_active: false }]);
});

test('editing contact data leaves membership, credentials and email untouched', async ({ page }) => {
  const writes = await setup(page, ['users:update', 'roles:read']);
  await page.goto('/users');
  await page.getByRole('button', { name: 'Chỉnh sửa Trần Minh Anh' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('checkbox', { name: 'Nhân viên' })).toBeChecked();
  await dialog.getByLabel('Số điện thoại').fill('0912345678');
  await dialog.getByRole('button', { name: 'Cập nhật', exact: true }).click();
  await expect(page.locator('main table')).toContainText('0912345678');
  expect(writes).toEqual([{ phone: '0912345678' }]);
});

test('editors without role access can change contact details without assigning roles', async ({ page }) => {
  const writes = await setup(page, ['users:update']);
  await page.goto('/users');
  await page.getByRole('button', { name: 'Chỉnh sửa Trần Minh Anh' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await dialog.getByLabel('Số điện thoại').fill('0912345678');
  await dialog.getByRole('button', { name: 'Cập nhật', exact: true }).click();
  await expect(page.locator('main table')).toContainText('0912345678');
  expect(writes).toHaveLength(1);
  expect(writes[0]).not.toHaveProperty('role_ids');
});

test('contact-only editors skip restricted directory lookups', async ({ page }) => {
  const blocked: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (/\/api\/v1\/(departments|positions|roles)$/.test(path)) blocked.push(path);
  });
  const writes = await setup(page, ['users:update'], false);
  await page.goto('/users');
  await page.getByRole('button', { name: 'Chỉnh sửa Trần Minh Anh' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#department_id, #position_id')).toHaveCount(0);
  await dialog.getByLabel('Số điện thoại').fill('0912345678');
  await dialog.getByRole('button', { name: 'Cập nhật', exact: true }).click();
  await expect(page.locator('main table')).toContainText('0912345678');
  expect(writes).toEqual([{ phone: '0912345678' }]);
  expect(blocked).toEqual([]);
});

test('account rows open with click and keyboard and pending accounts stay read-only', async ({ page }) => {
  const writes = await setup(page, ['users:update', 'users:delete'], true, 'pending');
  await page.goto('/users');
  const row = page.locator('main tbody tr').first();
  await row.getByText('Chờ duyệt').click();
  await expect(page.getByRole('dialog')).toContainText('Chưa hỗ trợ duyệt tài khoản');
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  await row.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Phòng điều phối');
  await page.keyboard.press('Escape');
  await expect(row.getByRole('button')).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('membership selection survives filtering and user editor fits compact screens', async ({ page }) => {
  test.setTimeout(90000);
  const writes = await setup(page, ['users:update', 'roles:read']);
  await page.goto('/users');
  const edit = page.getByRole('button', { name: 'Chỉnh sửa Trần Minh Anh' });
  await edit.click();
  const dialog = page.getByRole('dialog');
  const submit = dialog.getByRole('button', { name: 'Cập nhật', exact: true });
  await expect(submit).toBeDisabled();
  for (const [width, height] of [[360,640],[360,800],[390,844],[430,932],[768,1024],[1366,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect(submit).toBeInViewport({ ratio: 1 });
    await expect.poll(() => dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    if (width === 390 || width === 1366) await page.screenshot({
      path: 'test-results/account-editor-' + width + '.png', animations: 'disabled', style: 'nextjs-portal {visibility:hidden}',
    });
  }
  const search = dialog.getByPlaceholder('Tìm vai trò');
  await search.fill('điều');
  await dialog.getByRole('checkbox', { name: 'Điều phối viên' }).check();
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
  await dialog.getByRole('button', { name: 'Tiếp tục sửa' }).click();
  await expect(dialog.getByRole('checkbox', { name: 'Điều phối viên' })).toBeChecked();
  expect(writes).toEqual([]);
  await search.fill('zzz');
  await expect(dialog.getByText('Không tìm thấy vai trò')).toBeVisible();
  await expect(dialog.getByText('Vai trò · Đã chọn 2')).toBeVisible();
  await submit.click();
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();
  expect(writes).toEqual([{ role_ids: [1, 2] }]);
});
