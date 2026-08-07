import { expect, test } from '@playwright/test';

const session = {
  tokens: { accessToken: 'sign-request-v2-routing' },
  user: { id: 1, email: 'admin@example.test', role: 'super_admin' },
  tenant: { id: 1, name: 'Runtime V2', plan: 'test', status: 'active' },
  permissions: [],
};

async function installSession(page: import('@playwright/test').Page) {
  await page.addInitScript((value) => localStorage.setItem('esign.auth', JSON.stringify(value)), session);
}

test('approval-only skips field editor and sends from review exactly once', async ({ page }) => {
  await installSession(page);
  let createCount = 0;
  let sendCount = 0;
  let editorRequestCount = 0;
  let createPayload: { message?: string; cc_emails?: string[]; attachments?: unknown[] } | undefined;
  const workflow = { id: 20, name: 'Phê duyệt nội bộ', is_active: true, steps: [{ id: 201, step_name: 'Trưởng phòng phê duyệt', step_type: 'APPROVAL', due_in_days: 3, is_required: true, assignments: [{ assignment_type: 'USER', user_id: 8 }] }] };

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/document-types')) return route.fulfill({ json: [{ id: 2, name: 'Tờ trình', code: 'TT', default_workflow_id: 20, allow_workflow_override: false, is_active: true }] });
    if (url.pathname.endsWith('/workflows/20')) return route.fulfill({ json: { workflow } });
    if (url.pathname.endsWith('/workflows')) return route.fulfill({ json: { workflows: [workflow] } });
    if (url.pathname.endsWith('/users/directory')) return route.fulfill({ json: { users: [{ id: 12, email: 'uyen.doan@example.test', full_name: 'Uyên Đoàn', position: { name: 'Chuyên viên' }, department: { name: 'Tài chính' } }] } });
    if (url.pathname.endsWith('/external-orgs')) return route.fulfill({ json: [] });
    if (url.pathname.endsWith('/documents') && route.request().method() === 'POST') { createCount += 1; createPayload = route.request().postDataJSON(); return route.fulfill({ json: { document: { sign_request_id: 88 } } }); }
    if (url.pathname.endsWith('/sign-requests/88/send')) { sendCount += 1; return route.fulfill({ json: { sign_request: { id: 88 } } }); }
    if (url.pathname.endsWith('/sign-requests/88/editor')) editorRequestCount += 1;
    return route.fulfill({ json: [] });
  });

  await page.goto('/sign-requests/create');
  await page.locator('#file-upload').setInputFiles({ name: 'to-trinh.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await page.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Tờ trình (TT)' }).click();
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await expect(page.getByText('Trưởng phòng phê duyệt')).toBeVisible();
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await expect(page.getByRole('heading', { name: '3. Thông báo và đính kèm' })).toBeVisible();
  await page.getByLabel('Lời nhắn').fill('Vui lòng kiểm tra trước thứ Sáu.');
  await page.getByLabel('Tìm theo tên hoặc email').fill('Uyên');
  await page.getByRole('button', { name: /Uyên Đoàn/ }).click();
  await page.locator('input[type="file"][multiple]').setInputFiles({ name: 'tham-khao.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 reference') });
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await expect(page.getByRole('heading', { name: '4. Kiểm tra và gửi' })).toBeVisible();
  await page.getByLabel('Tôi đã kiểm tra tài liệu, quy trình xử lý và danh sách người nhận.').check();
  const submit = page.getByRole('button', { name: 'Gửi phê duyệt' });
  await submit.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect.poll(() => sendCount, { timeout: 15_000 }).toBe(1);
  await expect(page).toHaveURL(/\/sign-requests\/88$/, { timeout: 15_000 });
  expect(createCount).toBe(1);
  expect(sendCount).toBe(1);
  expect(editorRequestCount).toBe(0);
  expect(createPayload).toMatchObject({ message: 'Vui lòng kiểm tra trước thứ Sáu.', cc_emails: ['uyen.doan@example.test'] });
  expect(createPayload?.attachments).toHaveLength(1);
});

test('signing draft persists once and continues to the field editor', async ({ page }) => {
  await installSession(page);
  let createCount = 0;
  const workflow = { id: 21, name: 'Ký điện tử', is_active: true, steps: [{ id: 211, step_name: 'Giám đốc ký', step_type: 'INTERNAL_ELECTRONIC_SIGN', due_in_days: 2, is_required: true, assignments: [{ assignment_type: 'USER', user_id: 1 }] }] };
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/document-types')) return route.fulfill({ json: [{ id: 3, name: 'Hợp đồng', code: 'HD', default_workflow_id: 21, allow_workflow_override: false, is_active: true }] });
    if (url.pathname.endsWith('/workflows/21')) return route.fulfill({ json: { workflow } });
    if (url.pathname.endsWith('/workflows')) return route.fulfill({ json: { workflows: [workflow] } });
    if (url.pathname.endsWith('/users/directory')) return route.fulfill({ json: { users: [] } });
    if (url.pathname.endsWith('/external-orgs')) return route.fulfill({ json: [] });
    if (url.pathname.endsWith('/documents') && route.request().method() === 'POST') { createCount += 1; return route.fulfill({ json: { document: { sign_request_id: 89 } } }); }
    return route.fulfill({ json: [] });
  });
  await page.goto('/sign-requests/create');
  await page.locator('#file-upload').setInputFiles({ name: 'hop-dong.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await page.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Hợp đồng (HD)' }).click();
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  const continueToEditor = page.getByRole('button', { name: 'Lưu và đặt trường ký' });
  await continueToEditor.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect.poll(() => createCount, { timeout: 15_000 }).toBe(1);
  await expect(page).toHaveURL(/\/sign-requests\/89\/editor$/, { timeout: 15_000 });
  expect(createCount).toBe(1);
});
