import { expect, test, type Page } from '@playwright/test';

const payment = { id: 7, code: 'PAYMENT', name: 'Đề nghị thanh toán', creation_mode: 'FORM_ONLY', release_version: 2 };
const contract = { id: 8, code: 'CONTRACT', name: 'Hợp đồng', creation_mode: 'UPLOAD_OR_FORM', release_version: 1 };

async function fixture(page: Page, options: { enabled?: boolean; empty?: boolean; failCreate?: boolean } = {}) {
  const writes: unknown[] = [];
  await page.addInitScript(() => localStorage.setItem('esign.auth', JSON.stringify({
    user: { id: 1, email: 'fixture@example.test', full_name: 'Fixture Admin', role: 'admin' },
    tenant: { id: 1, name: 'Workspace kiểm thử', plan: 'test', status: 'active' },
    tokens: { accessToken: 'ui-fixture' },
    permissions: ['documents:read', 'documents:create'],
  })));
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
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
  await expect(page.getByText('Dynamic Form chưa được bật')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload PDF' })).toBeVisible();
  expect(writes).toHaveLength(0);
});

test('empty published catalog preserves the PDF fallback', async ({ page }) => {
  await fixture(page, { empty: true });
  await page.goto('/requests/create');
  await expect(page.getByText('Chưa có Dynamic Form được publish')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload PDF' })).toBeVisible();
});

test('published types show the correct entry modes and create the selected draft', async ({ page }) => {
  const writes = await fixture(page);
  await page.goto('/requests/create');
  await expect(page.getByText(payment.name, { exact: true })).toBeVisible();
  await expect(page.getByText(contract.name, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload PDF' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Mở Dynamic Form' }).first().click();
  await expect(page).toHaveURL(/\/requests\/drafts\/42$/);
  expect(writes).toEqual([{ document_type_id: 7 }]);
});

test('failed draft creation stays on picker and re-enables the action', async ({ page }) => {
  const writes = await fixture(page, { failCreate: true });
  await page.goto('/requests/create');
  const action = page.getByRole('button', { name: 'Mở Dynamic Form' }).first();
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
  await expect(page.getByRole('button', { name: 'Mở Dynamic Form' }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('published picker stays usable when the viewport changes', async ({ page }) => {
  const writes = await fixture(page);
  await page.goto('/requests/create');
  const actions = page.getByRole('button', { name: 'Mở Dynamic Form' });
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
    await page.screenshot({ path: 'test-results/request-picker-' + width + 'x' + height + '.png', animations: 'disabled' });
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
    await page.route('**/api/v1/form-instances/available-document-types', async route => {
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
