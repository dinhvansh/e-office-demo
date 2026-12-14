import { expect, test } from '@playwright/test';

const session = {
  tokens: { accessToken: 'workflow-layout-mode' },
  user: { id: 1, email: 'admin@example.test', full_name: 'Admin User', role: 'super_admin' },
  tenant: { id: 1, name: 'Workflow Studio', plan: 'test', status: 'active' },
  permissions: [],
};

const assignment = [{ assignment_type: 'USER', user_id: 1 }];
const steps = [
  {
    id: 701,
    step_order: 1,
    order_in_block: 1,
    workflow_block_id: 501,
    step_name: 'Pháp chế',
    step_type: 'APPROVAL',
    completion_mode: 'ALL',
    minimum_required: null,
    assignments: assignment,
    due_in_days: 2,
    is_required: true,
  },
  {
    id: 702,
    step_order: 2,
    order_in_block: 1,
    workflow_block_id: 502,
    step_name: 'Giám đốc',
    step_type: 'USB_TOKEN_SIGN',
    completion_mode: 'ALL',
    minimum_required: null,
    assignments: assignment,
    due_in_days: 2,
    is_required: true,
  },
];

test('chuyển luồng tuần tự sang song song toàn luồng', async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem('esign.auth', JSON.stringify(value)), session);
  let requestedMode: unknown;
  let workflow = {
    id: 88,
    name: 'Phê duyệt hợp đồng',
    description: '',
    is_active: false,
    steps,
    blocks: [
      { id: 501, block_order: 1, name: 'Pháp chế', completion_mode: 'ALL', minimum_required: null, steps: [steps[0]] },
      { id: 502, block_order: 2, name: 'Giám đốc', completion_mode: 'ALL', minimum_required: null, steps: [steps[1]] },
    ],
  };

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname.endsWith('/roles/my-permissions')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    }
    if (url.pathname.endsWith('/workflows/88/layout-mode') && method === 'POST') {
      requestedMode = route.request().postDataJSON();
      const parallelSteps = steps.map((step, index) => ({
        ...step,
        workflow_block_id: 900,
        order_in_block: index + 1,
      }));
      workflow = {
        ...workflow,
        steps: parallelSteps,
        blocks: [{
          id: 900,
          block_order: 1,
          name: 'Xử lý song song',
          completion_mode: 'ALL',
          minimum_required: null,
          steps: parallelSteps,
        }],
      };
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ workflow }) });
    }
    if (url.pathname.endsWith('/workflows/88') && method === 'GET') {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ workflow }) });
    }
    if (url.pathname.endsWith('/users/active')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify([{ id: 1, full_name: 'Admin User', email: 'admin@example.test' }]) });
    }
    if (url.pathname.endsWith('/departments') || url.pathname.endsWith('/document-types')) {
      return route.fulfill({ contentType: 'application/json', body: '[]' });
    }
    if (url.pathname.endsWith('/positions')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ positions: [] }) });
    }
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  });

  await page.goto('/workflows/88/configure');
  const sequential = page.getByRole('button', { name: 'Chọn loại luồng Tuần tự' });
  const parallel = page.getByRole('button', { name: 'Chọn loại luồng Song song' });
  await expect(sequential).toHaveAttribute('aria-pressed', 'true');

  await parallel.click();
  const confirmation = page.getByRole('dialog');
  await expect(confirmation.getByRole('heading', { name: 'Chuyển sang luồng song song?' })).toBeVisible();
  await confirmation.getByRole('button', { name: 'Chuyển loại luồng' }).click();

  await expect.poll(() => requestedMode).toEqual({ mode: 'PARALLEL' });
  await expect(parallel).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Tất cả bước hoàn tất', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Số khối xử lý', { exact: true }).locator('..').getByText('1', { exact: true }),
  ).toBeVisible();
});
