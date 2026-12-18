import { expect, test, type Page } from '@playwright/test';

async function studio(page: Page, formMode: boolean, docx: boolean, publish = true) {
  const requests: string[] = [];
  const publications: unknown[] = [];
  await page.addInitScript(role => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'fixture' }, user: { id: 1, role, email: 'admin@example.test' },
    tenant: { id: 1, name: 'Test' }, permissions: ['document_types:read'],
  })), publish ? 'super_admin' : 'admin');
  await page.route('**/api/v1/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    requests.push(path);
    let data: unknown = [];
    if (path.endsWith('/dynamic-form-capabilities')) data = {
      dynamic_forms: true, docx_template: docx, erp_integration: false, form_workflow_conditions: false,
    };
    if (path.endsWith('/configuration')) data = {
      documentType: { id: 1, name: 'Đề nghị', code: 'DN' }, configuration: { lock_version: 0 },
    };
    if (path.includes('/form-definitions/by-document-type/')) data = null;
    if (path.includes('/document-templates/by-document-type/')) data = { versions: [] };
    if (path.endsWith('/releases')) data = [{
      id: 9, version_no: 1, lock_version: 7, status: 'DRAFT',
      creation_mode: formMode ? 'FORM_ONLY' : 'UPLOAD_ONLY',
      base_workflow_id: 12, template_version_id: 4, form_schema_version_id: 5,
    }];
    if (path.endsWith('/publish')) publications.push(request.postDataJSON());
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/document-types/1/configure');
  await page.getByRole('tab', { name: 'Kiểm tra và phát hành', exact: true }).click();
  const button = page.getByRole('button', { name: 'Phát hành', exact: true });
  await expect(button).toBeVisible();
  return { requests, publications, button };
}

test('no optional integration requests when disabled, first publish sends lock zero', async ({ page }) => {
  const { requests, publications, button } = await studio(page, false, false);
  await expect(page.getByRole('tab', { name: /DOCX|ERP|Quy trình/ })).toHaveCount(0);
  expect(requests.filter(url => /document-templates|integration-|workflow-plan/.test(url))).toEqual([]);
  await expect(page.getByRole('combobox', { name: 'Cách tạo hồ sơ', exact: true })).toBeDisabled();
  await button.click();
  await expect.poll(() => publications).toEqual([{
    expected_lock_version: 7, expected_configuration_lock_version: 0, idempotency_key: expect.any(String),
  }]);
});

test('missing pinned versions cannot be replaced by client defaults at publish', async ({ page }) => {
  const { button, publications } = await studio(page, true, true);
  await expect(page.getByRole('tab', { name: 'Mẫu DOCX', exact: true })).toBeVisible();
  await expect(button).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Kiểm tra bản phát hành', exact: true })).toBeDisabled();
  expect(publications).toEqual([]);
});

test('read-only users cannot publish', async ({ page }) => {
  const { button } = await studio(page, false, false, false);
  await expect(button).toBeDisabled();
});

test('mobile configuration keeps keyboard-selected tabs in view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await studio(page, false, true);
  const first = page.getByRole('tab', { name: 'Tổng quan' });
  const last = page.getByRole('tab', { name: 'Phiên bản', exact: true });
  await first.focus();
  await page.keyboard.press('End');
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 0.95 });
  await page.keyboard.press('Home');
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport({ ratio: 0.95 });
});
