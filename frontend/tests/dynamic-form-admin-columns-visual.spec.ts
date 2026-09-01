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
  const paymentIndex = Math.max(
    0,
    labels.findIndex((label) => /thanh toán|payment/i.test(label)),
  );
  await configurationActions.nth(paymentIndex).click();
  await page.getByRole("tab", { name: "Dynamic Form" }).click();
  await page.getByRole("button", { name: /Chi tiết hóa đơn/i }).click();
  const editArray = page
    .getByRole("button", { name: /Sửa .*hóa đơn/i })
    .first();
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
