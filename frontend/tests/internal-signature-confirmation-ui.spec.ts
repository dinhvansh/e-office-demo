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
  await page.addInitScript((auth) => localStorage.setItem('esign.auth', JSON.stringify(auth)), session);

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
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
});
