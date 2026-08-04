import { expect, test } from "@playwright/test";

const apiBase = process.env.PLAYWRIGHT_API_BASE_URL ?? "http://127.0.0.1:4010/api/v1";

test("Documents: displays the document type returned by the list API", async ({ page, request }) => {
  const email = process.env.PLAYWRIGHT_EMAIL ?? "";
  const password = process.env.PLAYWRIGHT_PASSWORD ?? "";
  test.skip(!email || !password, "PLAYWRIGHT_EMAIL and PLAYWRIGHT_PASSWORD are required");

  const login = await request.post(`${apiBase}/auth/login`, {
    data: { email, password },
  });
  expect(login.ok()).toBeTruthy();
  const token = (await login.json()).data.tokens.accessToken as string;

  const suffix = `${test.info().workerIndex}-${Date.now()}`;
  const typeName = `Document list type ${suffix}`;
  const typeResponse = await request.post(`${apiBase}/document-types`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { code: `DL${Date.now().toString().slice(-8)}`, name: typeName, require_numbering: false, require_approval: false, require_digital_signing: false },
  });
  expect(typeResponse.status()).toBe(201);
  const documentTypeId = (await typeResponse.json()).data.id as number;
  const title = `Document list ${suffix}`;
  const validPdf = "JVBERi0xLjQKMSAwIG9iago8PAovVHlwZSAvQ2F0YWxvZwovUGFnZXMgMiAwIFIKPj4KZW5kb2JqCjIgMCBvYmoKPDwKL1R5cGUgL1BhZ2VzCi9LaWRzIFszIDAgUl0KL0NvdW50IDEKL01lZGlhQm94IFswIDAgNjEyIDc5Ml0KPj4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL1BhZ2UKL1BhcmVudCAyIDAgUgovQ29udGVudHMgNCAwIFIKPj4KZW5kb2JqCjQgMCBvYmoKPDwKL0xlbmd0aCAzMwo+PgpzdHJlYW0KQlQKL0YxIDEyIFRmCjEwMCA3MDAgVGQKKFRlc3QpIFRqCkVUCmVuZHN0cmVhbQplbmRvYmoKeHJlZgowIDUKMDAwMDAwMDAwMCA2NTUzNSBmCjAwMDAwMDAwMDkgMDAwMDAgbgowMDAwMDAwMDU4IDAwMDAwIG4KMDAwMDAwMDEzNiAwMDAwMCBuCjAwMDAwMDAxOTYgMDAwMDAgbgp0cmFpbGVyCjw8Ci9TaXplIDUKL1Jvb3QgMSAwIFIKPj4Kc3RhcnR4cmVmCjI3OAolJUVPRg==";
  const created = await request.post(`${apiBase}/documents`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { title, document_type_id: documentTypeId, file_name: `${title}.pdf`, file_base64: validPdf, mime_type: "application/pdf" },
  });
  expect(created.status(), await created.text()).toBe(201);

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/documents");
  const row = page.locator("tbody tr").filter({ hasText: title });
  await expect(row).toBeVisible();
  await expect(row.getByText(typeName, { exact: true })).toBeVisible();
});
