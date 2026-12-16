import { expect, test, type Page } from '@playwright/test';

const payment = { id: 7, code: 'PAYMENT', name: 'Đề nghị thanh toán', creation_mode: 'FORM_ONLY', release_version: 2 };
const contract = { id: 8, code: 'CONTRACT', name: 'Hợp đồng', creation_mode: 'UPLOAD_OR_FORM', upload_target: 'sign_request', release_version: 1 };

async function fixture(page: Page, options: { enabled?: boolean; empty?: boolean; failCreate?: boolean; readOnly?: boolean } = {}) {
  const writes: unknown[] = [];
  await page.addInitScript(readOnly => localStorage.setItem('esign.auth', JSON.stringify({
    user: { id: 1, email: 'fixture@example.test', full_name: 'Fixture Admin', role: 'admin' },
    tenant: { id: 1, name: 'Workspace kiểm thử', plan: 'test', status: 'active' },
    tokens: { accessToken: 'ui-fixture' },
    permissions: readOnly ? ['documents:read'] : ['documents:read', 'documents:create'],
  })), Boolean(options.readOnly));
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path.endsWith('/roles/my-permissions')) {
      data = (options.readOnly ? ['read'] : ['create', 'read']).map(action => ({ resource: 'documents', action }));
    }
    if (path.endsWith('/notifications/unread-count')) data = { count: 0 };
    if (path.endsWith('/dynamic-form-capabilities')) {
      data = { dynamic_forms: options.enabled !== false, docx_template: true, form_workflow_conditions: false, erp_integration: false };
    } else if (path.endsWith('/form-instances/available-document-types')) {
      data = options.empty ? [] : [payment, contract];
    } else if (path.endsWith('/form-instances') && route.request().method() === 'POST') {
      writes.push(route.request().postDataJSON());
      if (options.failCreate) {
        return route.fulfill({ status: 400, json: { success: false, error: { message: 'Không thể tạo bản nháp' } } });
      }
      data = { id: 42 };
    } else if (path.endsWith('/form-instances/42')) {
      data = { id: 42, status: 'DRAFT', lock_version: 1, user_input_json: {}, computed_json: {}, release: { version_no: 2 }, form_schema_version: { compiled_schema_json: { definition: { version: 1, sections: [] } } } };
    }
    return route.fulfill({ status: route.request().method() === 'POST' && path.endsWith('/form-instances') ? 201 : 200, json: { success: true, data } });
  });
  return writes;
}

test('disabled feature preserves the PDF fallback without creating a draft', async ({ page }) => {
  const writes = await fixture(page, { enabled: false });
  await page.goto('/requests/create');
  await expect(page.getByText('Biểu mẫu chưa được bật')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tải lên PDF' })).toBeVisible();
  expect(writes).toHaveLength(0);
});

test('empty published catalog preserves the PDF fallback', async ({ page }) => {
  await fixture(page, { empty: true });
  await page.goto('/requests/create');
  await expect(page.getByText('Chưa có biểu mẫu nào được phát hành')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tải lên PDF' })).toBeVisible();
});

test('published types show the correct entry modes and create the selected draft', async ({ page }) => {
  const writes = await fixture(page);
  await page.goto('/requests/create');
  await expect(page.getByText(payment.name, { exact: true })).toBeVisible();
  await expect(page.getByText(contract.name, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tải lên PDF' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Mở biểu mẫu' }).first().click();
  await expect(page).toHaveURL(/\/requests\/drafts\/42$/);
  expect(writes).toEqual([{ document_type_id: 7 }]);
});

test('failed draft creation stays on picker and re-enables the action', async ({ page }) => {
  const writes = await fixture(page, { failCreate: true });
  await page.goto('/requests/create');
  const action = page.getByRole('button', { name: 'Mở biểu mẫu' }).first();
  await action.click();
  await expect(page.getByText('Không thể tạo bản nháp')).toBeVisible();
  await expect(action).toBeEnabled();
  await expect(page).toHaveURL(/\/requests\/create$/);
  expect(writes).toHaveLength(1);
});

test('picker is usable at mobile width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await page.goto('/requests/create');
  await expect(page.getByRole('button', { name: 'Mở biểu mẫu' }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('published picker stays usable when the viewport changes', async ({ page }) => {
  const writes = await fixture(page);
  await page.goto('/requests/create');
  const actions = page.getByRole('button', { name: 'Mở biểu mẫu' });
  await expect(actions).toHaveCount(2);
  for (const [width, height] of [
    [360, 800], [390, 844], [430, 932], [768, 1024],
    [1366, 768], [1648, 928], [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByText(payment.name, { exact: true })).toBeVisible();
    for (const action of await actions.all()) {
      await action.click({ trial: true });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), String(width)).toBeLessThanOrEqual(width);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: (process.env.CATALOG_EVIDENCE || 'test-results') + '/request-picker-' + width + 'x' + height + '.png', animations: 'disabled' });
  }
  expect(writes).toHaveLength(0);
});

test('login stays disabled until hydration and never defaults to a GET submission', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    await page.goto('/login');
    await expect(page.locator('form').filter({ has: page.locator('input[type=password]') })).toHaveAttribute('method', 'post');
    await expect(page.getByLabel('Email')).toBeDisabled();
    await expect(page.locator('input[type=password]')).toBeDisabled();
    await expect(page.locator('button[type=submit]')).toBeDisabled();
  } finally {
    await context.close();
  }
});

for (const sameTenant of [true, false]) {
  test('refresh retries only the original session, same tenant = ' + sameTenant, async ({ page }) => {
    await fixture(page);
    await page.route('**/api/v1/auth/demo-access', route => route.fulfill({ status: 404, json: { success: false } }));
    let refreshes = 0;
    const attempts: string[] = [];
    await page.route('**/api/v1/auth/refresh', async route => {
      refreshes++;
      await route.fulfill({ json: { success: true, data: {
        tokens: { accessToken: 'new-fixture' }, user: { id: 1, role: 'admin' },
        tenant: { id: sameTenant ? 1 : 2, name: 'Sandbox' },
      } } });
    });
    await page.route('**/api/v1/form-instances/available-document-types?catalog=1', async route => {
      const token = route.request().headers().authorization;
      attempts.push(token);
      if (token === 'Bearer new-fixture') return route.fulfill({ json: { success: true, data: [payment] } });
      await route.fulfill({ status: 401, json: { success: false } });
    });
    await page.goto('/requests/create');
    if (sameTenant) {
      await expect(page.getByText(payment.name, { exact: true })).toBeVisible();
      expect(attempts).toEqual(['Bearer ui-fixture', 'Bearer new-fixture']);
    } else {
      await expect(page).toHaveURL(/\/login/);
      await expect(page.getByLabel('Email')).toBeEnabled();
      expect(attempts).toEqual(['Bearer ui-fixture']);
    }
    expect(refreshes).toBe(1);
  });
}

test('search, mode and keyboard navigation keep the published list usable', async ({ page }) => {
  const writes = await fixture(page);
  await page.goto('/requests/create');
  const search = page.getByRole('searchbox', { name: 'Tìm loại hồ sơ' });
  await search.fill('de nghi');
  await expect(page.getByText(payment.name, { exact: true })).toBeVisible();
  await expect(page.getByText(contract.name, { exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Tất cả' }).press('End');
  await expect(page.getByText('Không tìm thấy loại hồ sơ phù hợp.')).toBeVisible();
  await page.getByRole('button', { name: 'Đặt lại bộ lọc' }).click();
  await page.getByRole('tab', { name: 'Tải PDF' }).click();
  await expect(page.getByText(payment.name, { exact: true })).toHaveCount(0);
  await expect(page.getByText(contract.name, { exact: true })).toBeVisible();
  expect(writes).toHaveLength(0);
});

test('a failed catalog read retries safely and repeated clicks create only one draft', async ({ page }) => {
  const writes = await fixture(page);
  await page.route('**/api/v1/form-instances/available-document-types?catalog=1',
    route => route.fulfill({ status: 503, json: { success: false } }), { times: 1 });
  await page.goto('/requests/create');
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await page.getByRole('button', { name: 'Mở biểu mẫu' }).first().evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page).toHaveURL(/\/requests\/drafts\/42$/);
  expect(writes).toEqual([{ document_type_id: 7 }]);
});

test('a denied draft refreshes the catalog without retrying the write or leaking server messages', async ({ page }) => {
  await fixture(page);
  let revoked = false;
  let posts = 0;
  await page.route('**/api/v1/form-instances/available-document-types?catalog=1',
    route => route.fulfill({ json: { success: true, data: revoked ? [contract] : [payment, contract] } }));
  await page.route('**/api/v1/form-instances', route => {
    revoked = true;
    posts++;
    return route.fulfill({ status: 403, json: { success: false, error: { message: 'private diagnostic' } } });
  });
  await page.goto('/requests/create');
  await page.getByRole('button', { name: 'Mở biểu mẫu' }).first().click();
  await expect(page.getByText('Bạn không còn quyền tạo loại hồ sơ này.')).toBeVisible();
  await expect(page.getByText(payment.name, { exact: true })).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('private diagnostic');
  expect(posts).toBe(1);
});

for (const signing of [true, false]) {
  test('PDF handoff rechecks allowed types for ' + (signing ? 'signing' : 'library'), async ({ page }) => {
    const writes = await fixture(page);
    const item = signing ? contract : {
      ...contract, id: 9, name: 'Quy chế', code: 'QC', creation_mode: 'UPLOAD_ONLY', upload_target: 'document_upload',
    };
    await page.route('**/api/v1/form-instances/available-document-types?catalog=1',
      route => route.fulfill({ json: { success: true, data: [item] } }));
    await page.route('**/api/v1/document-types?purpose=*',
      route => route.fulfill({ json: { success: true, data: [{ ...item, is_active: true }] } }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/requests/create');
    await expect(page.getByRole('button', { name: 'Mở biểu mẫu' })).toHaveCount(signing ? 1 : 0);
    await page.getByRole('button', { name: 'Tải lên PDF' }).click();
    const target = signing ? '/sign-requests/create' : '/documents';
    await expect(page).toHaveURL(target + '?catalogType=' + item.id);
    if (!signing) {
      await expect(page.getByText('Tải PDF · Quy chế')).toBeVisible();
      await page.locator('#file-upload-input').setInputFiles({
        name: 'quy-che.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4'),
      });
    }
    const choice = page.getByRole('combobox').filter({ hasText: item.name }).first();
    await expect(choice).toBeVisible();
    await choice.scrollIntoViewIfNeeded();
    await choice.focus();
    await expect(choice).toBeFocused();
    await expect(choice).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    // Radix hides the trigger from the accessibility tree while its modal listbox is open.
    const expanded = page.getByRole('combobox', { includeHidden: true }).filter({ hasText: item.name }).first();
    await expect(expanded).toHaveAttribute('aria-expanded', 'true');
    const menu = page.getByRole('listbox');
    await expect(menu).toBeVisible();
    const rect = await menu.boundingBox();
    expect(rect!.x).toBeGreaterThanOrEqual(0);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(390);
    await page.keyboard.press('Escape');
    await expect(choice).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(writes).toHaveLength(0);
    await page.goto(target + '?catalogType=999');
    await expect(page.getByRole('combobox').filter({ hasText: item.name })).toHaveCount(0);
    await expect(page.getByText('Tải PDF · Quy chế')).toHaveCount(0);
  });
}

test('reader without create access never requests the catalog or sees a launch action', async ({ page }) => {
  const writes = await fixture(page, { readOnly: true });
  let reads = 0;
  page.on('request', request => {
    if (request.url().includes('/form-instances/available-document-types')) reads++;
  });
  await page.goto('/requests/create');
  await expect(page.getByText('Bạn chưa có quyền tạo hồ sơ')).toBeVisible();
  await expect(page.getByRole('button', { name: /Tải lên PDF|Mở biểu mẫu/ })).toHaveCount(0);
  expect(reads).toBe(0);
  expect(writes).toHaveLength(0);
});

test('M2.10 catalog keeps the same creation modes in English on mobile and desktop', async ({ page }) => {
  const writes = await fixture(page);
  await page.addInitScript(() => localStorage.setItem('esign.locale', 'en'));
  await page.goto('/requests/create');
  const tabs = page.getByRole('tablist', { name: 'How to start' });
  for (const width of [390, 768, 1366, 1920]) {
    await page.setViewportSize({ width, height: 844 });
    await tabs.getByRole('tab', { name: 'All' }).press('End');
    await expect(tabs.getByRole('tab', { name: 'Upload PDF' })).toBeFocused();
    await expect(page.getByText('1 request type', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Upload PDF' })).toHaveCount(1);
    await tabs.getByRole('tab', { name: 'Upload PDF' }).press('Home');
    await expect(page.getByRole('button', { name: 'Open form' })).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(writes).toEqual([]);
});
