import { expect, test, type Page } from "@playwright/test";

const credentials = {
  email: process.env.PLAYWRIGHT_EMAIL ?? "",
  password: process.env.PLAYWRIGHT_PASSWORD ?? "",
};
const apiBase = process.env.PLAYWRIGHT_API_BASE_URL ?? "http://127.0.0.1:4010/api/v1";

async function callApi(page: Page, path: string, init: RequestInit = {}) {
  return page.evaluate(async ({ apiBase, path, init }) => {
    const raw = window.localStorage.getItem("esign.auth");
    const accessToken = raw ? JSON.parse(raw)?.tokens?.accessToken : undefined;
    const response = await fetch(`${apiBase}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
    });
    return { status: response.status, body: await response.json() };
  }, { apiBase, path, init });
}

test("UAT master data: department lifecycle is reflected in the organization UI", async ({ page }) => {
  test.skip(!credentials.email || !credentials.password, "PLAYWRIGHT_EMAIL and PLAYWRIGHT_PASSWORD are required for real UAT data");

  const suffix = Date.now().toString();
  const name = `UAT Department ${suffix}`;
  const code = `UAT${suffix.slice(-6)}`;

  await page.goto("/login");
  await page.getByLabel("Email").fill(credentials.email);
  await page.locator('input[type="password"]').fill(credentials.password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/, { timeout: 30000 });
  await expect(page.getByRole('tab', { name: 'Bàn làm việc' })).toBeVisible({ timeout: 30000 });

  const created = await callApi(page, "/departments", {
    method: "POST",
    body: JSON.stringify({ name, code, description: "UAT lifecycle record" }),
  });
  expect(created.status).toBe(201);
  const departmentId = created.body.data.id as number;

  const duplicate = await callApi(page, "/departments", {
    method: "POST",
    body: JSON.stringify({ name: `${name} duplicate`, code }),
  });
  expect(duplicate.status).toBe(400);

  await page.goto("/departments");
  await expect(page).toHaveURL(/\/organization$/);
  const chart = page.getByRole('region', { name: 'Sơ đồ tổ chức' });
  await chart.getByText(name, { exact: true }).click();
  await expect(chart.getByRole('group', { name: 'Nhân sự phòng ' + name })).toContainText('Chưa có thành viên hoạt động');
  await chart.getByRole('button', { name: 'Chi tiết phòng ' + name }).click();
  await expect(page.getByRole('dialog')).toContainText(name);
  await page.keyboard.press('Escape');
  await page.getByRole("tab", { name: "Danh sách" }).click();
  await expect(page.getByRole("button", { name: new RegExp(name) })).toBeVisible();

  const deactivated = await callApi(page, `/departments/${departmentId}`, {
    method: "PUT",
    body: JSON.stringify({ is_active: false }),
  });
  expect(deactivated.status).toBe(200);

  await expect.poll(async () => (await callApi(page, `/departments/${departmentId}`)).body.data.is_active).toBe(false);
  await page.reload();
  // Inactive departments remain visible in both views.
  await expect(chart.getByText(name, { exact: true }).locator('xpath=ancestor::button')).toContainText('Tạm dừng');
  await page.getByRole("tab", { name: "Danh sách" }).click();
  await expect(page.getByRole("button", { name: new RegExp(name) })).toBeVisible();
  await page.screenshot({ path: "test-results/uat-master-data-department-disabled.png", fullPage: true });

  const reactivated = await callApi(page, `/departments/${departmentId}`, {
    method: "PUT",
    body: JSON.stringify({ is_active: true }),
  });
  expect(reactivated.status).toBe(200);
  await expect.poll(async () => (await callApi(page, `/departments/${departmentId}`)).body.data.is_active).toBe(true);
  await page.reload();
  await page.getByRole("tab", { name: "Danh sách" }).click();
  await expect(page.getByRole("button", { name: new RegExp(name) })).toBeVisible();

  const deleted = await callApi(page, `/departments/${departmentId}`, { method: "DELETE" });
  expect(deleted.status).toBe(200);
  const missing = await callApi(page, `/departments/${departmentId}`);
  expect(missing.status).toBe(404);
});
