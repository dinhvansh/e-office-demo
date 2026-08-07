import { expect, test, type Page, type Route } from '@playwright/test';

type WorkflowFixture = {
  id: number;
  name: string;
  description: string | null;
  is_active: boolean;
  approval_mode?: unknown;
  steps: Array<Record<string, unknown>>;
};

const authSession = {
  tokens: { accessToken: 'approval-mode-ui' },
  user: { id: 1, email: 'admin@example.test', role: 'super_admin' },
  tenant: { id: 1, name: 'Approval Mode', plan: 'test', status: 'active' },
  permissions: [],
};

async function authenticate(page: Page) {
  await page.addInitScript((session) => {
    window.localStorage.setItem('esign.auth', JSON.stringify(session));
  }, authSession);
}

async function mockWorkflowAdminApi(
  page: Page,
  workflows: WorkflowFixture[],
  onWrite?: (route: Route) => Promise<void>,
) {
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.pathname.endsWith('/roles/my-permissions')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    }
    if (url.pathname.endsWith('/workflows') && method === 'GET') {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ workflows }) });
    }
    const workflowMatch = url.pathname.match(/\/workflows\/(\d+)$/);
    if (workflowMatch && method === 'GET') {
      const selected = workflows.find((item) => item.id === Number(workflowMatch[1]));
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ workflow: selected }) });
    }
    if (url.pathname.includes('/workflows') && ['POST', 'PUT'].includes(method) && onWrite) {
      return onWrite(route);
    }
    if (url.pathname.endsWith('/users') || url.pathname.endsWith('/departments')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify([]) });
    }
    if (url.pathname.endsWith('/positions')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ positions: [] }) });
    }
    if (url.pathname.endsWith('/document-types')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify([]) });
    }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({}) });
  });
}

function workflow(id: number, approvalMode?: unknown): WorkflowFixture {
  return {
    id,
    name: `Quy trình ${id}`,
    description: 'Kiểm thử chế độ duyệt',
    is_active: true,
    approval_mode: approvalMode,
    steps: [],
  };
}

test('workflow mới chỉ dùng tuần tự và không cho chọn parallel', async ({ page }) => {
  let submittedPayload: Record<string, unknown> | undefined;
  await authenticate(page);
  await mockWorkflowAdminApi(page, [], async (route) => {
    submittedPayload = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 99, ...submittedPayload }) });
  });

  await page.goto('/workflows');
  await page.getByRole('button', { name: 'Tạo quy trình mới' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: /Tạo từ đầu/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Dùng mẫu có sẵn/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Nhân bản quy trình/ })).toBeVisible();
  await expect(dialog.getByLabel('Chế độ duyệt')).toHaveCount(0);
  await expect(dialog.getByText('Duyệt song song')).toHaveCount(0);
  await dialog.getByRole('button', { name: /Tạo từ đầu/ }).click();
  await expect.poll(() => submittedPayload?.name).toMatch(/^Quy trình mới \d+$/);
  await expect(page).toHaveURL(/\/workflows\/99\/configure$/);
});

test('workflow legacy parallel không làm UI expose chế độ parallel', async ({ page }) => {
  const fixture = workflow(21, 'parallel');
  await authenticate(page);
  await mockWorkflowAdminApi(page, [fixture]);

  await page.goto('/workflows');
  await expect(page.getByText('Duyệt song song')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sửa Quy trình 21' }).click();
  await expect(page).toHaveURL(/\/workflows\/21\/configure$/);
});

test('workflow tuần tự và workflow legacy thiếu mode đều load về tuần tự khi edit', async ({ page }) => {
  await authenticate(page);
  await mockWorkflowAdminApi(page, [workflow(22, 'sequential'), workflow(23)]);

  await page.goto('/workflows');
  await expect(page.getByRole('button', { name: 'Sửa Quy trình 22' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sửa Quy trình 23' })).toBeVisible();
  await expect(page.getByText('Duyệt song song')).toHaveCount(0);
});

test('preview đóng khóa tương tác trước khi mở Workflow Studio', async ({ page }) => {
  const fixture = workflow(24, 'sequential');
  fixture.steps = [{
    id: 1,
    step_order: 1,
    step_name: 'Phê duyệt',
    step_type: 'APPROVAL',
    assignments: [{ assignment_type: 'USER', user_id: 1 }],
    due_in_days: 2,
    is_required: true,
  }];
  await authenticate(page);
  await mockWorkflowAdminApi(page, [fixture]);

  await page.goto('/workflows');
  await page.getByText('Quy trình 24', { exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cấu hình quy trình' }).click();

  await expect(page).toHaveURL(/\/workflows\/24\/configure$/);
  await expect(page.locator('header').getByRole('button', { name: 'Quay lại' })).toBeEnabled();
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).pointerEvents)).not.toBe('none');
  await page.locator('header').getByRole('button', { name: 'Quay lại' }).click();
  await expect(page).toHaveURL(/\/workflows$/);
});

async function preparePreview(page: Page, approvalMode: unknown) {
  const steps = [1, 2, 3].map((id) => ({
    id,
    step_name: `Bước ${id}`,
    step_type: 'APPROVAL',
    assignments: [{ assignment_type: 'USER', user_id: id }],
    approver_name: `Người duyệt ${id}`,
    approver_email: `approver${id}@example.test`,
    due_in_days: 2,
    is_required: true,
  }));

  await authenticate(page);
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/roles/my-permissions')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    }
    if (url.includes('/document-types?purpose=sign_request')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify([{
        id: 7,
        name: 'Hợp đồng',
        code: 'HD',
        default_workflow_id: 12,
        allow_workflow_override: false,
        is_active: true,
      }]) });
    }
    if (url.includes('/workflows/12')) {
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ workflow: { approval_mode: approvalMode, steps } }),
      });
    }
    if (url.includes('/workflows') || url.includes('/external-orgs')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify([]) });
    }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify([]) });
  });

  await page.goto('/sign-requests/create');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'approval-mode-preview.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n'),
  });
  await page.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Hợp đồng (HD)' }).click();
  await page.getByRole('button', { name: /Tiếp tục/ }).click();
  return page.getByRole('heading', { name: 'Luồng xử lý' }).locator('xpath=../..');
}

test('preview tuần tự thể hiện các bước chạy lần lượt', async ({ page }) => {
  const preview = await preparePreview(page, 'sequential');
  await expect(preview.getByText('Tuần tự', { exact: true })).toBeVisible();
  await expect(preview.getByText('Các bước được kích hoạt lần lượt theo thứ tự.')).toBeVisible();
  await expect(preview.getByText('Đồng thời')).toHaveCount(0);
});

test('preview legacy song song vẫn chỉ hiển thị tuần tự', async ({ page }) => {
  const preview = await preparePreview(page, 'parallel');
  await expect(preview.getByText('Tuần tự', { exact: true })).toBeVisible();
  await expect(preview.getByText('Các bước được kích hoạt lần lượt theo thứ tự.')).toBeVisible();
  await expect(preview.getByText('Đồng thời', { exact: true })).toHaveCount(0);
});

test('giá trị legacy thiếu hoặc không hợp lệ fallback về tuần tự', async ({ page }) => {
  const preview = await preparePreview(page, 'legacy-value');
  await expect(preview.getByText('Tuần tự', { exact: true })).toBeVisible();
  await expect(preview.getByText('Đồng thời')).toHaveCount(0);
});
