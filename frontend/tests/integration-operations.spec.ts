import { expect, test, type Page } from '@playwright/test';

const sizes = [[360, 800], [390, 844], [430, 932], [768, 1024], [1366, 768], [1648, 928], [1920, 1080]];
async function capture(page: Page, name: string, width: number) {
  if (!process.env.ERP_UI_EVIDENCE || ![390, 1366].includes(width)) return;
  await page.screenshot({ path: 'test-results/erp-' + name + '-' + width + '.png',
    animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
}

async function fixture(page: Page, grants: string[], initial = 'UNKNOWN_COMMIT') {
  const permissions = ['documents:read', 'document_types:read', ...grants];
  await page.addInitScript(permissions => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'fixture' }, user: { id: 1, role: 'user', email: 'test@example.test', full_name: 'Nguyễn An' },
    tenant: { id: 1, name: 'Demo' }, permissions,
  })), permissions);
  const writes: string[] = [];
  let status = initial;
  let failed = false;
  await page.route('**/api/v1/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let data: unknown = [];
    if (request.method() !== 'GET') {
      writes.push(path);
      expect(request.postDataJSON()).toEqual({});
    }
    if (path.endsWith('/roles/my-permissions')) data = permissions.map(value => {
      const [resource, action] = value.split(':');
      return { resource, action };
    });
    if (path.endsWith('/dynamic-form-capabilities')) data = {
      dynamic_forms: true, docx_template: false, erp_integration: true, form_workflow_conditions: false,
    };
    if (path.endsWith('/configuration')) data = {
      documentType: { id: 1, name: 'Đề nghị', code: 'DN' }, configuration: { lock_version: 0 },
    };
    if (path.includes('/form-definitions/by-document-type/')) data = null;
    if (path.endsWith('/integration-connections')) data = [
      { id: 1, name: 'ERP thử nghiệm', status: 'ACTIVE', sandbox_available: true, base_url: 'https://sandbox.example.test', credential_reference: '••••' },
      { id: 2, name: 'ERP tạm tắt', status: 'DISABLED', base_url: 'https://inactive.example.test', credential_reference: '••••' },
      { id: 3, name: 'ERP đang dùng', status: 'ACTIVE', sandbox_available: false, base_url: 'https://live.example.test', credential_reference: '••••' },
    ];
    if (path.endsWith('/test-sandbox')) data = { reachable: writes.length > 1 };
    if (path.endsWith('/documents/1/flow')) return route.fulfill({ json: {
      document: { id: 1, title: 'Đề nghị mua hàng', status: 'completed', document_number: 'MH-001', owner: { id: 1, name: 'Nguyễn An' } },
      can_download: false, can_share: false, activities: [], steps: [],
    } });
    if (path.endsWith('/comments')) data = { comments: [] };
    if (path.endsWith('/attachments')) data = { attachments: [], can_upload: false };
    if (path.endsWith('/form-context')) data = null;
    if (path.endsWith('/integration-status')) {
      if (failed) return route.fulfill({ status: 503, json: { error: 'PRIVATE' } });
      data = {
        id: 8, status, attempt_count: 1, updated_at: '2026-12-17T08:00:00Z',
        steps: [
          { id: 3, step_type: 'CREATE_EXTERNAL_DOCUMENT', status, attempt_count: 1 },
          { id: 4, step_type: 'PERSIST_EXTERNAL_REFERENCES', status: 'PENDING', attempt_count: 0 },
          { id: 5, step_type: 'UPLOAD_FINAL_PDF', status: 'PENDING', attempt_count: 0 },
        ],
        references: [{ id: 1, reference_key: 'ERP_ID', classification: 'SENSITIVE', reference_value: 'PRIVATE' }],
        history: [{ id: 7, status: 'RETRYABLE_FAILED', attempt_count: 2, updated_at: '2026-12-16T08:00:00Z' }],
      };
    }
    if (path.endsWith('/retry') || path.endsWith('/reconcile')) status = 'PENDING';
    return route.fulfill({ json: { success: true, data } });
  });
  return { writes, fail: (next: boolean) => { failed = next; } };
}

test('sandbox health check is explicit and recovers from a sanitized failure', async ({ page }) => {
  const { writes } = await fixture(page, ['integration_mapping:manage']);
  await page.goto('/document-types/1/configure');
  await page.getByRole('tab', { name: 'Tích hợp ERP', exact: true }).click({ timeout: 30000 });
  const probe = page.getByRole('button', { name: 'Kiểm tra sandbox' });
  await expect(probe).toHaveCount(1);
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await probe.evaluate(button => button.scrollIntoView({ block: 'center' }));
    await capture(page, 'sandbox', width);
    await expect(probe).toBeInViewport({ ratio: .95 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
  expect(writes).toEqual([]);
  await probe.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'Sandbox chưa phản hồi' })).toBeVisible();
  await probe.click();
  await expect(page.getByText('Đã kết nối với sandbox.')).toBeVisible();
  expect(writes).toEqual(Array(2).fill('/api/v1/integration-connections/1/test-sandbox'));
});

test('only a confirmed lookup can handle an uncertain commit', async ({ page }) => {
  const { writes, fail } = await fixture(page, ['integration_reference:read_all', 'integration_operation:retry', 'integration_operation:reconcile']);
  await page.goto('/documents/1/flow');
  const reconcile = page.getByRole('button', { name: 'Đối soát với ERP' });
  await expect(reconcile).toBeVisible({ timeout: 30000 });
  await expect(page.getByText('PRIVATE')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Thử lại bước lỗi' })).toHaveCount(0);
  await page.getByText('Các lần đồng bộ trước (1)').click();
  await expect(page.getByText(/Có thể thử lại · 2 lần/)).toBeVisible();
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.getByText('Đồng bộ ERP', { exact: true }).evaluate(title => {
      title.style.scrollMarginTop = '105px';
      title.scrollIntoView({ block: 'start' });
    });
    await capture(page, 'recovery', width);
    await reconcile.click();
    const confirm = page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' });
    await expect(confirm).toBeInViewport({ ratio: .95 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.keyboard.press('Escape');
    await expect(reconcile).toBeFocused();
  }
  expect(writes).toEqual([]);
  fail(true);
  await page.getByRole('button', { name: 'Cập nhật trạng thái' }).click();
  await expect(page.getByText('Không thể tải trạng thái ERP')).toBeVisible();
  await expect(reconcile).toHaveCount(0);
  fail(false);
  await page.getByRole('alert').filter({ hasText: 'Không thể tải trạng thái ERP' }).getByRole('button').click();
  await reconcile.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click();
  await expect(reconcile).toHaveCount(0);
  expect(writes).toEqual(['/api/v1/integration-sync-records/8/reconcile']);
});

test('read access alone cannot replay a failure', async ({ page }) => {
  const { writes } = await fixture(page, ['integration_reference:read_all'], 'RETRYABLE_FAILED');
  await page.goto('/documents/1/flow');
  await expect(page.getByText('Đồng bộ ERP', { exact: true })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole('button', { name: /Thử lại bước lỗi|Đối soát với ERP/ })).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('authorized retry queues just the failed step', async ({ page }) => {
  const { writes } = await fixture(page, ['integration_reference:read_all', 'integration_operation:retry'], 'RETRYABLE_FAILED');
  await page.goto('/documents/1/flow');
  await page.getByRole('button', { name: 'Thử lại bước lỗi' }).click({ timeout: 30000 });
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click();
  await expect(page.getByRole('button', { name: 'Thử lại bước lỗi' })).toHaveCount(0);
  await expect(page.getByText('Đang chờ', { exact: true }).first()).toBeVisible();
  expect(writes).toEqual(['/api/v1/integration-sync-records/8/retry']);
});

test('mapping editor submits system, entered and computed values in their canonical zones', async ({ page }) => {
  await fixture(page, ['integration_mapping:manage']);
  await page.route('**/document-types/1/releases', route => route.fulfill({ json: { data: [
    { id: 8, version_no: 1, status: 'DRAFT', lock_version: 1, form_schema_version_id: 9 },
  ] } }));
  await page.route('**/form-definition-versions/9', route => route.fulfill({ json: { data: { compiled_schema_json: {
    field_catalog: [{ key: 'purchase.vendor', type: 'TEXT' }, { key: 'purchase.total', type: 'COMPUTED', read_only: true }],
  } } } }));
  await page.route('**/integration-mapping-versions', route => route.fulfill({ json: { data: { id: 77 } } }));
  await page.goto('/document-types/1/configure');
  await page.getByRole('tab', { name: 'Tích hợp ERP', exact: true }).click({ timeout: 30000 });
  const add = page.getByRole('button', { name: 'Field mapping' });
  await add.click();
  const inputs = page.getByPlaceholder('Target field, ví dụ vendorCode');
  await inputs.nth(1).fill('vendor');
  const choose = inputs.nth(1).locator('..').getByRole('combobox');
  await choose.click();
  await page.getByRole('option', { name: /purchase.vendor/ }).click();
  await add.click();
  await inputs.nth(2).fill('total');
  await inputs.nth(2).locator('..').getByRole('combobox').click();
  await page.getByRole('option', { name: /purchase.total/ }).click();
  const posted = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/integration-mapping-versions'));
  await page.getByRole('button', { name: 'Tạo Mapping draft' }).click();
  expect((await posted).postDataJSON().request_mapping.create).toEqual({
    documentNumber: { from_system: 'document.document_number' },
    vendor: { from_form: 'user_input.purchase.vendor' }, total: { from_form: 'computed.purchase.total' },
  });
});
