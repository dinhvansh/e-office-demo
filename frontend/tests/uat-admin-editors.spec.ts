import { expect, test, type Page } from '@playwright/test';

const credentials = { email: process.env.PLAYWRIGHT_EMAIL ?? '', password: process.env.PLAYWRIGHT_PASSWORD ?? '' };
const apiBase = process.env.PLAYWRIGHT_API_BASE_URL ?? 'http://127.0.0.1:4010/api/v1';

async function callApi(page: Page, path: string, init: RequestInit = {}) {
  return page.evaluate(async ({ apiBase, path, init }) => {
    const raw = localStorage.getItem('esign.auth');
    const token = raw ? JSON.parse(raw)?.tokens?.accessToken : undefined;
    const response = await fetch(`${apiBase}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    return { status: response.status, body: await response.json() };
  }, { apiBase, path, init });
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mật khẩu').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 25000 });
  await expect(page.getByRole('tab', { name: 'Bàn làm việc' })).toBeVisible({ timeout: 25000 });
}


test('admin can save and reopen a document type policy without changing its workflow', async ({ page }) => {
  test.skip(!credentials.email || !credentials.password, 'Requires isolated admin fixtures');
  await signIn(page, credentials.email, credentials.password);
  const name = 'UAT Policy ' + Date.now();
  const created = await callApi(page, '/document-types', {
    method: 'POST', body: JSON.stringify({ code: 'QA' + Date.now(), name, require_numbering: true, numbering_pattern: '{TYPE}-{AUTO}' }),
  });
  expect(created.status).toBe(201);
  const type = created.body.data;
  try {
    await page.goto('/document-types');
    const open = page.getByRole('button', { name, exact: true });
    await open.click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('#type-description').fill('QA policy round trip');
    await dialog.getByRole('tab', { name: 'Truy cập' }).click();
    const toggle = dialog.getByRole('switch', { name: /Luôn để riêng tư/ });
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await dialog.getByRole('button', { name: 'Cập nhật', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await open.click();
    await expect(dialog.locator('#type-description')).toHaveValue('QA policy round trip');
    await dialog.getByRole('tab', { name: 'Truy cập' }).click();
    await expect(toggle).toBeChecked();
    const policy = await callApi(page, '/settings/document-type-policy/' + type.id);
    expect(policy.body.data.visibility).toMatchObject({ force_private_on_create: true, default_visibility_scope: 'private' });
    const reread = await callApi(page, '/document-types/' + type.id);
    expect(reread.body.data.default_workflow_id).toEqual(type.default_workflow_id);
  } finally {
    await callApi(page, '/settings/document-type-policy/' + type.id, { method: 'DELETE' });
    expect((await callApi(page, '/document-types/' + type.id, { method: 'DELETE' })).status).toBe(200);
  }
});

test('user directory creates and edits a member while preserving the selected role', async ({ page }) => {
  test.skip(!credentials.email || !credentials.password, 'Requires isolated admin fixtures');
  await signIn(page, credentials.email, credentials.password);
  const suffix = String(Date.now());
  const email = 'qa-' + suffix + '@example.test';
  const name = 'QA Member ' + suffix;
  const department = await callApi(page, '/departments', { method: 'POST', body: JSON.stringify({ code: 'D' + suffix.slice(-7), name: 'Dept ' + suffix }) });
  expect(department.status).toBe(201);
  const position = await callApi(page, '/positions', { method: 'POST', body: JSON.stringify({ code: 'P' + suffix.slice(-7), name: 'Job ' + suffix, level: 1 }) });
  expect(position.status).toBe(201);
  const directory = '/users?search=' + encodeURIComponent(email);
  try {
    await page.goto('/users');
    await page.getByRole('button', { name: 'Thêm người dùng' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('#email').fill(email);
    await dialog.locator('#full_name').fill(name);
    await dialog.locator('#password').fill('Temporary!' + suffix);
    await dialog.locator('#department_id').click();
    await page.getByRole('option', { name: 'Dept ' + suffix }).click();
    await dialog.locator('#position_id').click();
    await page.getByRole('option', { name: 'Job ' + suffix }).click();
    await dialog.getByRole('checkbox', { name: 'User', exact: true }).check();
    await dialog.getByRole('button', { name: 'Tạo', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole('searchbox', { name: 'Tìm theo email hoặc tên' }).fill(email);
    await page.getByRole('button', { name: 'Chỉnh sửa ' + name }).click();
    await dialog.getByLabel('Số điện thoại').fill('0901234567');
    await dialog.getByRole('button', { name: 'Cập nhật' }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByText(email, { exact: true }).click();
    await expect(dialog).toContainText('0901234567');
    await expect(dialog).toContainText('User');
    await page.keyboard.press('Escape');
    await page.goto('/organization');
    const chart = page.getByRole('region', { name: 'Sơ đồ tổ chức' });
    await chart.getByText('Dept ' + suffix, { exact: true }).click();
    const team = chart.getByRole('group', { name: 'Nhân sự phòng Dept ' + suffix });
    await expect(team).toContainText('Job ' + suffix);
    await team.getByText(name, { exact: true }).click();
    await expect(dialog).toContainText(email);
    await page.keyboard.press('Escape');
    const result = await callApi(page, directory);
    expect(result.body.data[0]).toMatchObject({ email, phone: '0901234567', department_id: department.body.data.id,
      position_id: position.body.data.position.id, user_roles: [{ role: { name: 'User' } }] });
  } finally {
    const row = (await callApi(page, directory)).body.data.find((item: { email: string }) => item.email === email);
    if (row) expect((await callApi(page, '/users/' + row.id, { method: 'DELETE' })).status).toBe(200);
    await callApi(page, '/positions/' + position.body.data.position.id, { method: 'DELETE' });
    await callApi(page, '/departments/' + department.body.data.id, { method: 'DELETE' });
  }
});

for (const owner of [true, false]) {
  test('document audit enforces ' + (owner ? 'owner access' : 'viewer denial'), async ({ page }) => {
    const id = Number(process.env.PLAYWRIGHT_AUDIT_DOCUMENT_ID);
    const login = owner ? credentials : {
      email: process.env.PLAYWRIGHT_VIEWER_EMAIL ?? '', password: process.env.PLAYWRIGHT_ROLE_PASSWORD ?? '',
    };
    test.skip(!id || !login.email || !login.password, 'Requires a private document with a view event in the isolated tenant');
    await signIn(page, login.email, login.password);
    const response = page.waitForResponse(result => result.request().method() === 'GET' && result.url() === apiBase + '/audit/' + id);
    await page.goto('/audit/' + id);
    const status = (await response).status();
    if (owner) {
      expect(status).toBe(200);
      await expect(page.getByText('Mở tài liệu', { exact: true })).toBeVisible();
    } else {
      expect([403, 404]).toContain(status);
      await expect(page.getByRole('alert').filter({ hasText: 'không có quyền xem' })).toBeVisible();
      await expect(page.getByText('Mở tài liệu', { exact: true })).toHaveCount(0);
    }
  });
}
