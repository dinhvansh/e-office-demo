import { expect, test } from '@playwright/test';

test('webhook log filter selects a webhook and clears it without writing', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'fixture' },
    user: { id: 1, full_name: 'Nguyễn An', role: 'super_admin', email: 'an@example.test' },
    tenant: { id: 1, name: 'Văn phòng' }, permissions: ['webhooks:read', 'webhooks:manage'],
  })));
  const requests: string[] = [];
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.includes('/webhooks/')) requests.push(route.request().method() + ' ' + path);
    if (path.endsWith('/webhooks')) return route.fulfill({ json: [
      { id: 42, name: 'Thông báo ký', url: 'https://example.test/events', events: ['sign.completed'], active: true },
    ] });
    return route.fulfill({ json: path.includes('/webhooks/') ? [] : { notifications: [], count: 0 } });
  });
  await page.goto('/webhooks');
  await page.getByRole('tab', { name: 'Nhật ký gửi' }).click({ timeout: 25000 });
  const filter = page.locator('#webhook-log-filter');
  await filter.click();
  await page.getByRole('option', { name: /Thông báo ký/ }).click();
  await expect.poll(() => requests).toContain('GET /api/v1/webhooks/42/logs');
  await filter.click();
  await page.getByRole('option', { name: 'Chọn webhook để xem nhật ký' }).click();
  await expect(filter).toHaveText('Chọn webhook để xem nhật ký');
  expect(requests.every(entry => entry.startsWith('GET '))).toBe(true);
});
