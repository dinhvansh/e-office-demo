import { expect, test } from '@playwright/test';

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
    fields: [{
      id: 11,
      type: 'signature',
      pageIndex: 0,
      xPct: 0.2,
      yPct: 0.6,
      widthPct: 0.25,
      heightPct: 0.12,
      assigned_signer_id: 5,
    }],
    activities: [],
    approvals: [],
  },
};

test('user without a saved signature creates it and chooses its appearance in one modal', async ({ page }) => {
  await page.addInitScript((auth) => localStorage.setItem('esign.auth', JSON.stringify(auth)), session);

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/sign-requests/77')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(signRequest) });
    }
    if (url.pathname.endsWith('/documents/88/view')) {
      return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF' });
    }
    if (url.pathname.endsWith('/documents/88/attachments')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ attachments: [], can_upload: false }) });
    }
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  });

  await page.goto('/sign-requests/77/internal-sign');

  const openConfirmation = page.getByRole('button', { name: 'Chọn chữ ký và xác nhận' });
  await expect(openConfirmation).toBeEnabled();
  await openConfirmation.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Tạo chữ ký và chọn cách hiển thị');
  await expect(dialog.getByRole('tab', { name: 'Vẽ' })).toBeVisible();
  await expect(dialog).toContainText('Chọn cách hiển thị chữ ký');
  await expect(dialog.getByRole('button', { name: /Xác nhận và ký/ })).toBeVisible();
});
