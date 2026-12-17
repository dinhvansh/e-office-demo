import { expect, test, type Page } from '@playwright/test';

async function openApproval(page: Page, action = 'pending') {
  await page.setContent(`<main style="font:17px Arial;padding:55px;line-height:1.65">
    <h2 style="text-align:center">HỢP ĐỒNG DỊCH VỤ VĂN PHÒNG</h2>
    <p style="text-align:center">Số HD-2026-088</p>
    <h3>Điều 1. Phạm vi công việc</h3>
    <p>Bên cung cấp thực hiện các dịch vụ văn phòng theo phụ lục đã thống nhất giữa hai bên.</p>
    <h3>Điều 2. Thời hạn thực hiện</h3>
    <p>Thời hạn cung cấp dịch vụ là 12 tháng kể từ ngày hợp đồng có hiệu lực.</p></main>`);
  const pdf = await page.pdf({ format: 'A4' });
  await page.addInitScript(() => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'fixture' }, user: { id: 2, full_name: 'Trần Lan', email: 'lan@example.test', role: 'user' },
    tenant: { id: 1, name: 'Văn phòng' }, permissions: ['approvals:read', 'documents:read'],
  })));
  const writes: { path: string; body: unknown }[] = [];
  await page.route('**/api/v1/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (request.method() === 'POST') {
      writes.push({ path, body: request.postDataJSON() });
      return route.fulfill({ json: { success: true } });
    }
    if (path === '/approvals/45') return route.fulfill({ json: {
      id: 45, action, comment: action === 'pending' ? null : 'Đã kiểm tra hợp đồng',
      workflow: { name: 'Duyệt hợp đồng dịch vụ' }, workflow_step: { step_order: 2, step_name: 'Kiểm tra chi phí' },
      due_date: '2026-12-28T07:00:00Z',
      document: { id: 88, document_number: 'HD-2026-088', title: 'Hợp đồng dịch vụ văn phòng',
        owner: { full_name: 'Nguyễn An' }, sign_request_id: 76, original_file_name: 'hop-dong.pdf' },
    } });
    if (path === '/approvals/45/document/view') return route.fulfill({ contentType: 'application/pdf', body: pdf });
    if (path === '/approvals/45/comments') return route.fulfill({ json: { comments: [
      { id: 1, user: { full_name: 'Nguyễn An' }, created_at: '2026-12-17T02:30:00Z', body: 'Mình đã bổ sung phụ lục chi phí.' },
    ] } });
    if (path === '/documents/88/flow') return route.fulfill({ json: { can_approve: action === 'pending', steps: [
      { id: 'approval-45', order: 2, type: 'approval', status: 'pending', user: { id: 2, name: 'Trần Lan' } },
    ] } });
    if (path === '/documents/88/attachments') return route.fulfill({ json: {
      can_upload: true, attachments: [{ id: 1, file_name: 'Phụ lục chi phí.pdf', status: 'ACTIVE' }],
    } });
    if (path === '/document-types') return route.fulfill({ json: [] });
    return route.fulfill({ json: { notifications: [], count: 0, tasks: [], pagination: { total: 0 }, statistics: {} } });
  });
  await page.goto('/approvals/45');
  await expect(page.getByText('Mình đã bổ sung phụ lục chi phí.')).toBeVisible({ timeout: 25000 });
  return writes;
}

test('approval workspace keeps discussion and drafts across screen widths and validates rejection', async ({ page }) => {
  test.setTimeout(120000);
  const writes = await openApproval(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const composer = page.getByPlaceholder('Viết bình luận cho luồng phê duyệt/ký...');
  await expect(page.getByText('Phụ lục chi phí.pdf')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quy trình phê duyệt' })).toBeVisible();
  for (const [width, height] of [[1366,768],[390,844],[360,800],[430,932],[768,1024],[1024,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect(button('Phê duyệt')).toBeInViewport({ ratio: 0.98 });
    await expect(button('Từ chối')).toBeInViewport({ ratio: 0.98 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('canvas')).toBeVisible();
    if (width < 768) {
      await expect(page.getByRole('heading', { name: 'Hợp đồng dịch vụ văn phòng' }).last()).toBeVisible();
      await expect.poll(() => page.locator('canvas').evaluate(el => el.getBoundingClientRect().width)).toBeLessThan(width - 24);
    }
    if (width === 1366 || width === 390) {
      await page.waitForFunction(() => Array.from(document.querySelectorAll('canvas')).some(c => c.width > 265 && c.height > 360));
      await page.screenshot({ path: 'test-results/approval-' + width + '.png', animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
    }
  }
  await expect(button('Phê duyệt ngay')).toHaveCount(0);
  await composer.fill('Giữ nội dung');
  await button('Thu gọn bảng xử lý').click();
  await expect(composer).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(composer).toHaveValue('Giữ nội dung');
  await button('Thêm thao tác').click();
  await expect(page.getByRole('menuitem', { name: 'Làm mới dữ liệu' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await button('Từ chối').click();
  const reason = page.getByLabel('Lý do từ chối (bắt buộc)');
  await reason.fill('  ');
  await expect(button('Xác nhận')).toBeDisabled();
  await reason.fill('Kiểm tra lại chi phí');
  await page.setViewportSize({ width: 1366, height: 768 });
  await button('Mở bảng xử lý').click();
  await expect(reason).toHaveValue('Kiểm tra lại chi phí');
  expect(writes).toEqual([]);
  await button('Xác nhận').click();
  await expect(page).toHaveURL(/\/my-tasks$/, { timeout: 25000 });
  expect(writes).toEqual([{ path: '/approvals/45/reject', body: { comment: 'Kiểm tra lại chi phí' } }]);
});

test('approval requires explicit confirmation and a decision can be cancelled', async ({ page }) => {
  const writes = await openApproval(page);
  const approve = page.getByRole('button', { name: 'Phê duyệt', exact: true });
  await approve.click();
  await page.getByRole('button', { name: 'Hủy', exact: true }).click();
  expect(writes).toEqual([]);
  await approve.click();
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect.poll(() => writes).toEqual([{ path: '/approvals/45/approve', body: {} }]);
});

test('completed approval keeps discussion and attachments read-only', async ({ page }) => {
  const writes = await openApproval(page, 'approved');
  await expect(page.getByText('Đã kiểm tra hợp đồng')).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Phê duyệt|Từ chối|Thêm tệp|Gửi bình luận)$/ })).toHaveCount(0);
  expect(writes).toEqual([]);
});

test('an approval failure retains the draft and permits retry', async ({ page }) => {
  const writes = await openApproval(page);
  await page.route('**/approvals/45/approve', route => route.fulfill({
    status: 409, json: { error: { message: 'Thử lại' } },
  }), { times: 1 });
  await page.getByRole('button', { name: 'Phê duyệt', exact: true }).click();
  const note = page.getByLabel('Nhận xét phê duyệt (không bắt buộc)');
  await note.fill('Đã xem');
  const confirm = page.getByRole('button', { name: 'Xác nhận', exact: true });
  await confirm.click();
  await expect(confirm).toBeEnabled();
  await expect(note).toHaveValue('Đã xem');
  await confirm.click();
  await expect.poll(() => writes).toEqual([{ path: '/approvals/45/approve', body: { comment: 'Đã xem' } }]);
});
