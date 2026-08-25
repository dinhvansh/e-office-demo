import { expect, test } from '@playwright/test';

const validPdf = 'JVBERi0xLjQKJeLjz9MKMyAwIG9iago8PC9UeXBlL1BhZ2UvUGFyZW50IDIgMCBSL1Jlc291cmNlczw8L0ZvbnQ8PC9GMSA1IDAgUj4+Pj4vTWVkaWFCb3hbMCAwIDYxMiA3OTJdL0NvbnRlbnRzIDQgMCBSPj4KZW5kb2JqCjQgMCBvYmoKPDwvTGVuZ3RoIDQ0Pj4Kc3RyZWFtCkJUCi9GMSA0OCBUZgoxMCA3MDAgVGQKKFRlc3QpIFRqCkVUCmVuZHN0cmVhbQplbmRvYmoKMiAwIG9iago8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PgplbmRvYmoKMSAwIG9iago8PC9UeXBlL0NhdGFsb2cvUGFnZXMgMiAwIFI+PgplbmRvYmoKNSAwIG9iago8PC9UeXBlL0ZvbnQvU3VidHlwZS9UeXBlMS9CYXNlRm9udC9IZWx2ZXRpY2E+PgplbmRvYmoKeHJlZgowIDYKMDAwMDAwMDAwMCA2NTUzNSBmDQowMDAwMDAwMjczIDAwMDAwIG4NCjAwMDAwMDAyMjQgMDAwMDAwIG4NCjAwMDAwMDAxNSAwMDAwMCBuDQowMDAwMDAwMTI1IDAwMDAwIG4NCjAwMDAwMDAzMjIgMDAwMDAgbg0KdHJhaWxlcgo8PC9TaXplIDYvUm9vdCAxIDAgUj4+CnN0YXJ0eHJlZgo0MDIKJSVFT0YK';

const session = {
  tokens: { accessToken: 'signed-artifact-ui' },
  user: { id: 1, email: 'admin@acme.local', full_name: 'Admin User', role: 'super_admin' },
  tenant: { id: 1, name: 'Acme Corp', plan: 'test', status: 'active' },
  permissions: ['documents:read'],
};

function detail(signedFilePath: string | null) {
  return {
    sign_request: {
      id: 76,
      title: 'itinerary_1',
      message: '',
      status: 'completed',
      created_at: '2026-08-25T16:04:37.000Z',
      deadline: null,
      document: {
        id: 88,
        title: 'itinerary_1',
        original_file_name: 'itinerary_1.pdf',
        document_number: '006/2026/HOP_DONG',
        status: 'completed',
        signed_file_path: signedFilePath,
      },
      signers: [{
        id: 5,
        name: 'Admin User',
        email: 'admin@acme.local',
        status: 'completed',
        is_internal: true,
        signing_method: 'electronic',
        signing_order: 1,
      }],
      fields: [{
        id: 11,
        type: 'signature',
        pageIndex: 0,
        xPct: 0.5,
        yPct: 0.6,
        widthPct: 0.3,
        heightPct: 0.1,
        assigned_signer_id: 5,
      }],
      workflow_profile: 'SIGN_ONLY',
      runtime_execution: null,
      available_actions: [],
      document_versions: [],
    },
  };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem('esign.auth', JSON.stringify(value)), session);
});

test('không tải file gốc khi người ký đã xong nhưng artifact chưa sẵn sàng', async ({ page }) => {
  let originalRequests = 0;
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/sign-requests/76')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(detail(null)) });
    }
    if (path.endsWith('/documents/88/view')) originalRequests += 1;
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  });

  await page.goto('/sign-requests/76');
  await expect(page.getByRole('status', { name: 'Đang tạo bản PDF đã ký' })).toBeVisible();
  await page.waitForTimeout(2300);
  expect(originalRequests).toBe(0);
});

test('bản đã ký không render lại field của người đã hoàn thành', async ({ page }) => {
  let signedRequests = 0;
  let originalRequests = 0;
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/sign-requests/76')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(detail('storage/1/signed_88.pdf')) });
    }
    if (path.endsWith('/documents/88/view-signed')) {
      signedRequests += 1;
      return route.fulfill({ contentType: 'application/pdf', body: Buffer.from(validPdf, 'base64') });
    }
    if (path.endsWith('/documents/88/view')) originalRequests += 1;
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  });

  await page.goto('/sign-requests/76');
  await expect.poll(() => signedRequests).toBeGreaterThan(0);
  await expect(page.getByText('Vị trí ký', { exact: true })).toHaveCount(0);
  expect(originalRequests).toBe(0);
});
