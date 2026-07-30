import { expect, test } from '@playwright/test';

const apiBase = process.env.PLAYWRIGHT_API_BASE_URL ?? 'http://127.0.0.1:4010/api/v1';

test('Document flow exposes the discussion target used by comment notifications', async ({ page, request }) => {
  const email = process.env.PLAYWRIGHT_EMAIL ?? '';
  const password = process.env.PLAYWRIGHT_PASSWORD ?? '';
  test.skip(!email || !password, 'PLAYWRIGHT_EMAIL and PLAYWRIGHT_PASSWORD are required');

  const login = await request.post(`${apiBase}/auth/login`, { data: { email, password } });
  expect(login.ok()).toBeTruthy();
  const token = (await login.json()).data.tokens.accessToken as string;
  const requests = await request.get(`${apiBase}/sign-requests`, { headers: { Authorization: `Bearer ${token}` } });
  expect(requests.ok()).toBeTruthy();
  const signRequests = (await requests.json()).data.sign_requests as Array<{
    status?: string;
    document?: { id?: number; status?: string; sign_request_id?: number | null };
  }>;
  let signRequest = signRequests.find((candidate) =>
    candidate.document?.id
    && candidate.document.sign_request_id
    && !['completed', 'cancelled', 'archived'].includes(candidate.status ?? '')
    && !['completed', 'cancelled', 'archived'].includes(candidate.document?.status ?? ''),
  );
  if (!signRequest) {
    const documentTypes = await request.get(`${apiBase}/document-types?purpose=sign_request`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(documentTypes.ok()).toBeTruthy();
    const digitalType = (await documentTypes.json()).data.find(
      (item: { require_digital_signing: boolean; require_approval: boolean }) =>
        item.require_digital_signing && !item.require_approval,
    );
    expect(digitalType).toBeTruthy();
    const created = await request.post(`${apiBase}/documents`, {
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      data: {
        title: `Discussion ${Date.now()}`,
        document_type_id: digitalType.id,
        file_name: "discussion.pdf",
        file_base64: "JVBERi0xLjQKJeLjz9MKMyAwIG9iago8PC9UeXBlL1BhZ2VzL0tpZHNbXSAwIFI+L0NvdW50IDA+PgplbmRvYmoKJSVFT0YK",
        mime_type: "application/pdf",
        create_sign_request: true,
        signers: [{ email, name: "Discussion owner", order: 1, type: "manual" }],
      },
    });
    expect(created.ok()).toBeTruthy();
    const document = (await created.json()).data.document;
    signRequest = { status: "draft", document: { id: document.id, status: document.status, sign_request_id: document.sign_request_id } };
  }
  expect(signRequest?.document?.id).toBeTruthy();

  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto(`/documents/${signRequest!.document!.id}/flow#discussion`);
  await expect(page.locator('#discussion').getByRole('heading', { name: 'Thảo luận' })).toBeVisible();
  await expect(page.getByPlaceholder('Viết bình luận cho luồng phê duyệt/ký...')).toBeVisible();
});
