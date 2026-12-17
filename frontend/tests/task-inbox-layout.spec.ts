import { test, expect } from '@playwright/test';

test('mixed task inbox keeps filters, deadlines and assigned actions usable at eight widths', async ({ page }) => {
  test.setTimeout(120000);
  await page.addInitScript(() => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'fixture' }, user: { id: 7, email: 'lan@example.test', full_name: 'Trần Lan', role: 'user' },
    tenant: { id: 2, name: 'Văn phòng' }, permissions: [],
  })));
  const rows = [
    ['approval', 'Hợp đồng dịch vụ văn phòng', 'HD-2026-088', 'Nguyễn An', 'pending', 'Kiểm tra chi phí'],
    ['signing', 'Biên bản nghiệm thu tháng 12', 'BB-2026-042', 'Lê Minh', 'otp_sent', ''],
    ['approval', 'Đề nghị thanh toán công tác phí', 'TT-2026-126', 'Vũ Mai', 'pending', 'Duyệt ngân sách'],
    ['signing', 'Phụ lục hợp đồng vận chuyển', 'PL-2026-035', 'Trần Hoàng', 'signed', ''],
    ['approval', 'Kế hoạch đào tạo nhân viên mới', 'KH-2026-019', 'Nguyễn An', 'approved', 'Duyệt kế hoạch'],
    ['approval', 'Đề nghị mua sắm thiết bị', 'MS-2026-082', 'Vũ Mai', 'rejected', 'Duyệt ngân sách'],
  ].map(([task_type, document_title, document_number, full_name, status, workflow_step], i) => ({
    task_type, task_id: i + 45, document_title, document_number, owner: { full_name }, status, workflow_step,
    sign_request_id: task_type === 'signing' ? 75 + i : undefined, signing_order: 1,
    created_at: '2026-12-' + (17 - i) + 'T02:00:00Z', due_date: i === 0 ? '2026-12-28T07:00:00Z' : null,
    next_action: status === 'pending' ? 'REVIEW_APPROVAL' : status === 'otp_sent' ? 'SIGN_NOW' : 'VIEW_STATUS',
  }));
  await page.route('**/api/v1/**', route => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname.endsWith('/document-types')) return route.fulfill({ json: [{ id: 3, name: 'Hợp đồng dịch vụ' }] });
    if (pathname.endsWith('/documents/88/attachments')) return route.fulfill({ json: { attachments: [], can_upload: true } });
    if (pathname.endsWith('/comments')) return route.fulfill({ json: { comments: [] } });
    if (pathname.endsWith('/sign-requests/76')) return route.fulfill({ json: { sign_request: {
      id: 76, title: rows[1].document_title, status: 'in_progress', workflow_type: 'sequential',
      document: { id: 88, title: rows[1].document_title, document_number: rows[1].document_number, original_file_name: 'bien-ban.pdf' },
      signers: [{ id: 46, user_id: 7, is_internal: true, name: 'Trần Lan', email: 'lan@example.test',
        status: 'otp_sent', role: 'signer', signing_order: 1, signing_method: 'electronic' }],
      fields: [], activities: [], approvals: [],
    } } });
    if (!pathname.endsWith('/approvals/my-tasks')) return route.fulfill({ json: { notifications: [], count: 0 } });
    const type = searchParams.get('task_type');
    const tasks = rows.filter(row => !type || row.task_type === type);
    return route.fulfill({ json: { tasks, pagination: { total: tasks.length, totalPages: 1 },
      statistics: { total: tasks.length, approval_pending: type === 'signing' ? 0 : 2, signing_pending: type === 'approval' ? 0 : 1, completed: type ? 1 : 2 } } });
  });
  await page.goto('/my-tasks');
  const sign = page.getByRole('button', { name: 'Ký ngay', exact: true });
  await expect(sign).toBeVisible({ timeout: 25000 });
  for (const [width, height] of [[1366,768],[390,844],[360,800],[430,932],[768,1024],[1024,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await expect(page.getByRole('button', { name: 'Phê duyệt', exact: true })).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'Xem', exact: true })).toHaveCount(3);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByText('Hạn 28/12/2026')).toBeVisible();
    await expect(page.getByText('Kiểm tra chi phí', { exact: false }).first()).toBeVisible();
    if (width === 1366 || width === 390) {
      const capture = (suffix: string) => page.screenshot({ path: 'test-results/inbox-' + width + suffix + '.png',
        animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
      await capture('');
      const trigger = page.getByRole('combobox', { name: 'Loại công việc' });
      await trigger.click();
      await expect(page.getByRole('listbox')).toBeInViewport({ ratio: 0.98 });
      await capture('-menu');
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
    }
  }
  await page.getByRole('combobox', { name: 'Loại công việc' }).click();
  await page.getByRole('option', { name: 'Ký tài liệu' }).click();
  await expect(page.getByRole('button', { name: 'Phê duyệt', exact: true })).toHaveCount(0);
  await sign.click();
  await expect(page).toHaveURL(/\/sign-requests\/76\/internal-sign$/, { timeout: 25000 });
  await expect(page.getByRole('button', { name: 'Thêm tệp', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xác nhận và hoàn tất' })).toBeVisible();
});

test('keyboard activation opens the assigned approval and missing targets stay disabled', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'fixture' }, user: { id: 7, full_name: 'Trần Lan', role: 'user' },
    tenant: { id: 2, name: 'Văn phòng' }, permissions: [],
  })));
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/approvals/my-tasks')) return route.fulfill({ json: {
      tasks: [
        { task_type: 'approval', task_id: 45, document_number: 'HD-088', document_title: 'Hợp đồng dịch vụ',
          status: 'pending', next_action: 'REVIEW_APPROVAL', created_at: '2026-12-17' },
        { task_type: 'signing', task_id: 46, document_number: 'HD-089', document_title: 'Biên bản',
          status: 'pending', next_action: 'VIEW_STATUS', created_at: '2026-12-17' },
      ], pagination: { total: 2, totalPages: 1 },
    } });
    if (path.endsWith('/approvals/45')) return route.fulfill({ json: {
      id: 45, action: 'pending', workflow: { name: 'Kiểm tra' }, workflow_step: { step_name: 'Duyệt', step_order: 1 },
      document: { id: 88, title: 'Hợp đồng dịch vụ', document_number: 'HD-088' },
    } });
    return route.fulfill({ json: path.endsWith('/document-types') ? [] : { attachments: [], notifications: [], count: 0 } });
  });
  await page.goto('/my-tasks');
  await expect(page.getByRole('button', { name: 'Xem', exact: true })).toBeDisabled();
  await page.getByRole('row').filter({ hasText: 'HD-088' }).press('Enter');
  await expect(page).toHaveURL(/\/approvals\/45$/, { timeout: 25000 });
});
