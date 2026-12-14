import { expect, test } from '@playwright/test';

const session = {
  tokens: { accessToken: 'workflow-studio-reorder' },
  user: { id: 1, email: 'admin@example.test', role: 'super_admin' },
  tenant: { id: 1, name: 'Workflow Studio', plan: 'test', status: 'active' },
  permissions: [],
};

test('Workflow Studio kéo node để lưu thứ tự Runtime V2 mới', async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem('esign.auth', JSON.stringify(value)), session);
  let reorderedIds: number[] = [];
  let avatarRequests = 0;
  let savedStep: { step_type?: string; assignments?: Array<{ user_id?: number }> } | undefined;
  let steps = [
    { id: 701, step_order: 1, step_name: 'Bước phê duyệt', step_type: 'APPROVAL', assignments: [{ assignment_type: 'USER', user_id: 1 }], due_in_days: 2, is_required: true },
    { id: 702, step_order: 2, step_name: 'Bước ký nội bộ', step_type: 'INTERNAL_ELECTRONIC_SIGN', assignments: [{ assignment_type: 'USER', user_id: 1 }], due_in_days: 2, is_required: true },
  ];
  const block = { id: 900, block_order: 1, name: 'Xử lý song song', completion_mode: 'ALL', minimum_required: null };

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname.endsWith('/roles/my-permissions')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    }
    if (url.pathname.endsWith('/workflows/77/blocks/900/steps/reorder') && method === 'POST') {
      const payload = route.request().postDataJSON() as { steps: Array<{ id: number; order_in_block: number }> };
      reorderedIds = payload.steps.map((step) => step.id);
      steps = payload.steps.map((item) => ({
        ...steps.find((step) => step.id === item.id)!,
        step_order: item.order_in_block,
        order_in_block: item.order_in_block,
        workflow_block_id: block.id,
      }));
      return route.fulfill({ contentType: 'application/json', body: '{}' });
    }
    if (url.pathname.endsWith('/workflows/steps/702') && method === 'PUT') {
      savedStep = route.request().postDataJSON() as typeof savedStep;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ step: { ...steps[0], assignments: savedStep?.assignments } }) });
    }
    if (url.pathname.endsWith('/workflows/77') && method === 'GET') {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ workflow: { id: 77, name: 'Quy trình kéo thả', description: '', is_active: false, steps, blocks: [{ ...block, steps }] } }) });
    }
    if (url.pathname.endsWith('/users')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify([
        { id: 1, full_name: 'Admin User', email: 'admin@example.test', avatar_url: null, position: { id: 1, name: 'Quản trị hệ thống' } },
        { id: 2, full_name: 'Phạm Thị Tài Chính', email: 'finance@example.test', avatar_url: 'stored-avatar', position: { id: 2, name: 'Chuyên viên tài chính' } },
      ]) });
    }
    if (url.pathname.endsWith('/users/2/avatar')) {
      avatarRequests += 1;
      return route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
    }
    if (url.pathname.endsWith('/departments') || url.pathname.endsWith('/document-types')) {
      return route.fulfill({ contentType: 'application/json', body: '[]' });
    }
    if (url.pathname.endsWith('/positions')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ positions: [] }) });
    }
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  });

  await page.goto('/workflows/77/configure');
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  await page.locator('[data-block-id="900"][data-branch-index="0"]').dragTo(page.locator('[data-block-id="900"][data-branch-index="1"]'));

  await expect.poll(() => reorderedIds).toEqual([702, 701]);
  await expect(page.locator('[data-block-id="900"][data-branch-index="0"]')).toContainText('Bước ký nội bộ');
  await expect(page.locator('[data-block-id="900"][data-branch-index="1"]')).toContainText('Bước phê duyệt');

  await page.getByRole('button', { name: 'Áp dụng & kích hoạt' }).click();
  await expect(page.getByRole('heading', { name: 'Xác nhận kích hoạt workflow' })).toBeVisible();
  await expect(page.getByText('Admin User')).toHaveCount(2);
  await expect(page.getByText('admin@example.test')).toHaveCount(2);
  await page.getByRole('button', { name: 'Thiết kế luồng' }).click();

  await page.locator('[data-block-id="900"][data-branch-index="0"]').click();
  const userPicker = page.getByRole('combobox', { name: 'Chọn người dùng' });
  await userPicker.click();
  const search = page.getByPlaceholder('Tìm theo tên hoặc email...');
  await expect(search).toBeFocused();
  await search.fill('missing@example.invalid');
  await expect(page.getByText('Không tìm thấy người dùng phù hợp.')).toBeVisible();
  await search.press('Escape');
  await expect(userPicker).toBeFocused();
  await expect(userPicker).toContainText('Admin User');
  await userPicker.press('Enter');
  await expect(search).toBeFocused();
  await search.fill('finance@example.test');
  const financeOption = page.getByRole('option').filter({ hasText: 'Phạm Thị Tài Chính' });
  await expect(financeOption).toContainText('finance@example.test');
  await expect(financeOption).toContainText('Chuyên viên tài chính');
  await financeOption.click();
  await expect(userPicker).toContainText('Phạm Thị Tài Chính');
  await expect(userPicker).toContainText('finance@example.test');
  await expect.poll(() => avatarRequests).toBeGreaterThan(0);
  await expect(page.getByText('Loại bước quyết định hành động trên trình ký.')).toBeVisible();

  await page.locator('header').getByRole('button', { name: 'Xem trước' }).click();
  await expect.poll(() => savedStep).toMatchObject({
    step_type: 'INTERNAL_ELECTRONIC_SIGN',
    assignments: [{ user_id: 2 }],
  });
  await expect(page.getByRole('heading', { name: 'Xác nhận kích hoạt workflow' })).toBeVisible();
});
