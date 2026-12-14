import { expect, test } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const url = pathToFileURL(path.resolve(process.cwd(), '../docs/product/e-office-platform/prototype/index.html')).href;

test('prototype employee journey validates and tracks a synthetic request', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'Tạo yêu cầu', exact: true }).last().click();
  await page.getByRole('button', { name: 'Tạo bản nháp' }).first().click();
  await page.getByLabel('Số tiền (VND)').fill('0');
  await page.getByRole('button', { name: 'Kiểm tra & gửi' }).click();
  await expect(page.getByRole('status')).toContainText('lớn hơn 0');
  await page.getByLabel('Số tiền (VND)').fill('150000001');
  await page.getByRole('button', { name: 'Kiểm tra & gửi' }).click();
  await expect(page.getByText('CEO · Phê duyệt theo điều kiện')).toBeVisible();
  await page.getByRole('button', { name: 'Phê duyệt mô phỏng' }).click();
  await expect(page.getByRole('heading', { name: 'Theo dõi hồ sơ' })).toBeVisible();
});

test('prototype studio generation and review gate remain simulated', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'Studio', exact: true }).click();
  await page.getByRole('button', { name: 'AI Builder', exact: true }).first().click();
  await page.getByRole('button', { name: 'Sinh đề xuất mô phỏng' }).click();
  await expect(page.getByRole('heading', { name: 'Đề xuất giả lập' })).toBeVisible();
  await page.getByRole('button', { name: 'Kiểm thử bản nháp' }).click();
  await expect(page.getByRole('button', { name: 'Publish mô phỏng' })).toBeDisabled();
  await page.getByRole('button', { name: 'Validate mô phỏng' }).click();
  await page.getByRole('button', { name: 'Review mô phỏng' }).click();
  await expect(page.getByRole('button', { name: 'Publish mô phỏng' })).toBeEnabled();
});

test('prototype access simulation and responsive state navigation', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await page.getByRole('button', { name: 'Kiểm tra quyền', exact: true }).click();
  await page.getByRole('button', { name: 'Kiểm tra mô phỏng' }).click();
  await expect(page.locator('#accessResult')).toContainText('DENY (mô phỏng)');
  await page.getByLabel('Vai trò', { exact: true }).selectOption('Publisher');
  await page.getByRole('button', { name: 'Kiểm tra mô phỏng' }).click();
  await expect(page.locator('#accessResult')).toContainText('ALLOW (mô phỏng)');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel('Màn hình', { exact: true }).selectOption('catalog');
  await expect(page.getByRole('heading', { name: 'Danh mục yêu cầu' })).toBeVisible();
  await page.getByLabel('Trạng thái màn hình').selectOption('denied');
  await expect(page.getByText('Bạn không có quyền thực hiện thao tác này.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
