import { expect, test } from '@playwright/test';

test('sender list shows active actors, scoped filters, progress, menus and active inbox', async ({ page }) => {
  test.setTimeout(120000);
  await page.addInitScript(() => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'fixture' }, user: { id: 7, full_name: 'Nguyễn An', role: 'user', email: 'an@example.test' },
    tenant: { id: 2, name: 'Văn phòng' }, permissions: ['sign_requests:read', 'documents:read'],
  })));
  const rows = [
    ['Hợp đồng dịch vụ văn phòng', 'HD-2026-088', 'pending_approval', 'Kiểm tra chi phí', 'Trần Lan', 'CANCEL', 'REMIND'],
    ['Biên bản nghiệm thu tháng 12', 'BB-2026-042', 'pending_signature', 'Ký biên bản', 'Nguyễn An', 'INTERNAL_SIGN', 'REMIND', 'CANCEL'],
    ['Đề nghị thanh toán công tác phí', 'TT-2026-126', 'draft', '', '', 'EDIT_DRAFT', 'DELETE_DRAFT'],
    ['Phụ lục hợp đồng vận chuyển', 'PL-2026-035', 'completed', '', ''],
    ['Kế hoạch đào tạo nhân viên mới', 'KH-2026-019', 'in_progress', 'Duyệt kế hoạch', 'Lê Minh', 'REMIND', 'CANCEL'],
    ['Đề nghị mua sắm thiết bị', 'MS-2026-082', 'rejected', '', '', 'ARCHIVE', 'DELETE_DRAFT'],
  ].map(([title, document_number, status, name, actor, ...actions], index) => ({
    id: 41 + index, status, created_at: '2026-12-17', available_actions: ['VIEW', ...actions],
    document: { id: 88 + index, title, document_number, original_file_name: 'file.pdf' },
    execution_summary: name ? {
      current_step: { id: index, order: 2, name, step_type: index === 1 ? 'INTERNAL_ELECTRONIC_SIGN' : 'APPROVAL' },
      active_actors: [actor, ...(index === 4 ? ['Vũ Mai'] : [])].map((person, i) => ({ participant_id: i, name: person })),
      total_tasks: 3, completed_tasks: index === 1 ? 2 : 1,
    } : null,
    progress: { total: 3, signed: status === 'completed' ? 3 : 0 },
  }));
  const writes: string[] = [];
  const queries: URLSearchParams[] = [];
  await page.route('**/api/v1/**', route => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (route.request().method() !== 'GET') writes.push(pathname);
    if (pathname.endsWith('/sign-requests/my-requests')) {
      queries.push(searchParams);
      const status = searchParams.get('status');
      const items = rows.filter(row => !status || (status === 'pending' ? row.execution_summary : row.status === status));
      return route.fulfill({ json: { sign_requests: items,
        summary: { total: 6, draft: 1, active: 3, completed: 1, rejected: 1, artifact_failed: 0, awaiting_me: 1 },
        pagination: { total: items.length, page: 1, totalPages: 1, hasNext: false, hasPrev: false } } });
    }
    if (pathname.endsWith('/document-types')) return route.fulfill({ json: [{ id: 5, name: 'Hợp đồng', is_active: true }] });
    return route.fulfill({ json: { tasks: [], notifications: [], count: 0, pagination: { total: 0 } } });
  });
  await page.goto('/sign-requests');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const list = page.getByRole('table', { name: 'Danh sách trình ký' });
  await expect(list.getByText('Trần Lan')).toBeVisible({ timeout: 25000 });
  await expect(list.getByText('Vũ Mai')).toBeVisible();
  await expect(list.getByRole('progressbar').first()).toHaveAttribute('aria-valuenow', '33');
  for (const [width, height] of [[1366,768],[390,844],[360,800],[430,932],[768,1024],[1024,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(list.getByText('Trần Lan')).toBeVisible();
    await expect(button('Ký ngay')).toBeVisible();
    await expect(button('Xem')).toHaveCount(0);
    if (width === 1366 || width === 390) {
      const capture = (suffix: string) => page.screenshot({ path: 'test-results/requests-' + width + suffix + '.png',
        animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
      await capture('');
      const menu = button('Thao tác khác').first();
      await menu.click();
      await expect(page.getByRole('menu')).toBeInViewport({ ratio: 0.98 });
      await capture('-menu');
      await page.getByRole('menuitem', { name: 'Hủy luồng' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('button', { name: 'Hủy luồng' })).toBeDisabled();
      await expect(dialog.getByRole('textbox')).toBeFocused();
      await expect(dialog.getByRole('textbox')).toHaveValue('');
      await dialog.getByRole('textbox').fill('Thử đóng hộp thoại');
      await dialog.getByRole('button', { name: 'Quay lại' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(menu).toBeFocused();
      await button('Bộ lọc').click();
      const type = page.getByRole('combobox', { name: 'Loại bước hiện tại' });
      await type.click();
      await expect(page.getByRole('listbox')).toBeInViewport({ ratio: 0.98 });
      await page.keyboard.press('Escape');
      await expect(type).toBeFocused();
      await button('Tạo từ ngày').click();
      await expect(button('Hôm nay')).toBeInViewport();
      await capture('-date');
      await button('Hôm nay').click();
      await expect.poll(() => queries.at(-1)?.has('created_from')).toBe(true);
      await button('Đặt lại').click();
      await button('Bộ lọc').click();
      await page.locator('main').evaluate(el => el.scrollTop = 0);
    }
  }
  await page.getByRole('button', { name: /^Bị từ chối/ }).click();
  await expect(list.locator('tbody tr')).toHaveCount(1);
  await expect(list.getByText('Đề nghị mua sắm thiết bị')).toBeVisible();
  await page.getByRole('button', { name: /^Đang xử lý/ }).click();
  await expect(list.locator('tbody tr')).toHaveCount(3);
  await expect.poll(() => queries.at(-1)?.get('status')).toBe('pending');
  await page.getByRole('button', { name: /^Chờ tôi xử lý/ }).click();
  await expect(page.getByRole('tab', { name: 'Cần xử lý' })).toHaveAttribute('aria-selected', 'true', { timeout: 25000 });
  expect(writes).toEqual([]);
});

test('PDF failures are scoped to affected rows and only permitted exports can be retried', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'fixture' }, user: { id: 7, full_name: 'Nguyễn An', role: 'user' },
    tenant: { id: 2, name: 'Văn phòng' }, permissions: ['sign_requests:read'],
  })));
  let retried = false;
  const posts: string[] = [];
  await page.route('**/api/v1/**', route => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (route.request().method() === 'POST') {
      posts.push(pathname);
      retried = true;
      return route.fulfill({ json: {} });
    }
    if (!pathname.endsWith('/my-requests')) return route.fulfill({ json: [] });
    const rows = [12, 13].map(id => ({
      id, status: retried && id === 12 ? 'generating_artifact' : 'artifact_failed',
      available_actions: id === 12 && !retried ? ['VIEW', 'RETRY_ARTIFACT'] : ['VIEW'],
      document: { id, title: 'Biên bản ' + id }, progress: { total: 1, signed: 1 },
    }));
    const status = searchParams.get('status');
    const items = rows.filter(row => !status || row.status === status);
    return route.fulfill({ json: { sign_requests: items, pagination: { total: items.length, totalPages: 1, page: 1 },
      summary: { total: 2, draft: 0, active: Number(retried), rejected: 0, completed: 0, artifact_failed: retried ? 1 : 2 } } });
  });
  await page.goto('/sign-requests');
  await expect(page.getByText('2 tài liệu chưa xuất được PDF')).toBeVisible();
  await page.getByRole('button', { name: 'Xem tài liệu lỗi' }).click();
  await expect(page.getByRole('button', { name: 'Thử lại', exact: true })).toHaveCount(1);
  await page.getByRole('row').filter({ hasText: 'Biên bản 12' }).getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('Biên bản 12')).toHaveCount(0);
  await expect(page.getByText('Biên bản 13')).toBeVisible();
  await page.getByRole('button', { name: 'Xem tất cả', exact: true }).click();
  await expect(page.getByText('Biên bản 12')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xem tài liệu lỗi' })).toHaveCount(0);
  expect(posts).toEqual(['/api/v1/sign-requests/12/retry-artifact']);
});
