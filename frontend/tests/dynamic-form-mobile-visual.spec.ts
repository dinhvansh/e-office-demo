import { expect, test } from '@playwright/test';

const password = process.env.DEMO_ADMIN_PASSWORD ?? process.env.PLAYWRIGHT_PASSWORD;

test('Dynamic Form payment draft is usable on desktop and mobile', async ({ page }) => {
  test.skip(!password, 'Local UAT credential is required');

  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@acme.local');
  await page.locator('input[type="password"]').fill(password!);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.setViewportSize({ width: 1366, height: 768 });
  const draftId = process.env.E2E_PAYMENT_DRAFT_ID ?? '4';
  expect(draftId).toMatch(/^[1-9]\d*$/);
  await page.goto('/requests/drafts/' + draftId);
  await expect(page.getByText('Dynamic Form #' + draftId)).toBeVisible();
  await expect(page.locator('input[type="date"], input[type="datetime-local"], input[type="time"]')).toHaveCount(0);
  await page.keyboard.press('F2');
  await expect(page.getByText('01', { exact: true })).toBeVisible();

  const accountingDate = page.getByRole('button', { name: /Accounting Date/i });
  await accountingDate.click();
  await expect(page.getByText('T2', { exact: true })).toBeVisible();
  await page.screenshot({ path: '../docs/ux/evidence/dynamic-form-date-picker-desktop.png', fullPage: true });
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByText(/Bước 1\//)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lưu nháp' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Tạo PDF|Lưu trước/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: '../docs/ux/evidence/dynamic-form-mobile-wizard-390.png', fullPage: true });
});
