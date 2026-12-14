import { expect, test, type Page } from '@playwright/test';

const definition = { version: 1, sections: [{ id: 'general', title: 'Thông tin chung', columns: 2, fields: [] }] };

async function openBuilder(page: Page) {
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
  return savedKeys;
}

test('component palette searches Vietnamese, adds distinct fields and remains usable on mobile', async ({ page }) => {
  const savedKeys = await openBuilder(page);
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

test('table columns keep their keys, order and text limits across a mobile resize', async ({ page }) => {
  await openBuilder(page);
  await page.getByRole('button', { name: 'Thêm Bảng nhiều dòng', exact: true }).click();
  const add = page.getByRole('button', { name: 'Thêm cột', exact: true });
  await add.click();
  await page.locator('#column-label-0').fill('Sản phẩm');
  await page.locator('#column-max-0').fill('60');
  await add.click();
  await page.locator('#column-label-1').fill('Ghi chú');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Đưa Ghi chú lên', exact: true }).click();
  await expect(page.locator('#column-label-0')).toHaveValue('Ghi chú');
  await expect(page.locator('#column-max-1')).toHaveValue('60');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const saving = page.waitForRequest(request =>
    request.method() === 'PUT' && request.url().endsWith('/form-definition-versions/11'));
  await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();
  const saved = (await saving).postDataJSON().definition_json.sections[0].fields[0];
  expect(saved.width).toBe('FULL');
  for (const column of saved.children) expect(column).not.toHaveProperty('width');
  expect(saved).toMatchObject({
    type: 'ARRAY', key: 'form.bang_nhieu_dong',
    children: [
      { key: 'form.bang_nhieu_dong[].column_2', label: 'Ghi chú' },
      { key: 'form.bang_nhieu_dong[].column_1', label: 'Sản phẩm', validation: { max_length: 60 } },
    ],
  });
});

test('palette keeps Vietnamese search and keyboard destination across all viewport changes', async ({ page }) => {
  await openBuilder(page);
  const search = page.getByLabel('Tìm thành phần');
  const destination = page.getByRole('combobox', { name: 'Phần nhận thành phần' });
  await page.getByRole('button', { name: 'Thêm phần', exact: true }).click();
  await destination.focus();
  await destination.press('Enter');
  await expect(page.getByRole('option', { name: 'Phần 2' })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.getByRole('option', { name: 'Thông tin chung' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(destination).toHaveText('Thông tin chung');
  await expect(destination).toBeFocused();
  await search.fill('  CẤP   nha cung  ');
  const add = page.getByRole('button', { name: 'Thêm Dữ liệu tham chiếu', exact: true });
  for (const [width, height] of [[360,800],[390,844],[430,932],[768,1024],[1366,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    if (width < 1280) await page.getByRole('button', { name: 'Thành phần', exact: true }).click();
    await expect(add).toBeVisible();
    await expect(search).toHaveValue('  CẤP   nha cung  ');
    // Radix closes an open Select on resize. Let the new viewport paint before opening it.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await destination.press('Enter');
    const menu = page.getByRole('listbox');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('option')).toHaveCount(2);
    await expect(menu.getByRole('option', { name: 'Thông tin chung' })).toBeFocused();
    const box = await menu.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(height);
    await page.screenshot({ path: 'test-results/palette-open-' + width + '.png', animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(destination).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await add.press('Enter');
  await expect(page.locator('#studio-field-label')).toHaveValue('Dữ liệu tham chiếu');
});

test('canvas preserves the selected field across keyboard reorder, copy, delete and undo', async ({ page }) => {
  const saved = await openBuilder(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Thêm Số tiền').click();
  await button('Thêm Phòng ban').click();
  await expect.poll(() => saved.at(-1)).toEqual(['form.so_tien', 'form.phong_ban']);
  await button('Đưa Số tiền xuống').press('Enter');
  await expect.poll(() => saved.at(-1)).toEqual(['form.phong_ban', 'form.so_tien']);
  const label = page.locator('#studio-field-label');
  await expect(label).toHaveValue('Phòng ban');
  await expect(button('Cấu hình Phòng ban')).toContainText('Phòng ban');
  await expect(button('Cấu hình Số tiền')).toContainText('Số tiền');
  await button('Sao chép Phòng ban').press('Space');
  await expect(label).toHaveValue('Phòng ban (bản sao)');
  const keys = ['form.phong_ban', 'form.phong_ban_copy_1', 'form.so_tien'];
  await expect.poll(() => saved.at(-1)).toEqual(keys);
  await button('Xóa Phòng ban').click();
  await expect.poll(() => saved.at(-1)).toEqual(keys.slice(1));
  await expect(button('Cấu hình Số tiền')).toContainText('Số tiền');
  await button('Hoàn tác').click();
  await expect.poll(() => saved.at(-1)).toEqual(keys);
  await label.fill('Đơn vị nhận');
  await expect(button('Cấu hình Đơn vị nhận')).toContainText('Đơn vị nhận');
  await expect(button('Cấu hình Số tiền')).toContainText('Số tiền');
  await expect(button('Cấu hình Phòng ban')).toContainText('Phòng ban');
});

test('canvas keeps section identities distinct after deleting a middle section', async ({ page }) => {
  await openBuilder(page);
  const add = page.getByRole('button', { name: 'Thêm phần', exact: true });
  await add.click();
  await add.click();
  await page.getByLabel('Xóa phần Phần 2', { exact: true }).click();
  await add.click();
  await expect(page.getByLabel('Tên phần Phần 3', { exact: true })).toHaveCount(1);
  await expect(page.getByLabel('Tên phần Phần 4', { exact: true })).toHaveCount(1);
});

test('canvas keeps the selected field and its controls in view at seven widths', async ({ page }) => {
  await openBuilder(page);
  await page.getByRole('button', { name: 'Thêm Số tiền', exact: true }).click();
  for (const [width, height] of [[360,800],[390,844],[430,932],[768,1024],[1366,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    if (width === 360) {
      await page.getByRole('button', { name: 'Thành phần', exact: true }).locator('..')
        .getByRole('button', { name: 'Thiết kế', exact: true }).click();
    }
    const field = page.getByRole('button', { name: 'Cấu hình Số tiền', exact: true });
    await field.scrollIntoViewIfNeeded();
    await expect(field).toBeVisible();
    await expect(field.getByRole('button', { name: 'Sao chép Số tiền' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: 'test-results/form-canvas-' + width + '.png', animations: 'disabled' });
  }
});

test('canvas rejects undo if a new field has reused the deleted key', async ({ page }) => {
  const saved = await openBuilder(page);
  const add = page.getByRole('button', { name: 'Thêm Số tiền', exact: true });
  await add.click();
  await expect.poll(() => saved.at(-1)).toEqual(['form.so_tien']);
  await page.getByRole('button', { name: 'Xóa Số tiền', exact: true }).click();
  await expect.poll(() => saved.at(-1)).toEqual([]);
  await add.click();
  await page.getByRole('button', { name: 'Hoàn tác', exact: true }).click();
  await expect(page.getByText('Không thể hoàn tác vì phần hoặc mã trường đã thay đổi.')).toBeVisible();
  await expect.poll(() => saved.at(-1)).toEqual(['form.so_tien']);
});
