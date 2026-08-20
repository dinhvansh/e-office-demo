import { expect, test } from '@playwright/test';

const session = {
  tokens: { accessToken: 'workflow-parallel-blocks' },
  user: { id: 1, email: 'admin@example.test', full_name: 'Admin User', role: 'super_admin' },
  tenant: { id: 1, name: 'Workflow Studio', plan: 'test', status: 'active' },
  permissions: [],
};

const assignment = [{ assignment_type: 'USER', user_id: 1 }];
const step = (id: number, order: number, blockId: number, name: string) => ({
  id,
  step_order: order,
  order_in_block: blockId === 501 ? order : 1,
  workflow_block_id: blockId,
  step_name: name,
  step_type: 'APPROVAL',
  completion_mode: 'ALL',
  minimum_required: null,
  assignments: assignment,
  due_in_days: 2,
  is_required: true,
});

test('Workflow Studio hiển thị block song song và lưu MINIMUM_N', async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem('esign.auth', JSON.stringify(value)), session);
  const steps = [step(701, 1, 501, 'Pháp chế'), step(702, 2, 501, 'Tài chính'), step(703, 3, 502, 'Giám đốc')];
  const blocks = [
    { id: 501, block_order: 1, name: 'Thẩm định song song', completion_mode: 'ANY', minimum_required: null, steps: steps.slice(0, 2) },
    { id: 502, block_order: 2, name: 'Phê duyệt cuối', completion_mode: 'ALL', minimum_required: null, steps: steps.slice(2) },
  ];
  let savedBlock: Record<string, unknown> | null = null;

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname.endsWith('/roles/my-permissions')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    if (url.pathname.endsWith('/workflows/88') && method === 'GET') {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ workflow: { id: 88, name: 'Luồng hỗn hợp', description: '', is_active: false, steps, blocks } }) });
    }
    if (url.pathname.endsWith('/workflows/blocks/501') && method === 'PUT') {
      savedBlock = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ block: { ...blocks[0], ...savedBlock } }) });
    }
    if (url.pathname.endsWith('/users')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify([{ id: 1, full_name: 'Admin User', email: 'admin@example.test' }]) });
    if (url.pathname.endsWith('/departments') || url.pathname.endsWith('/document-types')) return route.fulfill({ contentType: 'application/json', body: '[]' });
    if (url.pathname.endsWith('/positions')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ positions: [] }) });
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  });

  await page.goto('/workflows/88/configure');
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  await expect(page.getByText('Thẩm định song song', { exact: true })).toBeVisible();
  await expect(page.getByText('Một bất kỳ', { exact: true })).toBeVisible();
  await expect(page.getByText('Pháp chế', { exact: true })).toBeVisible();
  await expect(page.getByText('Tài chính', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Chọn khối Thẩm định song song' }).click();
  await page.getByRole('combobox', { name: 'Chính sách hoàn tất khối' }).click();
  await page.getByRole('option', { name: 'Tối thiểu N nhánh hoàn tất' }).click();
  await page.getByRole('spinbutton', { name: 'Số nhánh tối thiểu' }).fill('2');
  await page.getByRole('button', { name: 'Lưu chính sách khối' }).click();

  await expect.poll(() => savedBlock).toMatchObject({
    name: 'Thẩm định song song',
    completion_mode: 'MINIMUM_N',
    minimum_required: 2,
  });
});
