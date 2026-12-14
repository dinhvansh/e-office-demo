import { expect, test } from "@playwright/test";

const password =
  process.env.DEMO_ADMIN_PASSWORD ?? process.env.PLAYWRIGHT_PASSWORD;

test("Admin edits repeating-table columns on a dedicated screen", async ({
  page,
}) => {
  test.skip(!password, "Local UAT credential is required");
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@acme.local");
  await page.locator('input[type="password"]').fill(password!);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/document-types");
  const configurationActions = page.getByRole("button", {
    name: /^Cấu hình nghiệp vụ /,
  });
  await expect(configurationActions.first()).toBeVisible();
  const labels = await configurationActions.evaluateAll((items) =>
    items.map((item) => item.getAttribute("aria-label") ?? ""),
  );
  const paymentName = process.env.E2E_PAYMENT_NAME;
  const paymentIndex = labels.findIndex(label =>
    paymentName ? label.includes(paymentName) : /thanh toán|payment/i.test(label),
  );
  expect(paymentIndex, "Payment document type fixture is required").toBeGreaterThanOrEqual(0);
  await configurationActions.nth(paymentIndex).click();
  await page.getByRole("tab", { name: "Dynamic Form" }).click();
  const editArray = page.getByRole("button", { name: "Cấu hình Chi tiết hóa đơn", exact: true });
  await expect(editArray).toBeVisible();
  await editArray.click();

  await expect(page.getByText(/Thiết kế bảng ·/)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Các cột trong bảng")).toBeVisible();
  await expect(page.getByRole("button", { name: "Thêm cột" })).toBeVisible();
  await expect(page.getByText("Nâng cao · Stable key").first()).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Áp dụng vào form" }),
  ).toBeVisible();
  await expect(page.locator("#array-children")).toHaveCount(0);
  await page.screenshot({
    path: "../docs/ux/evidence/dynamic-form-admin-columns-desktop.png",
    fullPage: true,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Thêm cột" })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "../docs/ux/evidence/dynamic-form-admin-columns-mobile.png",
    fullPage: true,
  });
});
