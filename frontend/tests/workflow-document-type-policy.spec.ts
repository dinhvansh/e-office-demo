import { expect, test } from '@playwright/test';

const session = {
  tokens: { accessToken: 'workflow-document-type-policy' },
  user: { id: 1, email: 'admin@example.test', full_name: 'Admin User', role: 'super_admin' },
  tenant: { id: 1, name: 'Workflow Studio', plan: 'test', status: 'active' },
  permissions: [],
};

test('Workflow Studio owns document type mapping and request-time customization policy', async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem('esign.auth', JSON.stringify(value)), session);
  let savedPolicy: { document_type_id?: number | null; allow_workflow_override?: boolean } | undefined;

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname.endsWith('/roles/my-permissions')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    }
    if (url.pathname.endsWith('/workflows/77') && method === 'GET') {
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          workflow: {
            id: 77,
            name: 'Quy trình hợp đồng',
            description: '',
            document_type_id: 3,
            allow_workflow_override: true,
            is_active: false,
            steps: [],
          },
        }),
      });
    }
    if (url.pathname.endsWith('/workflows/77') && method === 'PUT') {
      savedPolicy = route.request().postDataJSON() as typeof savedPolicy;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ workflow: { id: 77 } }) });
    }
    if (url.pathname.endsWith('/document-types')) {
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 3, name: 'Hợp đồng', default_workflow_id: 77, allow_workflow_override: true },
          { id: 4, name: 'Công văn', default_workflow_id: null, allow_workflow_override: false },
        ]),
      });
    }
    if (url.pathname.endsWith('/users/active') || url.pathname.endsWith('/departments')) {
      return route.fulfill({ contentType: 'application/json', body: '[]' });
    }
    if (url.pathname.endsWith('/positions')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ positions: [] }) });
    }
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  });

  await page.goto('/workflows/77/configure');
  const override = page.getByRole('checkbox', { name: /Cho phép chỉnh sửa luồng khi tạo trình ký/ });
  await expect(override).toBeChecked();
  await override.uncheck();
  await page.locator('header').getByRole('button', { name: 'Lưu nháp' }).click();

  await expect.poll(() => savedPolicy).toMatchObject({
    document_type_id: 3,
    allow_workflow_override: false,
  });
});

test('dirty workflow stays editable on cancel and wizard navigation saves before design', async ({ page }) => {
  await page.addInitScript(value => localStorage.setItem('esign.auth', JSON.stringify(value)), session);
  const saved: unknown[] = [];
  let workflow = { id: 77, name: 'Bản gốc', is_active: false, steps: [], document_type_id: 3 };
  await page.route('**/api/v1/**', route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith('/workflows/77')) {
      if (req.method() === 'PUT') {
        saved.push(req.postDataJSON());
        workflow = { ...workflow, ...req.postDataJSON() };
      }
      return route.fulfill({ json: { workflow } });
    }
    if (path.endsWith('/releases')) return route.fulfill({ json: [
      { id: 91, status: 'DRAFT', base_workflow_id: 78, form_schema_version_id: 5 },
      { id: 92, status: 'DRAFT', base_workflow_id: 77, form_schema_version_id: 5 },
    ] });
    return route.fulfill({ json: [] });
  });
  await page.goto('/workflows/77/configure?releaseId=91');
  const name = page.getByLabel('Tên quy trình *');
  await name.fill('Quy trình mới');
  await page.locator('header').getByRole('button', { name: 'Quay lại' }).click();
  await page.getByRole('button', { name: 'Ở lại' }).click();
  await expect(name).toHaveValue('Quy trình mới');
  expect(saved).toEqual([]);
  await page.getByRole('button', { name: 'Thiết kế luồng' }).click();
  await expect(page.getByRole('heading', { name: 'Thêm bước' })).toBeVisible();
  expect(saved).toEqual([expect.objectContaining({ name: 'Quy trình mới', document_type_id: 3 })]);
  await expect(page.getByText(/Release context/)).toHaveCount(0);
});
