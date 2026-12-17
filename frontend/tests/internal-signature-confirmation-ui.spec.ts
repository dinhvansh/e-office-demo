import { expect, test } from '@playwright/test';

const validPdf = 'JVBERi0xLjQKJeLjz9MKMyAwIG9iago8PC9UeXBlL1BhZ2UvUGFyZW50IDIgMCBSL1Jlc291cmNlczw8L0ZvbnQ8PC9GMSA1IDAgUj4+Pj4vTWVkaWFCb3hbMCAwIDYxMiA3OTJdL0NvbnRlbnRzIDQgMCBSPj4KZW5kb2JqCjQgMCBvYmoKPDwvTGVuZ3RoIDQ0Pj4Kc3RyZWFtCkJUCi9GMSA0OCBUZgoxMCA3MDAgVGQKKFRlc3QpIFRqCkVUCmVuZHN0cmVhbQplbmRvYmoKMiAwIG9iago8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PgplbmRvYmoKMSAwIG9iago8PC9UeXBlL0NhdGFsb2cvUGFnZXMgMiAwIFI+PgplbmRvYmoKNSAwIG9iago8PC9UeXBlL0ZvbnQvU3VidHlwZS9UeXBlMS9CYXNlRm9udC9IZWx2ZXRpY2E+PgplbmRvYmoKeHJlZgowIDYKMDAwMDAwMDAwMCA2NTUzNSBmDQowMDAwMDAwMjczIDAwMDAwIG4NCjAwMDAwMDAyMjQgMDAwMDAwIG4NCjAwMDAwMDAxNSAwMDAwMCBuDQowMDAwMDAwMTI1IDAwMDAwIG4NCjAwMDAwMDAzMjIgMDAwMDAgbg0KdHJhaWxlcgo8PC9TaXplIDYvUm9vdCAxIDAgUj4+CnN0YXJ0eHJlZgo0MDIKJSVFT0YK';

const session = {
  tokens: { accessToken: 'internal-signature-ui' },
  user: {
    id: 1,
    email: 'admin@acme.local',
    full_name: 'Admin User',
    role: 'super_admin',
    signature_image_url: null,
  },
  tenant: { id: 1, name: 'E-Office Demo', plan: 'test', status: 'active' },
  permissions: ['documents:read', 'sign_requests:update'],
};

const signRequest = {
  sign_request: {
    id: 77,
    title: 'Internal signing demo',
    message: '',
    workflow_type: 'sequential',
    status: 'in_progress',
    document: {
      id: 88,
      title: 'Internal signing demo',
      original_file_name: 'demo.pdf',
      document_number: 'DOC-88',
      file_path: 'storage/1/demo.pdf',
      signed_file_path: null,
      status: 'in_progress',
    },
    signers: [{
      id: 5,
      user_id: 1,
      is_internal: true,
      name: 'Admin User',
      email: 'admin@acme.local',
      status: 'pending',
      role: 'signer',
      signing_order: 1,
      signing_method: 'electronic',
    }],
    fields: [
      {
        id: 11,
        type: 'signature',
        pageIndex: 0,
        xPct: 0.12,
        yPct: 0.6,
        widthPct: 0.25,
        heightPct: 0.12,
        assigned_signer_id: 5,
      },
      {
        id: 12,
        type: 'text',
        pageIndex: 0,
        xPct: 0.48,
        yPct: 0.6,
        widthPct: 0.25,
        heightPct: 0.08,
        label: 'Nội dung',
        assigned_signer_id: 5,
      },
      {
        id: 13,
        type: 'checkbox',
        pageIndex: 0,
        xPct: 0.82,
        yPct: 0.6,
        widthPct: 0.06,
        heightPct: 0.06,
        label: 'Đồng ý',
        assigned_signer_id: 5,
      },
    ],
    activities: [],
    approvals: [],
  },
};

test('user stages and can edit a signature before opening final confirmation', async ({ page }) => {
  let submittedBody: any;
  let releaseSigningRequest: () => void = () => undefined;
  const signingRequestGate = new Promise<void>((resolve) => {
    releaseSigningRequest = resolve;
  });

  await page.addInitScript((auth) => localStorage.setItem('esign.auth', JSON.stringify(auth)), session);

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/sign-requests/77/sign-internal')) {
      submittedBody = route.request().postDataJSON();
      await signingRequestGate;
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Ký thành công' }),
      });
    }
    if (url.pathname.endsWith('/sign-requests/77')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(signRequest) });
    }
    if (url.pathname.endsWith('/documents/88/view')) {
      return route.fulfill({ contentType: 'application/pdf', body: Buffer.from(validPdf, 'base64') });
    }
    if (url.pathname.endsWith('/documents/88/attachments')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ attachments: [], can_upload: false }) });
    }
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  });

  await page.goto('/sign-requests/77/internal-sign');

  const finalConfirmation = page.getByRole('button', { name: 'Xác nhận và hoàn tất' });
  await expect(finalConfirmation).toBeVisible({ timeout: 20_000 });
  await expect(finalConfirmation).toBeDisabled();

  const textField = page.locator('[data-field-type="text"]');
  await textField.click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').fill('Nội dung ban đầu');
  await dialog.getByRole('button', { name: 'Xác nhận' }).click();
  await textField.click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox')).toHaveValue('Nội dung ban đầu');
  await dialog.getByRole('textbox').fill('Nội dung đã sửa');
  await dialog.getByRole('button', { name: 'Xác nhận' }).click();

  const checkboxField = page.locator('[data-field-type="checkbox"]');
  await checkboxField.click();

  const signatureField = page.locator('[data-field-type="signature"]');
  await signatureField.click();

  dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Tạo chữ ký và chọn cách hiển thị');
  await dialog.getByRole('tab', { name: 'Gõ tên' }).click();
  await dialog.getByLabel('Nhập tên của bạn').fill('Admin User');
  await dialog.getByRole('button', { name: /Lưu chữ ký/ }).click();

  await expect(finalConfirmation).toBeEnabled();
  await signatureField.click();
  await expect(page.getByRole('dialog')).toContainText('Tạo chữ ký và chọn cách hiển thị');
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy' }).click();

  await checkboxField.click();
  await expect(finalConfirmation).toBeDisabled();
  await checkboxField.click();
  await expect(finalConfirmation).toBeEnabled();

  await finalConfirmation.click();
  dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Xác nhận hoàn tất ký');
  await expect(dialog).toContainText('Bạn vẫn có thể đóng hộp thoại để quay lại chỉnh sửa');
  await dialog.getByRole('button', { name: 'Xác nhận ký' }).click();
  await expect(page.getByRole('status', { name: 'Đang hoàn tất chữ ký' })).toBeVisible();
  await expect.poll(() => submittedBody?.field_signatures?.['11']).toBeTruthy();
  const normalizedSignature = Buffer.from(
    submittedBody.field_signatures['11'].split(',')[1],
    'base64',
  );
  expect(normalizedSignature.readUInt32BE(16)).toBeLessThan(500);
  expect(normalizedSignature.readUInt32BE(20)).toBeLessThan(200);
  releaseSigningRequest();
  await expect(page).toHaveURL(/\/my-tasks$/, { timeout: 25000 });
});

test('a completed signer is redirected without loading the unsigned source', async ({ page }) => {
  let originalViewRequests = 0;
  let signedViewRequests = 0;

  await page.addInitScript((auth) => localStorage.setItem('esign.auth', JSON.stringify(auth)), session);
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/sign-requests/77')) {
      const completed = JSON.parse(JSON.stringify(signRequest));
      completed.sign_request.status = 'completed';
      completed.sign_request.document.status = 'completed';
      completed.sign_request.document.signed_file_path = null;
      completed.sign_request.signers[0].status = 'signed';
      completed.sign_request.signers[0].signed_at = '2026-08-25T15:33:45.000Z';
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(completed) });
    }
    if (url.pathname.endsWith('/documents/88/view-signed')) {
      signedViewRequests += 1;
      return route.fulfill({ contentType: 'application/pdf', body: Buffer.from(validPdf, 'base64') });
    }
    if (url.pathname.endsWith('/documents/88/view')) {
      originalViewRequests += 1;
      return route.fulfill({ contentType: 'application/pdf', body: Buffer.from(validPdf, 'base64') });
    }
    if (url.pathname.endsWith('/documents/88/attachments')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ attachments: [], can_upload: false }) });
    }
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  });

  await page.goto('/sign-requests/77/internal-sign');
  await expect(page).toHaveURL(/\/sign-requests\/77$/, { timeout: 25000 });
  expect(originalViewRequests).toBe(0);
  expect(signedViewRequests).toBe(0);
});
test('signer can review a PDF and reach signing controls on desktop, tablet and mobile', async ({ page }) => {
  test.setTimeout(120000);
  await page.setContent(`<main style="font:17px Arial;padding:55px;line-height:1.65">
    <h2 style="text-align:center">HỢP ĐỒNG DỊCH VỤ VĂN PHÒNG</h2>
    <p style="text-align:center">Số HD-2026-088</p>
    <h3>Điều 1. Phạm vi công việc</h3>
    <p>Bên cung cấp thực hiện các dịch vụ văn phòng theo phụ lục đã thống nhất giữa hai bên.</p>
    <h3>Điều 2. Thời hạn thực hiện</h3>
    <p>Thời hạn cung cấp dịch vụ là 12 tháng kể từ ngày hợp đồng có hiệu lực.</p><h3 style="break-before:page">Phụ lục</h3></main>`);
  const pdf = await page.pdf({ format: 'A4' });
  const signer = { name: 'Nguyễn An', email: 'an@example.test' };
  const fixture = structuredClone(signRequest);
  Object.assign(fixture.sign_request.signers[0], signer);
  fixture.sign_request.fields[1].pageIndex = 1;
  for (const field of fixture.sign_request.fields) field.yPct = 0.45;
  Object.assign(fixture.sign_request.document, { title: 'Hợp đồng dịch vụ văn phòng', document_number: 'HD-2026-088' });
  await page.addInitScript(auth => localStorage.setItem('esign.auth', JSON.stringify(auth)), {
    ...session, user: { ...session.user, full_name: signer.name, email: signer.email, role: 'user' },
  });
  const writes: string[] = [];
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === 'POST') writes.push(path);
    if (path.endsWith('/sign-requests/77')) return route.fulfill({ json: fixture });
    if (path.endsWith('/documents/88/view')) return route.fulfill({ contentType: 'application/pdf', body: pdf });
    return route.fulfill({ json: { attachments: [], comments: [], can_upload: false, notifications: [] } });
  });
  await page.goto('/sign-requests/77/internal-sign');
  const panel = page.getByRole('complementary', { name: 'Thao tác ký' });
  const field = page.locator('[data-field-type="signature"]');
  for (const [width, height] of [[1366,768],[390,844],[360,800],[430,932],[768,1024],[1024,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect(field).toBeVisible({ timeout: 25000 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width >= 768) {
      await expect(panel.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
      await expect(panel.getByRole('button', { name: 'Xác nhận và hoàn tất' })).toBeDisabled();
      await expect(panel.getByRole('heading', { name: 'Thảo luận' })).toBeVisible();
      if (width >= 1024) {
        await expect.poll(async () => (await panel.boundingBox())!.x > (await field.boundingBox())!.x).toBe(true);
      }
    } else {
      await expect(panel).toBeHidden();
      await expect(page.getByRole('button', { name: 'Tiếp tục xác nhận ký' })).toBeInViewport();
    }
    if (width === 1366 || width === 390) {
      await page.waitForFunction(() => Array.from(document.querySelectorAll('canvas')).some(c => c.width > 300 && c.height > 400));
      await page.screenshot({ path: 'test-results/signer-' + width + '.png', animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
    }
    if (width < 768) {
      await page.getByRole('button', { name: 'Xem danh sách vị trí ký' }).click();
      const sheet = page.getByRole('dialog', { name: 'Xác nhận ký' });
      await expect(sheet.getByRole('button', { name: 'Từ chối ký' })).toBeVisible();
      await sheet.getByRole('button', { name: 'Đóng', exact: true }).click();
    } else {
      await panel.getByRole('button', { name: 'Từ chối ký' }).click();
      await expect(panel.getByPlaceholder('Nhập lý do từ chối ký tài liệu này...')).toBeVisible();
      await panel.getByRole('button', { name: 'Hủy', exact: true }).click();
      await page.locator('main').evaluate(el => el.scrollTop = 0);
    }
  }
  await panel.getByRole('button', { name: /Nội dung.*Trang 2/ }).click();
  await expect(page.getByRole('dialog').getByRole('textbox')).toBeVisible();
  await page.getByRole('dialog').getByRole('textbox').fill('Đã đọc phụ lục');
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click();
  await expect(panel.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  await panel.getByRole('button', { name: /Ký tại đây.*Trang 1/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Tạo chữ ký và chọn cách hiển thị');
  expect(writes).toEqual([]);
});
