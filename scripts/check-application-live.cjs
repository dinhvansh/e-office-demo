/*
 * Live application-kernel rehearsal. This script intentionally uses only
 * environment supplied credentials and never prints tokens or passwords.
 *
 * Required env: APP_QA_BASE_URL (default http://127.0.0.1:4010/api/v1),
 * APP_QA_PASSWORD, APP_QA_IDS (JSON array of four user ids).
 * Users are owner, reviewer, publisher and record user in that order.
 */
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { resolve } = require('node:path');
const { createRequire } = require('node:module');
const requireFromBackend = createRequire(resolve(__dirname, '../backend/package.json'));
requireFromBackend('ts-node').register({ transpileOnly: true, skipProject: true,
  compilerOptions: { module: 'commonjs', target: 'es2022', moduleResolution: 'node' } });
const { starter, starters } = require('../frontend/features/applications/model/templates.ts');
const { chromium } = require('../frontend/node_modules/playwright');

const base = (process.env.APP_QA_BASE_URL || 'http://127.0.0.1:4010/api/v1').replace(/\/$/, '');
const password = process.env.APP_QA_PASSWORD;
const ids = JSON.parse(process.env.APP_QA_IDS || '[]');
const emails = (process.env.APP_QA_EMAILS || 'owner@wave5.test,reviewer@wave5.test,publisher@wave5.test,user@wave5.test').split(',').map(s => s.trim());
if (!password) throw new Error('APP_QA_PASSWORD is required');
if (emails.length !== 4) throw new Error('APP_QA_EMAILS must contain four comma-separated accounts');
if (ids.length !== 4 || !ids.every(id => Number.isSafeInteger(id) && id > 0) || new Set(ids).size !== 4) throw new Error('APP_QA_IDS must contain four user ids in owner/reviewer/publisher/user order');

async function call(token, path, init = {}) {
  const response = await fetch(base + path, { ...init, headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) } });
  let body = null; try { body = await response.json(); } catch { /* status-only response */ }
  if (!response.ok) throw new Error(`${init.method || 'GET'} ${path} -> HTTP ${response.status} (${body?.error?.code || body?.error || 'unknown'})`);
  return body?.data ?? body;
}
async function login(email) {
  const body = await call('', '/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  assert.ok(body?.tokens?.accessToken, `login did not return an access token for ${email}`);
  return body.tokens.accessToken;
}
function command(method, body) { return { method, body: JSON.stringify(body) }; }

async function verifyBrowserSurface(names) {
  const web = (process.env.APP_QA_WEB_URL || 'http://127.0.0.1:3211').replace(/\/$/, '');
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(web).hostname));
  const code = 'BROWSER_' + randomUUID().slice(0, 8).toUpperCase();
  const title = 'Thanh toán ' + code;
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chrome' });
  try {
    for (let i = 0; i < emails.length; i++) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(web + '/login', { waitUntil: 'domcontentloaded' });
      await page.locator('#login-email').fill(emails[i]);
      await page.locator('#login-password').fill(password);
      await page.locator('button[type="submit"]').click();
      await page.waitForFunction(() => !!JSON.parse(localStorage.getItem('esign.auth') || '{}').tokens?.accessToken, undefined, { timeout: 30000 });
      await page.goto(web + '/applications', { waitUntil: 'networkidle' });
      await assert.doesNotReject(() => page.getByRole('link', { name: /Ứng dụng/ }).first().waitFor({ state: 'visible', timeout: 5000 }));
      for (const name of names) await page.getByRole('button', { name: 'Mở ' + name }).waitFor({ state: 'visible', timeout: 10000 });
      const button = name => page.getByRole('button', { name, exact: true });
      const open = () => button('Mở ' + title + ' · Phát triển').click();
      const confirm = async (name, path) => {
        const response = page.waitForResponse(r => r.url().endsWith('/' + path) && r.request().method() !== 'GET');
        await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
        assert.equal((await response).status(), 200, path);
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
      };
      if (i === 0) {
        await button('Tạo ứng dụng').click();
        await page.getByLabel('Tên ứng dụng', { exact: true }).fill(title);
        await page.getByLabel('Mã ứng dụng', { exact: true }).fill(code);
        await button('Tạo bản nháp').click();
        await button('Đưa lên Hình thức').click();
        await button('Lưu bản nháp').click();
        await page.getByText('Bản nháp 2 · Chờ kiểm tra').waitFor();
        await page.getByRole('tab', { name: 'Thành viên' }).click();
        for (const [id, role] of [[ids[1], 'Kiểm tra'], [ids[2], 'Xuất bản'], [ids[3], 'Người dùng']]) {
          await page.getByLabel('Mã người dùng').fill(String(id));
          await page.getByRole('combobox', { name: 'Vai trò' }).click();
          await page.getByRole('option', { name: role, exact: true }).click();
          await button('Cập nhật quyền').click();
          await confirm('Xác nhận', 'members');
          await page.getByText('#' + id, { exact: true }).waitFor();
        }
        console.log('PASS browser create, reorder, save and grant');
      } else if (i < 3) {
        await open();
        const action = i === 1 ? 'Xác nhận kiểm tra' : 'Xuất bản';
        await page.getByText('Xem cấu hình đã lưu').click();
        const manifest = JSON.parse(await page.locator('details pre').innerText());
        assert.equal(manifest.forms[0].sections[0].fields[0], 'method');
        await button(action).click();
        await confirm(action, i === 1 ? 'review' : 'publish');
        console.log('PASS browser', action);
      } else {
        // Exercise the released projection through the real browser surface.
        await open();
        await page.getByRole('button', { name: 'Tạo hồ sơ' }).click();
        await page.getByLabel('Người nhận').fill('Browser QA');
        await page.getByRole('button', { name: 'Thêm dòng' }).click();
        await page.getByLabel('Khoản chi').fill('Browser item');
        await page.getByLabel('Thành tiền').fill('1');
        await page.getByRole('button', { name: 'Lưu hồ sơ' }).click();
        await page.getByText('Browser QA', { exact: false }).waitFor({ state: 'visible', timeout: 15000 });
        await page.getByRole('button').filter({ hasText: 'Browser QA' }).first().click();
        await page.getByRole('button', { name: 'Chỉnh sửa' }).click();
        await page.getByLabel('Người nhận').fill('Browser QA updated');
        await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
        await page.getByText('Browser QA updated', { exact: false }).waitFor({ state: 'visible', timeout: 15000 });
        await page.reload();
        await open();
        await page.getByText('Browser QA updated', { exact: true }).waitFor();
        console.log('PASS browser user create/update and reload persisted record');
      }
      console.log(`PASS browser ${emails[i]}`);
      await context.close();
    }
  } finally { await browser.close(); }
}

(async () => {
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
  const tokens = await Promise.all(emails.map(login));
  const apps = [];
  const names = [];
  for (const template of starters.filter(item => ['PAYMENT', 'TRAVEL', 'PURCHASE'].includes(item.code))) {
    const code = `${template.code}_QA_${randomUUID().slice(0, 8).toUpperCase()}`;
    const manifest = starter(code, `${template.name} QA ${code}`, template);
    names.push(manifest.name);
    const created = await call(tokens[0], '/applications', command('POST', { code, name: manifest.name, environment: 'TEST', manifest }));
    const app = created?.app || created;
    assert.ok(app?.id, `create did not return an app for ${template.code}`);
    const root = `/applications/${encodeURIComponent(app.id)}/TEST`;
    if (ids.length) {
      await call(tokens[0], root + '/members', command('PUT', { user_id: Number(ids[1]), role: 'REVIEWER' }));
      await call(tokens[0], root + '/members', command('PUT', { user_id: Number(ids[2]), role: 'PUBLISHER' }));
      await call(tokens[0], root + '/members', command('PUT', { user_id: Number(ids[3]), role: 'USER' }));
    }
    const ownerWorkspace = await call(tokens[0], root);
    assert.ok(ownerWorkspace?.draft?.hash, `draft missing for ${template.code}`);

    const reviewerWorkspace = await call(tokens[1], root);
    await call(tokens[1], root + '/review', command('POST', { hash: reviewerWorkspace.draft.hash, lock_version: reviewerWorkspace.draft.lock_version }));
    const publisherWorkspace = await call(tokens[2], root);
    await call(tokens[2], root + '/publish', command('POST', { hash: publisherWorkspace.draft.hash, lock_version: publisherWorkspace.draft.lock_version }));
    const released = await call(tokens[3], root);
    assert.ok(released.active, `publish did not activate ${template.code}`);
    const entity = released.active.entities[0].key;
    const values = template.code === 'PAYMENT' ? { vendor: 'QA', method: 'Tiền mặt', lines: [{ expense: 'QA', amount: '1' }] } :
      template.code === 'TRAVEL' ? { destination: 'QA', start: '2026-12-18', end: '2026-12-19', lines: [{ expense: 'QA', amount: '1' }] } :
      { supplier: 'QA', budget: '1', lines: [{ item: 'QA', amount: '1' }] };
    const row = await call(tokens[3], root + '/records/' + encodeURIComponent(entity), command('POST', { values }));
    assert.ok(row?.id, `record create did not return a row for ${template.code}`);
    console.log(`PASS ${template.code} create/review/publish/record`);
    apps.push(app.id);
  }
  await verifyBrowserSurface(names);
  console.log(`PASS live application rehearsal (${apps.length} templates)`);
})().catch(error => { console.error(`FAIL ${error.message}`); process.exitCode = 1; });
