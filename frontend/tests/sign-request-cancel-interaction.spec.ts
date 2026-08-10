import { expect, test } from '@playwright/test';

const session = {
  tokens: { accessToken: 'sign-request-cancel-interaction' },
  user: { id: 1, email: 'admin@example.test', role: 'super_admin' },
  tenant: { id: 1, name: 'Runtime V2', plan: 'test', status: 'active' },
  permissions: ['sign_requests:read', 'sign_requests:update'],
};

test('cancel dialog opened from the action menu releases page pointer events after success', async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem('esign.auth', JSON.stringify(value)), session);
  let cancelled = false;
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/document-types')) return route.fulfill({ json: [] });
    if (url.pathname.endsWith('/sign-requests/41/cancel')) {
      cancelled = true;
      return route.fulfill({ json: { success: true } });
    }
    if (url.pathname.endsWith('/sign-requests/my-requests')) return route.fulfill({ json: {
      sign_requests: [{
        id: 41,
        status: cancelled ? 'cancelled' : 'in_progress',
        flow_state: cancelled ? 'CANCELLED' : 'AWAITING_SIGNATURES',
        created_at: '2026-08-10T10:00:00.000Z',
        document: { id: 51, title: 'Hợp đồng thử hủy', original_file_name: 'hop-dong.pdf', document_number: 'HD-41', document_type: 'Hợp đồng', owner: { id: 1, full_name: 'Admin', email: 'admin@example.test' } },
        workflow_profile: { has_approval: false, has_signing: true, has_internal_electronic_sign: false, has_usb_token_sign: true, has_external_sign: false, submit_intent: 'SIGN_ONLY' },
        execution_summary: { instance_id: 61, run_number: 1, runtime_status: cancelled ? 'CANCELLED' : 'ACTIVE', total_tasks: 1, completed_tasks: 0, current_step: cancelled ? null : { id: 71, order: 1, name: 'Ký USB Token', step_type: 'USB_TOKEN_SIGN', status: 'ACTIVE' }, active_actors: cancelled ? [] : [{ participant_id: 81, user_id: 1, name: 'Admin', email: 'admin@example.test' }] },
        available_actions: cancelled ? ['VIEW', 'ARCHIVE'] : ['VIEW', 'CANCEL'],
        progress: { total: 1, signed: 0, rejected: 0, pending: cancelled ? 0 : 1, percentage: 0, kind: 'signing' },
      }],
      summary: { total: 1, draft: 0, active: cancelled ? 0 : 1, completed: 0, artifact_failed: 0, awaiting_me: 0 },
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1, hasNext: false, hasPrev: false },
    } });
    return route.fulfill({ json: [] });
  });

  await page.goto('/sign-requests');
  const menuButton = page.getByRole('button', { name: 'Thao tác khác' });
  await expect(menuButton).toHaveCount(1);
  await menuButton.click();
  await page.getByRole('menuitem', { name: 'Hủy luồng' }).click();
  await page.getByPlaceholder('Nhập lý do hủy').fill('Thử hủy luồng');
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy luồng' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.body.style.pointerEvents)).not.toBe('none');
  await expect(menuButton).toBeEnabled();
});
