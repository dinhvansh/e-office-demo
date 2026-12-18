import { test, expect } from '@playwright/test';
import { dynamicForm as vi } from '../i18n/locales/vi/dynamicForm';
import { dynamicForm as en } from '../i18n/locales/en/dynamicForm';

test('Dynamic Form catalogs have matching keys and parameters', () => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort());
  for (const key of Object.keys(vi) as (keyof typeof vi)[]) {
    expect(en[key].trim()).not.toBe('');
    expect(en[key].match(/\{\w+\}/g)?.sort()).toEqual(vi[key].match(/\{\w+\}/g)?.sort());
  }
});

test('switch languages without altering the draft, inspect release and edit on seven widths', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1366, height: 768 });
  const writes: unknown[] = [];
  await page.addInitScript(() => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'locale-test' }, user: { id: 1, role: 'super_admin', full_name: 'Admin', email: 'admin@example.test' },
    tenant: { id: 1, name: 'Test' }, permissions: ['document_types:read', 'document_types:update'],
  })));
  const documentType = { id: 1, code: 'PAYMENT', name: 'Đề nghị thanh toán', is_active: true };
  const initial = { version: 1, sections: [{ id: 'general', title: 'Chứng từ', columns: 2, fields: [] }] };
  const version = { id: 11, version_no: 1, status: 'DRAFT', definition_json: initial, definition_hash: 'fixture', lock_version: 1 };
  await page.route('**/api/v1/**', async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    let data: unknown = [];
    if (req.method() !== 'GET') writes.push(req.postDataJSON());
    if (path.endsWith('/dynamic-form-capabilities')) data = {
      dynamic_forms: true, docx_template: true, erp_integration: true, form_workflow_conditions: true,
    };
    if (path.endsWith('/configuration')) data = { documentType, configuration: { lock_version: 0 } };
    if (path.includes('/form-definitions/by-document-type/')) data = { ...documentType, versions: [version] };
    if (path.includes('/document-templates/by-document-type/')) data = { versions: [] };
    if (path.endsWith('/dependencies')) data = { compiled: false, computed_order: [], review_required_fields: [] };
    if (path.endsWith('/releases')) data = [{ id: 2, version_no: 1, status: 'DRAFT', creation_mode: 'UPLOAD_ONLY', lock_version: 2 }];
    if (path.endsWith('/form-definition-versions/11') && req.method() === 'PUT') {
      version.definition_json = req.postDataJSON().definition_json;
      version.lock_version++;
      data = version;
    }
    await route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/document-types/1/configure');
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(tab('Tổng quan')).toBeVisible();
  await expect(tab('Mẫu DOCX')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Cách tạo hồ sơ' })).toBeVisible();
  await tab('Dynamic Form').click();
  await expect(button('Kiểm tra form')).toBeVisible();
  await page.locator('header').getByRole('button').filter({ hasText: 'Admin' }).click();
  await page.getByRole('menuitem', { name: 'Ngôn ngữ' }).hover();
  await page.getByRole('menuitemradio', { name: 'English' }).click();
  await expect(tab('Dynamic Form')).toHaveAttribute('aria-selected', 'true');
  for (const name of ['Overview', 'DOCX template', 'Workflow & conditions', 'ERP integration', 'Test & publish', 'Versions']) {
    await expect(tab(name)).toBeVisible();
  }
  await expect(button('Validate form')).toBeVisible();
  await expect(page.getByLabel('Section name Chứng từ')).toHaveValue('Chứng từ');
  expect(writes).toEqual([]);
  for (const [width, height] of [[360,800],[390,844],[430,932],[768,1024],[1366,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    if (width < 1280) await button('Components').click();
    await page.getByLabel('Find components').fill('payment');
    await expect(button('Add Amount')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    if (process.env.STUDIO_EVIDENCE && [390, 1366].includes(width)) await page.screenshot({
      path: process.env.STUDIO_EVIDENCE + '/form-en-' + width + '.png', animations: 'disabled', style: 'nextjs-portal{visibility:hidden}',
    });
  }
  await button('Add Amount').click();
  await expect(page.getByLabel('Display name')).toHaveValue('Amount');
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({ definition_json: { sections: [{ id: 'general', title: 'Chứng từ',
    fields: [{ key: 'form.amount', label: 'Amount', type: 'MONEY' }] }] } });
  await tab('Test & publish').click();
  await expect(button('Publish release')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Creation mode' })).toBeDisabled();
  await tab('Versions').click();
  await expect(page.getByText('Version history')).toBeVisible();
  expect(writes).toHaveLength(1);
});
