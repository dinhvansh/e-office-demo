import { expect, test, type Page } from '@playwright/test';

const record = {
  id: 12, code: 'HD', name: 'Hợp đồng dịch vụ', category: 'contract', is_active: true, _count: { documents: 18 },
  numbering_rules: [{ pattern: '{TYPE}-{AUTO}', last_number: 41 }],
};
const visibility = {
  default_visibility_scope: 'department', default_security_level: 'confidential',
  auto_assign_creator_department: true, force_private_on_create: false,
};
const policy = {
  visibility, acl_templates: [{ id: 'acl', subject_type: 'specific_role', subject_id: 8, permissions: ['CREATE', 'VIEW'], is_active: true }],
  advanced_policies: [], legacy_rules: { deny_roles: ['external'] },
};

async function setup(page: Page, extra = ['update'], failRead = false, failSave = false) {
  const permissions = ['read', ...extra].map(action => 'document_types:' + action);
  await page.addInitScript(auth => localStorage.setItem('esign.auth', JSON.stringify(auth)), {
    permissions, tokens: { accessToken: 'document-type-fixture' },
    tenant: { id: 1, name: 'Minh An', status: 'active', plan: 'enterprise' },
    user: { id: 7, role: 'user', full_name: 'Nguyễn An', email: 'an@example.test' },
  });
  const writes: { path: string; body: unknown }[] = [];
  await page.route('**/api/v1/**', route => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/v1', '');
    if (path === '/roles/my-permissions') return route.fulfill({ json: { data: permissions.map(item => ({ resource: 'document_types', action: item.split(':')[1] })) } });
    if (req.method() !== 'GET') {
      writes.push({ path, body: req.postDataJSON() });
      if (path.startsWith('/settings/') && failSave) {
        failSave = false;
        return route.fulfill({ status: 503, json: { success: false, error: 'Không lưu được' } });
      }
      return route.fulfill({ json: { success: true, data: record } });
    }
    if (path === '/settings/document-type-policy/12') {
      if (failRead) {
        failRead = false;
        return route.fulfill({ status: 503, json: { success: false } });
      }
      return route.fulfill({ json: { success: true, data: policy } });
    }
    return route.fulfill({ json: path === '/document-types' ? [record] : path.includes('notifications') ? { notifications: [], count: 0 } : [] });
  });
  await page.goto('/document-types');
  await expect(page.getByRole('button', { name: record.name })).toBeVisible({ timeout: 20000 });
  return writes;
}

test('document type details preserve drafts and show a live number across viewports', async ({ page }) => {
  const writes = await setup(page);
  await page.getByText('18 văn bản', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Mã *', { exact: true })).toHaveAttribute('readonly', '');
  await dialog.getByLabel('Tên *', { exact: true }).fill('Hợp đồng đã sửa');
  for (const [width, height] of [[1366,768],[390,844],[360,800],[430,932],[768,1024],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    await expect(dialog.getByRole('button', { name: 'Cập nhật' })).toBeInViewport({ ratio: 1 });
    if (width === 1366 || width === 390) {
      await dialog.getByLabel('Danh mục').click();
      await expect(page.getByRole('option', { name: 'Nội bộ' })).toBeInViewport();
      await page.screenshot({ path: 'test-results/type-editor-' + width + '.png', animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
      await page.keyboard.press('Escape');
      await expect(dialog.getByLabel('Danh mục')).toBeFocused();
    }
  }
  await dialog.getByRole('tab', { name: 'Thông tin' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.locator('output')).toHaveText('HD-042');
  await dialog.getByRole('button', { name: '+ Dấu /' }).click();
  await expect(dialog.locator('output')).toHaveText('HD-042/');
  await dialog.getByLabel('Mẫu đánh số').fill(' ');
  await dialog.getByRole('button', { name: 'Cập nhật' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Nhập mẫu đánh số.');
  await dialog.getByLabel('Mẫu đánh số').fill('{TYPE}/{AUTO}');
  await dialog.getByRole('tab', { name: 'Thông tin' }).click();
  await expect(dialog.getByLabel('Tên *', { exact: true })).toHaveValue('Hợp đồng đã sửa');
  await dialog.getByRole('switch').click();
  await dialog.getByRole('button', { name: 'Cập nhật' }).click();
  expect(writes).toEqual([]);
  await dialog.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([{ path: '/document-types/12', body: { name: 'Hợp đồng đã sửa', numbering_pattern: '{TYPE}/{AUTO}', is_active: false } }]);
});

test('failed policy read blocks writes and a partial save retries only visibility without dropping ACLs', async ({ page }) => {
  const writes = await setup(page, ['update'], true, true);
  await page.getByRole('button', { name: record.name }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên *', { exact: true }).fill('Biên bản');
  await expect(dialog.getByRole('button', { name: 'Cập nhật' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Thử lại' }).click();
  await dialog.getByRole('tab', { name: 'Truy cập' }).click();
  await dialog.getByLabel('Phạm vi truy cập mặc định').click();
  await page.getByRole('option', { name: 'Chỉ người tạo' }).click();
  await dialog.getByRole('button', { name: 'Cập nhật' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Đã lưu thông tin');
  await dialog.getByRole('button', { name: 'Thử lưu lại' }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes.map(item => item.path)).toEqual(['/document-types/12', '/settings/document-type-policy/12', '/settings/document-type-policy/12']);
  expect(writes[2].body).toEqual({ ...policy, visibility: { ...visibility, default_visibility_scope: 'creator_only' } });
});

test('readers can inspect only, create permission alone never posts settings', async ({ page }) => {
  const writes = await setup(page, ['create']);
  const opener = page.getByRole('button', { name: record.name });
  await opener.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Tên *', { exact: true })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Cập nhật' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await page.getByRole('button', { name: 'Thêm loại văn bản', exact: true }).click();
  await dialog.getByLabel('Tên *', { exact: true }).fill('Tờ trình');
  await dialog.getByLabel('Mã *', { exact: true }).fill('TT');
  await page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: 'Tiếp tục sửa' }).click();
  await dialog.getByRole('button', { name: 'Tạo mới' }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes.map(item => item.path)).toEqual(['/document-types']);
});

test('concurrent visibility edits require reopening before another write', async ({ page }) => {
  const writes = await setup(page);
  await page.getByRole('button', { name: record.name }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: 'Truy cập' }).click();
  await dialog.getByLabel('Phạm vi truy cập mặc định').click();
  await page.getByRole('option', { name: 'Chỉ người tạo' }).click();
  await page.route('**/settings/document-type-policy/12', route => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({ json: { ...policy, visibility: { ...visibility, default_visibility_scope: 'private' } } });
  });
  await dialog.getByRole('button', { name: 'Cập nhật' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Phạm vi truy cập đã được thay đổi');
  expect(writes).toEqual([]);
});
