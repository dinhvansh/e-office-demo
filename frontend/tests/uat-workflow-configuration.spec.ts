import { expect, test, type Page } from '@playwright/test';

const credentials = { email: process.env.PLAYWRIGHT_EMAIL ?? '', password: process.env.PLAYWRIGHT_PASSWORD ?? '' };
const viewerCredentials = { email: process.env.PLAYWRIGHT_VIEWER_EMAIL ?? 'viewer.matrix@acme.local', password: process.env.PLAYWRIGHT_ROLE_PASSWORD ?? '' };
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
}

test('UAT Workflow Studio creates, configures and activates a Runtime V2 workflow', async ({ page }) => {
  test.skip(!credentials.email || !credentials.password, 'PLAYWRIGHT_EMAIL and PLAYWRIGHT_PASSWORD are required for real UAT data');
  const name = `UAT Workflow Studio ${Date.now()}`;
  await signIn(page, credentials.email, credentials.password);
  await page.goto('/workflows');
  await page.getByRole('button', { name: 'Tạo quy trình mới' }).click();
  await page.getByRole('button', { name: /Tạo từ đầu/ }).click();
  await expect(page).toHaveURL(/\/workflows\/\d+\/configure$/);
  const workflowId = Number(page.url().match(/\/workflows\/(\d+)\/configure$/)?.[1]);

  await page.getByLabel('Tên quy trình *').fill(name);
  await page.getByLabel('Mô tả').fill('UAT Runtime V2 sequential workflow');
  await page.locator('header').getByRole('button', { name: 'Tiếp tục' }).click();
  await expect(page.getByRole('heading', { name: 'Thêm bước' })).toBeVisible();
  await page.getByRole('button', { name: /Phê duyệt APPROVAL/ }).click();
  await page.getByRole('combobox').filter({ hasText: 'Chọn người dùng' }).click();
  await page.getByRole('option').last().click();
  await page.getByRole('button', { name: 'Thêm người xử lý' }).click();
  await page.getByRole('combobox', { name: 'Chọn người dùng 2' }).click();
  await page.getByRole('option').first().click();
  await page.locator('#step-description').fill('Đối chiếu tổng tiền trước khi duyệt');
  await page.getByRole('combobox', { name: 'Hoàn tất bước khi' }).click();
  await page.getByRole('option', { name: 'Một người bất kỳ' }).click();
  await page.getByRole('button', { name: 'Lưu bước' }).click();
  await expect(page.locator('header').getByRole('button', { name: 'Tiếp tục' })).toBeEnabled();
  await page.locator('header').getByRole('button', { name: 'Tiếp tục' }).click();
  await expect(page.getByRole('heading', { name: 'Xác nhận kích hoạt workflow' })).toBeVisible();
  await expect(page.getByText('Đối chiếu tổng tiền trước khi duyệt')).toBeVisible();
  await page.getByRole('button', { name: /Mô phỏng một lượt tại/ }).click();
  await expect(page.getByText('Đã hoàn thành lần chạy thử')).toBeVisible();
  const draft = await callApi(page, `/workflows/${workflowId}?review=1`);
  expect(draft.body.data.workflow.is_active).toBe(false);
  expect(draft.body.data.workflow.review.steps[0]).toMatchObject({ eligible: 2, required: 1, error: null });
  await page.getByRole('checkbox', { name: /Tôi đã kiểm tra/ }).check();
  await page.locator('header').getByRole('button', { name: 'Kích hoạt' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Kích hoạt', exact: true }).click();
  await expect(page).toHaveURL(/\/workflows$/);
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();

  const workflow = await callApi(page, `/workflows/${workflowId}`);
  expect(workflow.status).toBe(200);
  expect(workflow.body.data.workflow).toMatchObject({ name, is_active: true });
  expect(workflow.body.data.workflow.steps).toHaveLength(1);
  expect(workflow.body.data.workflow.steps[0].assignments).toHaveLength(2);
  expect(workflow.body.data.workflow.steps[0]).toMatchObject({ step_type: 'APPROVAL', completion_mode: 'ANY', description: 'Đối chiếu tổng tiền trước khi duyệt' });
  expect((await callApi(page, `/workflows/${workflowId}`, { method: 'DELETE' })).status).toBe(200);
});

test('UAT Workflow RBAC hides create and backend denies Viewer', async ({ page }) => {
  test.skip(!viewerCredentials.password, 'PLAYWRIGHT_ROLE_PASSWORD is required for the seeded role persona');
  await signIn(page, viewerCredentials.email, viewerCredentials.password);
  await page.goto('/workflows');
  await expect(page.getByRole('button', { name: 'Tạo quy trình mới' })).toHaveCount(0);
  const create = await callApi(page, '/workflows', { method: 'POST', body: JSON.stringify({ name: `Viewer workflow ${Date.now()}` }) });
  expect(create.status).toBe(403);
});
