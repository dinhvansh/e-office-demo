import { expect, test, type Page } from "@playwright/test";

const credentials = {
  email: process.env.PLAYWRIGHT_EMAIL ?? "",
  password: process.env.PLAYWRIGHT_PASSWORD ?? "",
};
const viewerCredentials = {
  email: process.env.PLAYWRIGHT_VIEWER_EMAIL ?? "viewer.matrix@acme.local",
  password: process.env.PLAYWRIGHT_ROLE_PASSWORD ?? "",
};
const apiBase = process.env.PLAYWRIGHT_API_BASE_URL ?? "http://127.0.0.1:4010/api/v1";

async function callApi(page: Page, path: string, init: RequestInit = {}) {
  return page.evaluate(async ({ apiBase, path, init }) => {
    const raw = window.localStorage.getItem("esign.auth");
    const token = raw ? JSON.parse(raw)?.tokens?.accessToken : undefined;
    const response = await fetch(`${apiBase}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init.headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    return { status: response.status, body: await response.json() };
  }, { apiBase, path, init });
}

test("UAT roles: admin creates a custom role in UI and its permissions persist", async ({ page }) => {
  test.skip(!credentials.email || !credentials.password, "PLAYWRIGHT_EMAIL and PLAYWRIGHT_PASSWORD are required for real UAT data");

  const suffix = Date.now().toString();
  const name = `UAT Role ${suffix}`;

  await page.goto("/login");
  await page.getByLabel("Email").fill(credentials.email);
  await page.locator('input[type="password"]').fill(credentials.password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/, { timeout: 25000 });
  await expect(page.getByRole('tab', { name: 'Bàn làm việc' })).toBeVisible({ timeout: 25000 });

  await page.goto("/roles");
  await page.getByRole("tab", { name: "Vai trò hệ thống" }).click();
  await page.getByRole("button", { name: "Tạo vai trò mới" }).click();
  await page.locator("#name").fill(name);
  await page.locator("#description").fill("UAT custom role lifecycle");
  const grant = page.getByRole("dialog").getByRole("switch", { name: "Vai trò · Xem", exact: true });
  await grant.click();
  await expect(grant).toBeChecked();
  await page.getByRole("dialog").getByRole("button", { name: "Tạo", exact: true }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();

  const roles = await callApi(page, "/roles");
  expect(roles.status).toBe(200);
  const role = roles.body.data.find((item: { name: string }) => item.name === name);
  expect(role).toMatchObject({ name, description: "UAT custom role lifecycle", is_system: false });

  expect(role.role_permissions).toEqual([
    expect.objectContaining({ permission: expect.objectContaining({ resource: "roles", action: "read" }) }),
  ]);

  const duplicate = await callApi(page, "/roles", {
    method: "POST",
    body: JSON.stringify({ name, description: "Duplicate must be rejected" }),
  });
  expect(duplicate.status).toBe(400);

  const deleted = await callApi(page, `/roles/${role.id}`, { method: "DELETE" });
  expect(deleted.status).toBe(200);
  const missing = await callApi(page, `/roles/${role.id}`);
  expect(missing.status).toBe(404);
});

test("UAT RBAC: Viewer may read Roles but cannot manage them through direct URL or API", async ({ page }) => {
  test.skip(!viewerCredentials.password, "PLAYWRIGHT_ROLE_PASSWORD is required for the seeded role persona");

  await page.goto("/login");
  await page.getByLabel("Email").fill(viewerCredentials.email);
  await page.locator('input[type="password"]').fill(viewerCredentials.password);
  await page.locator('button[type="submit"]').click();
  // Viewer authentication competes with browser artifact tests in the full
  // suite; wait for the completed redirect rather than treating a busy test
  // backend as a failed RBAC assertion.
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  await expect(page.getByRole('tab', { name: 'Bàn làm việc' })).toBeVisible({ timeout: 25000 });

  await page.goto("/roles");
  await expect(page).toHaveURL(/\/roles$/);
  await page.getByRole("tab", { name: "Vai trò hệ thống" }).click();
  await expect(page.getByRole("button", { name: "Tạo vai trò mới" })).toHaveCount(0);

  const create = await callApi(page, "/roles", {
    method: "POST",
    body: JSON.stringify({ name: `Viewer must not create ${Date.now()}` }),
  });
  expect(create.status).toBe(403);
});
