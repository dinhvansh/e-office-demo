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

test('inbox keeps scoped filters on return and honors the server action on mobile and desktop', async ({ page }) => {
  await page.addInitScript(value => localStorage.setItem('esign.auth', JSON.stringify(value)), session);
  const queries: URLSearchParams[] = [];
  await page.route('**/api/v1/**', async route => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname.endsWith('/document-types')) return route.fulfill({ json: [{ id: 3, name: 'Hợp đồng' }] });
    if (!pathname.endsWith('/approvals/my-tasks')) return route.fulfill({ json: [] });
    queries.push(searchParams);
    const active = searchParams.get('view') === 'active';
    const history = searchParams.get('view') === 'history';
    return route.fulfill({ json: {
      tasks: Array.from({ length: searchParams.get('page') === '2' ? 1 : 10 }, (_, index) => ({
        task_type: 'signing', task_id: 8 + index, sign_request_id: 61 + index, document_number: 'HD-00' + (61 + index),
        document_title: 'Hợp đồng dịch vụ vận chuyển', document_type: { name: 'Hợp đồng' },
        owner: { full_name: 'Nguyễn Minh Anh' }, created_at: '2026-12-15',
        status: history ? 'skipped' : active ? 'otp_sent' : 'pending',
        next_action: active ? 'SIGN_NOW' : 'VIEW_STATUS',
      })),
      pagination: { total: 11, totalPages: 2 },
      statistics: { total: 11, approval_pending: 0, signing_pending: active ? 11 : 0, completed: 0 },
    } });
  });
  await page.clock.install();
  await page.goto('/my-tasks');
  await expect(page.getByRole('button', { name: 'Xem', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ký ngay' })).toHaveCount(0);
  const tabs = page.getByRole('tablist', { name: 'Nhóm công việc' });
  await tabs.getByText('Tất cả').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: 'Ký ngay' }).first()).toBeVisible();
  await page.keyboard.press('End');
  await expect(tabs.getByText('Lịch sử')).toHaveAttribute('aria-selected', 'true');
  await page.getByLabel('Tìm công việc').fill('Hợp đồng');
  const type = page.getByRole('combobox', { name: 'Loại công việc' });
  await type.click();
  await page.getByRole('option', { name: 'Ký tài liệu' }).click();
  for (const width of [360, 390, 430, 768, 1366, 1648, 1920]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
    await expect(page.getByLabel('Tìm công việc')).toHaveValue('Hợp đồng');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if (width === 390 || width === 1366) {
      // Wait until the resized trigger is stable before opening the Radix menu.
      await type.click({ trial: true });
      await type.focus();
      await page.keyboard.press('Enter');
      const menu = page.getByRole('listbox');
      await expect(menu).toBeVisible();
      const rect = await menu.boundingBox();
      expect(rect!.x).toBeGreaterThanOrEqual(0);
      expect(rect!.x + rect!.width).toBeLessThanOrEqual(width);
      if (process.env.INBOX_EVIDENCE) await page.screenshot({ path: process.env.INBOX_EVIDENCE + '/w3b-inbox-' + width + '.png' });
      await page.keyboard.press('Escape');
      await expect(type).toBeFocused();
    }
  }
  await page.getByRole('button', { name: 'Trang sau' }).click();
  await expect.poll(() => queries[queries.length - 1].get('page')).toBe('2');
  await page.getByRole('button', { name: 'Xem', exact: true }).click();
  await page.waitForURL(/\/sign-requests\/61$/);
  await page.clock.fastForward('06:00');
  await page.goBack();
  await expect(page.getByLabel('Tìm công việc')).toHaveValue('Hợp đồng');
  await expect(tabs.getByText('Lịch sử')).toHaveAttribute('aria-selected', 'true');
  await expect(type).toHaveText('Ký tài liệu');
  await expect(page.getByText('Trang 2 / 2')).toBeVisible();
  await page.getByRole('button', { name: 'Đặt lại' }).click();
  await expect.poll(() => queries[queries.length - 1].get('view')).toBeNull();
  await expect(page.getByLabel('Tìm công việc')).toHaveValue('');
});
