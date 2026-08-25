import { expect, test } from '@playwright/test';

const session = {
  tokens: { accessToken: 'my-tasks-skipped' },
  user: { id: 7, email: 'worker@example.test', full_name: 'Người xử lý', role: 'user' },
  tenant: { id: 2, name: 'Workflow Tasks', plan: 'test', status: 'active' },
  permissions: [],
};

test('Công việc của tôi giữ lịch sử Bỏ qua nhưng không còn nút hành động', async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem('esign.auth', JSON.stringify(value)), session);
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/roles/my-permissions')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    }
    if (url.pathname.endsWith('/approvals/my-tasks')) {
      const common = {
        document_id: 101,
        document_number: 'VB-101',
        document_title: 'Hợp đồng đã đủ điều kiện',
        document_type: { id: 3, name: 'Hợp đồng', code: 'HD' },
        owner: { id: 4, email: 'owner@example.test', full_name: 'Người tạo' },
        status: 'skipped',
        next_action: 'VIEW_STATUS',
        skip_reason: 'BLOCK_POLICY_SATISFIED',
        created_at: '2026-08-20T00:00:00.000Z',
      };
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          tasks: [
            { ...common, task_type: 'approval', task_id: 51, workflow_step: 'Pháp chế' },
            { ...common, task_type: 'signing', task_id: 52, sign_request_id: 61, signing_order: 1 },
          ],
          pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
          statistics: { total: 2, approval_pending: 0, signing_pending: 0, completed: 0 },
        }),
      });
    }
    if (url.pathname.endsWith('/document-types')) {
      return route.fulfill({ contentType: 'application/json', body: '[]' });
    }
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  });

  await page.goto('/my-tasks');

  const desktopTable = page.locator('table');
  await expect(desktopTable.getByText('Bỏ qua', { exact: true })).toHaveCount(2);
  await expect(desktopTable.getByText('Không còn cần xử lý vì quy trình đã đạt điều kiện hoàn tất.')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Phê duyệt' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ký ngay' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Xem' })).toHaveCount(2);
});

test('công việc ký đã hoàn thành mở trang chi tiết thay vì quay lại danh sách', async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem('esign.auth', JSON.stringify(value)), session);
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/roles/my-permissions')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    }
    if (url.pathname.endsWith('/approvals/my-tasks')) {
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          tasks: [{
            task_type: 'signing',
            task_id: 52,
            sign_request_id: 61,
            document_id: 101,
            document_number: 'VB-101',
            document_title: 'Hợp đồng đã ký',
            document_type: { id: 3, name: 'Hợp đồng', code: 'HD' },
            owner: { id: 4, email: 'owner@example.test', full_name: 'Người tạo' },
            status: 'signed',
            next_action: 'VIEW_STATUS',
            created_at: '2026-08-20T00:00:00.000Z',
          }],
          pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
          statistics: { total: 1, approval_pending: 0, signing_pending: 0, completed: 1 },
        }),
      });
    }
    if (url.pathname.endsWith('/document-types')) {
      return route.fulfill({ contentType: 'application/json', body: '[]' });
    }
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  });

  await page.goto('/my-tasks');
  await Promise.all([
    page.waitForURL(/\/sign-requests\/61$/),
    page.getByRole('button', { name: 'Xem' }).click(),
  ]);
});
