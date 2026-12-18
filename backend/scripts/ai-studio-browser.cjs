// Run from backend after test compilation. Requires a disposable local DB and the local Next.js test instance.
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { chromium, expect } = require('../../frontend/node_modules/@playwright/test');
const bcrypt = require('bcryptjs');
const web = 'http://127.0.0.1:3211';
const api = 'http://127.0.0.1:4010/api/v1';

async function run() {
  const db = new URL(process.env.DATABASE_URL);
  assert.equal(process.env.NODE_ENV, 'test');
  assert.equal(process.env.RUN_POSTGRES_INTEGRATION, '1');
  assert.equal(process.env.APPLICATIONS_ENABLED, 'true');
  assert.equal(process.env.CORS_ORIGIN, web);
  assert.equal(db.hostname, '127.0.0.1');
  assert.equal(db.searchParams.get('schema'), 'applications_ci');
  const { prisma } = require('../.test-dist/src/config/prisma');
  const { app } = require('../.test-dist/src/app');
  const server = app.listen(4010, '127.0.0.1');
  let browser;
  try {
    await once(server, 'listening');
    const [schema] = await prisma.$queryRaw`SELECT current_schema() AS ns`;
    assert.equal(schema.ns, 'applications_ci');
    const tenant = await prisma.tenants.create({ data: { name: 'Synthetic ' + randomUUID(), status: 'active' } });
    const email = randomUUID() + '@example.test';
    const password = randomUUID();
    const user = await prisma.users.create({ data: { tenant_id: tenant.id, email, status: 'active',
      password_hash: await bcrypt.hash(password, 5) } });
    await prisma.tenant_owners.create({ data: { tenant_id: tenant.id, user_id: user.id } });
    const login = await fetch(api + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }) });
    assert.equal(login.status, 200);
    const session = (await login.json()).data;
    const headers = { Authorization: 'Bearer ' + session.tokens.accessToken, 'Content-Type': 'application/json' };
    browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await page.addInitScript(value => localStorage.setItem('esign.auth', JSON.stringify(value)), {
      tokens: { accessToken: session.tokens.accessToken }, user: session.user, tenant: session.tenant, permissions: [],
    });
    const drafts = [];
    page.on('response', response => {
      if (response.url().endsWith('/draft') && response.request().method() === 'PUT') drafts.push(response.status());
    });
    const click = name => page.getByRole('button', { name, exact: true }).click({ timeout: 15000 });
    await page.goto(web + '/applications');
    await click('Tạo ứng dụng');
    await click('Tạo bản nháp');
    const assistant = page.getByRole('tab', { name: 'Trợ lý AI' });
    await assistant.click({ timeout: 15000 });
    const catalog = (await (await fetch(api + '/applications', { headers })).json()).data;
    assert.equal(catalog.apps.length, 1);
    const endpoint = api + '/applications/' + catalog.apps[0].id + '/DEV';
    const read = async () => (await (await fetch(endpoint, { headers })).json()).data;
    const before = await read();
    assert.equal(await page.getByRole('button', { name: 'Quản lý Skill' }).count(), 0);
    assert.equal(await page.locator('a[href="/settings/ai/skills"]').count(), 0);
    await page.getByLabel('Mô tả nhu cầu').fill('Mua hàng trên 500 triệu cần CEO phê duyệt');
    await click('Tạo đề xuất thử');
    await page.getByRole('checkbox', { name: 'Nhà cung cấp' }).uncheck();
    await click('Áp dụng vào bản nháp');
    assert.equal((await read()).draft.hash, before.draft.hash);
    await click('Lưu bản nháp');
    await expect.poll(() => drafts.slice()).toEqual([200]);
    const saved = await read();
    assert.equal(saved.draft.lock_version, before.draft.lock_version + 1);
    assert.equal(saved.active, null);
    assert.equal(saved.aiProof.outputHash, saved.draft.hash);
    assert.deepEqual(saved.aiProof.fields, ['budget']);
    assert.ok(saved.draft.manifest.forms[0].sections[0].fields.includes('budget'));
    assert.ok(!saved.draft.manifest.forms[0].sections[0].fields.includes('cost_center'));
    assert.doesNotMatch(JSON.stringify(saved.draft.manifest), /supplier|500 triệu|CEO|Đối chiếu mã chi phí|Mua hàng thử nghiệm/);
    await page.reload();
    await page.getByRole('button', { name: /Mở Đề nghị thanh toán/ }).click();
    await expect(page.getByRole('button', { name: 'Sửa Ngân sách', exact: true })).toBeVisible();
    await assistant.click();
    await page.getByLabel('Mô tả nhu cầu').fill('Thêm điểm đến công tác');
    await click('Tạo đề xuất thử');
    await click('Áp dụng vào bản nháp');
    const other = await fetch(endpoint + '/draft', { method: 'PUT', headers, body: JSON.stringify({
      lock_version: saved.draft.lock_version, active_release_id: null, manifest: { ...saved.draft.manifest, name: 'Concurrent edit' },
    }) });
    assert.equal(other.status, 200);
    await click('Lưu bản nháp');
    await expect.poll(() => drafts.slice()).toEqual([200, 409]);
    await expect(page.getByText(/Phiên bản đã thay đổi/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lưu bản nháp' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Tạo đề xuất thử' })).toBeDisabled();
    const latest = await read();
    assert.equal(latest.draft.manifest.name, 'Concurrent edit');
    assert.equal(latest.draft.manifest.entities[0].fields.some(f => f.key === 'destination'), false);
    assert.equal(latest.active, null);
    await click('Tải lại');
    await page.getByRole('dialog').getByRole('button', { name: 'Tải lại' }).click();
    await expect(page.getByRole('button', { name: 'Tạo đề xuất thử' })).toBeEnabled();
    await expect(page.getByLabel('Mô tả nhu cầu')).toHaveValue('');
    await expect(page.getByText('Concurrent edit', { exact: true }).first()).toBeVisible();
    await page.goto(web + '/settings/ai/skills');
    await expect(page.getByText('Bạn không có quyền quản lý Skill AI.')).toBeVisible({ timeout: 20000 });
    await page.close();

    const otherTenant = await prisma.tenants.create({ data: { name: 'Synthetic ' + randomUUID(), status: 'active' } });
    async function adminSession(tenantId) {
      const address = randomUUID() + '@example.test';
      await prisma.users.create({ data: { tenant_id: tenantId, email: address, role: 'super_admin',
        status: 'active', password_hash: await bcrypt.hash(password, 5) } });
      const response = await fetch(api + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: address, password }) });
      assert.equal(response.status, 200);
      const { tokens, user, tenant } = (await response.json()).data;
      return { tokens: { accessToken: tokens.accessToken }, user, tenant, permissions: [] };
    }
    const first = await adminSession(tenant.id);
    const second = await adminSession(tenant.id);
    const third = await adminSession(otherTenant.id);
    const context = await browser.newContext();
    async function openLibrary(account) {
      const tab = await context.newPage();
      await tab.addInitScript(value => localStorage.setItem('esign.auth', JSON.stringify(value)), account);
      await tab.goto(web + '/settings/ai/skills');
      await tab.getByRole('tab', { name: 'Skills' }).click();
      await expect(tab.getByRole('button', { name: 'Tạo Skill' })).toBeVisible();
      return tab;
    }
    const admin = await openLibrary(first);
    await admin.getByRole('button', { name: 'Sao chép Gợi ý công thức' }).click();
    await admin.getByLabel('Tên Skill', { exact: true }).fill('Công thức chi phí mẫu');
    await admin.getByRole('button', { name: 'Lưu Skill' }).click();
    const edit = { name: 'Sửa Công thức chi phí mẫu', exact: true };
    await expect(admin.getByRole('button', edit)).toBeVisible();
    await admin.close();
    const colleague = await openLibrary(second);
    await expect(colleague.getByRole('button', edit)).toBeVisible();
    await colleague.close();
    const isolated = await openLibrary(third);
    await expect(isolated.getByRole('button', edit)).toHaveCount(0);
    await isolated.close();
    const settings = api + '/settings/ai/skills/DEV';
    const request = (url, account, method = 'GET', body) => fetch(url, { method,
      headers: { Authorization: 'Bearer ' + account.tokens.accessToken, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined });
    assert.equal((await request(settings, session)).status, 403);
    assert.equal((await request(settings.replace('/DEV', '/PROD'), first)).status, 400);
    const library = (await (await request(settings, first)).json()).data;
    assert.equal(library.skills.length, 1);
    assert.equal(library.used, 2);
    assert.equal((await (await request(settings.replace('/DEV', '/TEST'), first)).json()).data.skills.length, 0);
    const generic = await request(api + '/settings', first);
    assert.equal(generic.status, 200);
    assert.doesNotMatch(await generic.text(), /ai\.library|Công thức chi phí mẫu/);
    assert.equal((await request(endpoint + '/tasks', third)).status, 404);
    const custom = library.skills[0];
    const { dynamicFormAuditService } = require('../.test-dist/src/modules/dynamicForms/dynamicFormAudit.service');
    const record = dynamicFormAuditService.record;
    try {
      dynamicFormAuditService.record = async () => { throw new Error('Simulated audit outage'); };
      assert.equal((await request(settings + '/' + custom.id, first, 'PUT', { ...custom, enabled: false })).status, 500);
    } finally { dynamicFormAuditService.record = record; }
    const afterRollback = (await (await request(settings, first)).json()).data.skills[0];
    assert.deepEqual(afterRollback, custom);
    const logs = await prisma.dynamic_form_audit_events.findMany({ where: { tenant_id: tenant.id,
      aggregate_type: 'ai_configuration', aggregate_id: custom.id } });
    assert.equal(logs.length, 1);
    assert.doesNotMatch(JSON.stringify(logs), /Công thức chi phí mẫu|Thành tiền/);
    const list = async () => (await (await request(endpoint + '/tasks', session)).json()).data;
    assert.equal((await list())[0].id, custom.id);
    assert.equal('instructions' in (await list())[0], false);
    const concurrent = await Promise.all([first, second].map(a =>
      request(settings + '/' + custom.id, a, 'PUT', { ...custom, enabled: false })));
    assert.deepEqual(concurrent.map(r => r.status).sort(), [200, 409]);
    assert.equal((await list()).length, 0);
    const profile = { id: 'LOCAL', region: 'local', retention: 'none', protocol: 'messages', purposes: ['APP_BRIEF_TO_DRAFT'] };
    const policy = { ...library.policy, profiles: [profile], quota: 2 };
    assert.equal((await request(settings + '/policy', first, 'PUT', policy)).status, 200);
    assert.equal((await request(settings + '/LOCAL/test', first, 'POST', {})).status, 200);
    assert.equal((await request(settings + '/policy', first, 'PUT', { ...policy, version: 1, apiKey: 'blocked' })).status, 400);
    const check = { taskId: 'APP_BRIEF_TO_DRAFT', version: 1, operationId: randomUUID(), activeId: null,
      lock_version: latest.draft.lock_version, entity: latest.draft.manifest.entities[0].key, fields: ['supplier'] };
    assert.equal((await request(endpoint + '/tasks/check', session, 'POST', check)).status, 403);
    assert.equal((await request(settings + '/policy', first, 'PUT', { ...policy, version: 1, quota: 3 })).status, 200);
    const results = await Promise.all([1, 2].map(() => request(endpoint + '/tasks/check', session, 'POST', check)));
    assert.deepEqual(results.map(r => r.status), [200, 200]);
    assert.equal((await (await request(settings, first)).json()).data.used, 3);
    await prisma.users.updateMany({ where: { tenant_id: tenant.id, id: second.user.id }, data: { role: 'user' } });
    assert.equal((await request(settings, second)).status, 403);
    const adminRole = await prisma.roles.create({ data: { tenant_id: tenant.id, name: 'Admin' } });
    await prisma.user_roles.create({ data: { role_id: adminRole.id, user_id: second.user.id } });
    for (const action of ['read', 'update']) {
      const pair = { resource: 'settings', action };
      const permission = await prisma.permissions.upsert({ where: { resource_action: pair }, create: pair, update: {} });
      await prisma.role_permissions.create({ data: { role_id: adminRole.id, permission_id: permission.id } });
      assert.equal((await request(settings, second)).status, action === 'read' ? 403 : 200);
    }
    assert.equal((await request(endpoint + '/members', session, 'PUT', { user_id: second.user.id, role: 'BUILDER' })).status, 200);
    assert.equal((await request(endpoint + '/tasks', second)).status, 200);
    assert.equal((await request(endpoint + '/members', session, 'PUT', { user_id: second.user.id, role: 'REVIEWER' })).status, 200);
    assert.equal((await request(endpoint + '/tasks', second)).status, 403);
    const shared = { ...custom, id: randomUUID(), name: 'Thanh toán có mã chi phí', kind: 'APP_SCHEMA_SUGGEST',
      version: 0, enabled: true, presets: ['cost_center'], instructions: 'Hướng dẫn quản trị riêng' };
    const sharedPath = settings + '/' + shared.id;
    assert.equal((await request(sharedPath, first, 'PUT', shared)).status, 200);
    assert.equal((await request(settings + '/policy', first, 'PUT', { ...policy, version: 2, quota: 10 })).status, 200);
    const owner = await context.newPage();
    await owner.addInitScript(value => localStorage.setItem('esign.auth', JSON.stringify(value)), {
      tokens: { accessToken: session.tokens.accessToken }, user: session.user, tenant: session.tenant, permissions: [],
    });
    await owner.goto(web + '/applications');
    await owner.getByRole('button', { name: /Mở Concurrent edit|Mở Đề nghị thanh toán/ }).first().click({ timeout: 15000 });
    await owner.getByRole('tab', { name: 'Trợ lý AI' }).click();
    await owner.getByRole('combobox', { name: 'Mẫu tác vụ' }).click();
    await owner.getByRole('option', { name: shared.name }).click();
    assert.equal(await owner.getByText(shared.instructions).count(), 0);
    await owner.getByLabel('Mô tả nhu cầu').fill('Đề nghị thanh toán chi phí');
    await owner.getByRole('button', { name: 'Tạo đề xuất thử' }).click();
    await expect(owner.getByRole('checkbox', { name: 'Mã trung tâm chi phí' })).toBeChecked();
    assert.equal((await request(sharedPath, first, 'PUT', { ...shared, version: 1, enabled: false })).status, 200);
    await owner.getByRole('button', { name: 'Áp dụng vào bản nháp' }).click();
    await expect(owner.getByText(/Tác vụ đã tắt|Tác vụ không còn khả dụng/)).toBeVisible();
    await expect(owner.getByRole('button', { name: 'Lưu bản nháp' })).toBeDisabled();
    assert.equal((await read()).draft.hash, latest.draft.hash);
    await owner.reload();
    await owner.getByRole('button', { name: /Mở Concurrent edit|Mở Đề nghị thanh toán/ }).first().click();
    await owner.getByRole('tab', { name: 'Trợ lý AI' }).click();
    await owner.getByLabel('Mô tả nhu cầu').fill('Đề nghị thanh toán chi phí');
    await owner.getByRole('button', { name: 'Tạo đề xuất thử' }).click();
    await owner.getByRole('button', { name: 'Áp dụng vào bản nháp' }).click();
    await owner.getByRole('button', { name: 'Lưu bản nháp' }).click();
    await expect.poll(async () => (await read()).draft.lock_version).toBe(latest.draft.lock_version + 1);
    const checked = await read();
    assert.equal(checked.aiProof.outputHash, checked.draft.hash);
    await owner.close();
    assert.equal((await request(endpoint + '/members', session, 'PUT', { user_id: first.user.id, role: 'PUBLISHER' })).status, 200);
    const decision = { lock_version: checked.draft.lock_version, hash: checked.draft.hash };
    assert.equal((await request(endpoint + '/review', session, 'POST', decision)).status, 403);
    assert.equal((await request(endpoint + '/publish', first, 'POST', decision)).status, 409);
    for (const [account, action] of [[second, 'Xác nhận kiểm tra'], [first, 'Xuất bản']]) {
      const tab = await context.newPage();
      await tab.addInitScript(value => localStorage.setItem('esign.auth', JSON.stringify(value)), account);
      await tab.goto(web + '/applications');
      await tab.getByRole('button', { name: /Mở Concurrent edit|Mở Đề nghị thanh toán/ }).first().click({ timeout: 15000 });
      await tab.getByText('Đề xuất đã kiểm tra · Tương thích').click({ timeout: 10000 });
      await expect(tab.getByText('Đầu ra · ' + decision.hash)).toBeVisible();
      await tab.getByRole('button', { name: action, exact: true }).click();
      const response = tab.waitForResponse(r => r.url() === endpoint + (account === second ? '/review' : '/publish') && r.request().method() === 'POST');
      await tab.getByRole('dialog').getByRole('button', { name: action, exact: true }).click();
      assert.equal((await response).status(), 200);
      await tab.close();
    }
    const released = await read();
    assert.equal(released.draft, null);
    assert.equal(released.releases[0].hash, decision.hash);
    const original = await openLibrary(first);
    await expect(original.getByRole('button', edit)).toBeVisible();
    await context.close();
    console.log('PASS Chrome, authenticated API and PostgreSQL: draft reload, conflict recovery, owner denial and shared catalogue, tenant separation, revocation, concurrency, quota and idempotency.');
  } finally {
    await browser?.close();
    server.close();
    await prisma.$disconnect();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
