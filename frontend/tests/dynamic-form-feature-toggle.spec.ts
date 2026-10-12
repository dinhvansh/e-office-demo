import { expect, test, type Page } from '@playwright/test';

async function fixture(page: Page, role: string) {
  let enabled = false;
  let rejectUpdate = false;
  let writes = 0;
  await page.addInitScript((role) => localStorage.setItem('esign.auth', JSON.stringify({ user: { id: 1, email: 'fixture@example.test', role }, tenant: { id: 1, name: 'Workspace kiểm thử' }, tokens: { accessToken: 'ui-fixture' }, permissions: ['document_type_release:read'] })), role);
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path.endsWith('/dynamic-form-capabilities')) {
      if (route.request().method() === 'PUT') {
        writes++;
        if (rejectUpdate) return route.fulfill({ status: 403, json: { success: false, error: { message: 'Không có quyền thay đổi tính năng' } } });
        enabled = route.request().postDataJSON().dynamic_forms;
      }
      data = { dynamic_forms: enabled, docx_template: false, form_workflow_conditions: false, erp_integration: false };
    } else if (path.endsWith('/document-types')) data = [{ id: 1, name: 'Đề nghị thanh toán', code: 'PAYMENT', is_active: true, numbering_rules: [], _count: { documents: 0 } }];
    await route.fulfill({ json: { success: true, data } });
  });
  return { rejectNextUpdate: () => { rejectUpdate = true; }, writeCount: () => writes };
}

for (const role of ['admin', 'super_admin']) {
test(`${role} toggles Dynamic Form, configuration entry updates and state survives page reload`, async ({ page }) => {
  await fixture(page, role);
  await page.goto('/document-types');
  const toggle = page.getByRole('switch', { name: 'Thiết kế biểu mẫu · Dynamic Form' });
  await expect(toggle).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Cấu hình nghiệp vụ Đề nghị thanh toán', exact: true })).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(page.getByRole('button', { name: 'Cấu hình nghiệp vụ Đề nghị thanh toán', exact: true })).toBeVisible();
  await page.reload();
  await expect(toggle).toBeChecked();
  await page.screenshot({ path: '../docs/ux/evidence/dynamic-form-admin-toggle-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(toggle).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '../docs/ux/evidence/dynamic-form-admin-toggle-mobile.png', fullPage: true });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Cấu hình nghiệp vụ Đề nghị thanh toán', exact: true })).toHaveCount(0);
});

}

test('failed update keeps the old state and explains how to retry', async ({ page }) => {
  const setup = await fixture(page, 'admin');
  setup.rejectNextUpdate();
  await page.goto('/document-types');
  const toggle = page.getByRole('switch', { name: 'Thiết kế biểu mẫu · Dynamic Form' });
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(page.getByText('Lưu không thành công. Trạng thái chưa thay đổi; vui lòng thử lại.')).toBeVisible();
  await expect(toggle).not.toBeChecked();
  expect(setup.writeCount()).toBe(1);
});

test('non-admin does not see a feature management switch', async ({ page }) => {
  await fixture(page, 'user');
  await page.goto('/document-types');
  await expect(page.getByText('Đề nghị thanh toán', { exact: true })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Thiết kế biểu mẫu · Dynamic Form' })).toHaveCount(0);
});
