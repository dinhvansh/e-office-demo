import { expect, test } from '@playwright/test';

const definition = { version: 1, sections: [{ id: 'general', title: 'Thông tin chung', columns: 2, fields: [] }] };

test('component palette searches Vietnamese, adds distinct fields and remains usable on mobile', async ({ page }) => {
  let version = { id: 11, version_no: 1, status: 'DRAFT', definition_json: definition, definition_hash: 'palette-fixture', lock_version: 0, updated_at: new Date().toISOString() };
  const savedKeys: string[][] = [];
  await page.addInitScript(() => localStorage.setItem('esign.auth', JSON.stringify({ user: { id: 1, email: 'admin@example.test', full_name: 'Quản trị viên', role: 'admin' }, tenant: { id: 1, name: 'Workspace kiểm thử', plan: 'demo', status: 'active' }, tokens: { accessToken: 'ui-fixture' }, permissions: ['document_types:update', 'document_types:read'] })));
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path.endsWith('/dynamic-form-capabilities')) data = { dynamic_forms: true, docx_template: false, form_workflow_conditions: false, erp_integration: false };
    else if (path.endsWith('/configuration')) data = { documentType: { id: 1, code: 'PAYMENT', name: 'Đề nghị thanh toán', is_active: true }, configuration: { id: 1, lock_version: 0, current_release_id: null } };
    else if (path.includes('/form-definitions/by-document-type/')) data = { id: 1, code: 'PAYMENT', name: 'Đề nghị thanh toán', versions: [version] };
    else if (path.includes('/document-templates/by-document-type/')) data = null;
    else if (path.endsWith('/dependencies')) data = { compiled: true, field_catalog: [], computed_order: [], review_required_fields: [], dependency_manifest: {} };
    else if (path.endsWith('/form-definition-versions/11') && route.request().method() === 'PUT') {
      const body = route.request().postDataJSON();
      version = { ...version, definition_json: body.definition_json, lock_version: version.lock_version + 1 };
      savedKeys.push(body.definition_json.sections.flatMap((section: { fields: { key: string }[] }) => section.fields.map(field => field.key)));
      data = version;
    } else if (path.endsWith('/auth/me')) data = { id: 1, email: 'admin@example.test', role: 'admin' };
    await route.fulfill({ json: { success: true, data } });
  });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/document-types/1/configure');
  await page.getByRole('tab', { name: 'Dynamic Form', exact: true }).click();
  const search = page.getByLabel('Tìm thành phần');
  await search.fill('NHA CUNG CAP');
  await expect(page.getByRole('button', { name: 'Thêm Dữ liệu tham chiếu', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Thêm Số tiền', exact: true })).toHaveCount(0);
  await search.fill('khongtimthay');
  await expect(page.getByText(/Không tìm thấy thành phần phù hợp/)).toBeVisible();
  await page.getByRole('button', { name: 'Xóa tìm kiếm', exact: true }).click();
  await search.fill('so tien');
  await page.getByRole('button', { name: 'Thêm Số tiền', exact: true }).click();
  await expect(page.locator('#studio-field-label')).toHaveValue('Số tiền');
  await page.getByRole('button', { name: 'Thêm Số tiền', exact: true }).click();
  await expect.poll(() => savedKeys.some(keys => keys.includes('form.so_tien') && keys.includes('form.so_tien_2'))).toBe(true);
  await page.getByRole('button', { name: 'Xóa tìm kiếm', exact: true }).click();
  await page.screenshot({ path: '../docs/ux/evidence/dynamic-form-palette-upgrade-desktop.png', fullPage: true });
  for (const width of [390, 768, 1920]) {
    await page.setViewportSize({ width, height: width === 1920 ? 1080 : 844 });
    if (width < 1280) await page.getByRole('button', { name: 'Thành phần', exact: true }).click();
    await expect(search).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 390) {
      await search.fill('phong ban');
      await page.getByRole('button', { name: 'Thêm Phòng ban', exact: true }).click();
      await expect(page.locator('#studio-field-label')).toHaveValue('Phòng ban');
      await page.getByRole('button', { name: 'Thành phần', exact: true }).click();
      await page.getByRole('button', { name: 'Xóa tìm kiếm', exact: true }).click();
      await page.screenshot({ path: '../docs/ux/evidence/dynamic-form-palette-upgrade-mobile.png', fullPage: true });
    }
  }
});
