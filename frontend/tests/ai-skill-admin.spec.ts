import { test, expect, type Page } from '@playwright/test';

const path = '/settings/ai/skills';
const grants = ['settings:read', 'settings:update'];
async function visit(page: Page, role = 'admin', permissions = grants, live = false) {
  await page.addInitScript(({ role, permissions }) => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'settings-test' }, user: { id: 8, role, email: 'test@example.test', full_name: 'Quản trị' },
    tenant: { id: 2, name: 'Minh An' }, permissions,
  })), { role, permissions });
  const writes: string[] = [];
  const skills = new Map<string, Record<string, unknown>>();
  let policy = { version: 0, quota: 100, budgetCents: 0, profiles: [] };
  await page.route('**/api/v1/**', route => {
    const req = route.request();
    if (req.method() !== 'GET') writes.push(req.url());
    if (req.url().includes('/settings/ai/skills/')) {
      if (req.method() === 'PUT') {
        const body = req.postDataJSON();
        if (body.id) skills.set(body.id, { ...body, version: body.version + 1 });
        else policy = { ...body.policy, version: body.policy.version + 1 };
      }
      if (req.url().endsWith('/models/test')) return route.fulfill({ json: { success: true, data: ['demo-model', 'another-model'] } });
      if (req.method() === 'POST') return route.fulfill({ json: { success: true,
        data: { profile: 'LOCAL', input: 20, output: 8, elapsedMs: 1 } } });
      return route.fulfill({ json: { success: true, data: { skills: [...skills.values()], policy, used: 0, connections: { enabled: live, vault: true, origins: ['https://api.openai.com', 'http://127.0.0.1:5481'], configured: [], usage: { count: 0, micros: 0 } } } } });
    }
    const data = req.url().endsWith('/notifications/unread-count') ? { count: 0 } :
      req.url().endsWith('/roles/my-permissions') ? permissions.map(value => {
      const [resource, action] = value.split(':'); return { resource, action };
    }) : req.url().endsWith('/applications') ? { canCreate: false, apps: [] } : [];
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto(path);
  return writes;
}

for (const [role, permissions] of [['user', grants], ['admin', ['settings:read']], ['admin', ['settings:update']]] as const) {
  test(role + ' denied without both admin and settings grants ' + permissions.join(','), async ({ page }) => {
    await visit(page, role, [...permissions]);
    await expect(page.getByText('Bạn không có quyền quản lý Skill AI.')).toBeVisible();
    await expect(page.locator('a[href="' + path + '"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Tạo Skill' })).toHaveCount(0);
  });
}

test('admin manages a tenant catalogue without opening an application', async ({ page }) => {
  test.setTimeout(90000);
  const writes = await visit(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('tab', { name: 'Skills' }).click();
  const create = button('Tạo Skill');
  await expect(create).toBeVisible();
  await expect(page.locator('a[href="' + path + '"]').first()).toBeVisible();
  const modal = page.getByRole('dialog');
  await create.click();
  await modal.getByLabel('Tên Skill').fill('Thanh toán nội bộ');
  await modal.getByLabel('Hướng dẫn nghiệp vụ').fill('Đối chiếu hóa đơn và mã trung tâm chi phí.');
  await modal.getByLabel('Ví dụ', { exact: true }).fill('Đề nghị thanh toán văn phòng phẩm');
  await modal.getByRole('checkbox', { name: 'Số hóa đơn' }).check();
  await modal.getByRole('checkbox', { name: 'Mã trung tâm chi phí' }).check();
  for (const [width, height] of [[1366,768],[360,800],[390,844],[430,932],[768,1024],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await button('Lưu Skill').click({ trial: true });
    expect(await modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
    if (process.env.STUDIO_EVIDENCE && [390,1366].includes(width)) await page.screenshot({
      path: process.env.STUDIO_EVIDENCE + '/skill-editor-' + width + '.png', animations: 'disabled', style: 'nextjs-portal{visibility:hidden}',
    });
  }
  await button('Lưu Skill').click();
  await expect(create).toBeFocused();
  await button('Thử Thanh toán nội bộ').click();
  await modal.getByRole('button', { name: 'Chạy thử' }).click();
  await expect(modal.getByRole('status')).toContainText('Số hóa đơn · invoice_number');
  await expect(modal.getByRole('status')).toContainText('Mã trung tâm chi phí · cost_center');
  await page.keyboard.press('Escape');
  await button('Sửa Thanh toán nội bộ').click();
  await modal.getByRole('checkbox', { name: 'Số hóa đơn' }).uncheck();
  await button('Lưu Skill').click();
  await expect(page.getByText('Đang bật · v2')).toBeVisible();
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/settings/ai/skills/DEV/*', async route => {
    await delayed;
    await route.fallback();
  }, { times: 1 });
  await button('Tắt Thanh toán nội bộ').click();
  await expect(create).toBeDisabled();
  await expect(button('Sửa Thanh toán nội bộ')).toBeDisabled();
  await expect(button('Sao chép Thanh toán nội bộ')).toBeDisabled();
  release();
  await expect(button('Bật Thanh toán nội bộ')).toBeEnabled();
  await page.reload();
  await page.getByRole('tab', { name: 'Skills' }).click();
  await expect(button('Thử Thanh toán nội bộ')).toHaveCount(0);
  await button('Bật Thanh toán nội bộ').click();
  await button('Sao chép Thanh toán nội bộ').click();
  await modal.getByLabel('Tên Skill').fill('Thanh toán nội bộ');
  await button('Lưu Skill').click();
  await expect(modal.getByRole('alert')).toContainText('Tên Skill đã có');
  await modal.getByLabel('Tên Skill').fill('Thanh toán chi nhánh');
  await button('Lưu Skill').click();
  await expect(modal).toBeHidden();
  await expect(button('Sửa Thanh toán chi nhánh')).toBeEnabled();
  await page.getByLabel('Tìm Skill').fill('chi nhánh');
  await expect(page.getByLabel('Tìm Skill')).toHaveValue('chi nhánh');
  await expect(button('Sửa Thanh toán chi nhánh')).toBeVisible();
  await expect(button('Sửa Thanh toán nội bộ')).toHaveCount(0);
  await page.getByLabel('Tìm Skill').clear();
  for (const [width, height] of [[1366,768],[360,800],[390,844],[430,932],[768,1024],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect(button('Sửa Thanh toán nội bộ')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    if (process.env.STUDIO_EVIDENCE && [390,1366].includes(width)) await page.screenshot({
      path: process.env.STUDIO_EVIDENCE + '/skill-admin-' + width + '.png', animations: 'disabled', style: 'nextjs-portal{visibility:hidden}',
    });
  }
  expect(writes).toHaveLength(5);
  expect(writes.every(url => url.includes('/settings/ai/skills/DEV/'))).toBe(true);
});

test('super admin tests a workflow, independent from any application', async ({ page }) => {
  const writes = await visit(page, 'super_admin', []);
  const modal = page.getByRole('dialog');
  await page.getByRole('tab', { name: 'Skills' }).click();
  await page.getByRole('button', { name: 'Sao chép Thiết kế quy trình' }).click();
  await modal.getByLabel('Tên Skill').fill('Duyệt thanh toán');
  await modal.getByLabel('Ngưỡng duyệt (VND)').fill('500000000');
  await modal.getByLabel('Cấp duyệt khi vượt ngưỡng').fill('CEO');
  await modal.getByRole('button', { name: 'Lưu Skill' }).click();
  await page.getByRole('button', { name: 'Thử Duyệt thanh toán' }).click();
  await modal.getByLabel('Số tiền thử (VND)').fill('500000001');
  await modal.getByRole('button', { name: 'Chạy thử' }).click();
  await expect(modal.getByText('Kết quả thử → CEO')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Thử Duyệt thanh toán' })).toBeFocused();
  const stored = await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('eo.admin.skills.v2')).map(k => [k, localStorage.getItem(k)]));
  expect(stored).toHaveLength(0);
  expect(writes).toHaveLength(1);
});

test('all seven admin trials use disposable samples', async ({ page }) => {
  const writes = await visit(page);
  await page.setViewportSize({ width: 360, height: 800 });
  const modal = page.getByRole('dialog');
  await page.getByRole('tab', { name: 'Skills' }).click();
  for (const [name, output] of [
    ['Phác thảo trường từ mô tả', 'Nhà cung cấp · supplier'],
    ['Bổ sung trường cho biểu mẫu', 'Ngân sách · budget'],
    ['Thiết kế quy trình', 'Kết quả thử → Giữ luồng hiện tại'],
    ['Liên kết trường DOCX', '{{vendor}} → Người nhận'],
    ['Gợi ý công thức', 'SUM(lines[].amount)'],
    ['Tóm tắt văn bản', 'Hạn quyết toán là 15 ngày.'],
    ['Giải thích lỗi cấu hình', 'Nhập nhãn cho expense'],
  ]) {
    const open = page.getByRole('button', { name: 'Thử ' + name, exact: true });
    await open.click();
    if (name === 'Thiết kế quy trình') {
      await modal.getByLabel('Ngưỡng duyệt (VND)').fill('500000000');
      await modal.getByLabel('Cấp duyệt khi vượt ngưỡng').fill('CEO');
      await modal.getByLabel('Số tiền thử (VND)').fill('500000000');
    }
    if (['Liên kết trường DOCX', 'Tóm tắt văn bản'].includes(name))
      await modal.getByRole('button', { name: 'Dùng ví dụ' }).click();
    await modal.getByRole('button', { name: 'Chạy thử' }).click();
    await expect(modal.getByRole('status')).toContainText(output);
    expect(await modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
  }
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('eo.admin.skills')))).toEqual([]);
  expect(writes).toEqual([]);
});

test('admin configures simulated provider without credential fields', async ({ page }) => {
  const writes = await visit(page);
  await page.getByRole('tab', { name: 'Nhà cung cấp' }).click();
  await page.getByRole('button', { name: /OpenAI/ }).click();
  await page.getByText(/Cài đặt nâng cao/).click();
  await page.getByLabel('Chỉ mô phỏng tại chỗ').check();
  await page.getByLabel('Mã cấu hình').fill('LOCAL');
  await page.getByRole('button', { name: 'Lưu cấu hình AI' }).click();
  await expect(page.getByText(/1 cấu hình/)).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Kiểm tra mô phỏng' }).click();
  await expect(page.getByText(/Mô phỏng đạt/)).toBeVisible();
  for (const width of [360, 390, 430, 768, 1366, 1648, 1920]) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.STUDIO_EVIDENCE && [390, 1366].includes(width)) {
      await page.getByRole('tabpanel').scrollIntoViewIfNeeded();
      await page.screenshot({ path: process.env.STUDIO_EVIDENCE + '/provider-' + width + '.png',
        animations: 'disabled', style: 'nextjs-portal{visibility:hidden}' });
    }
  }
  expect(writes.map(url => new URL(url).pathname.split('/').at(-1))).toEqual(['policy', 'test']);
});

test('server switch permits setup but blocks live requests and never refills a key', async ({ page }) => {
  const writes = await visit(page);
  await page.getByRole('tab', { name: 'Nhà cung cấp' }).click();
  await page.getByRole('button', { name: /OpenAI/ }).click();
  await expect(page.getByRole('button', { name: 'Tải model' })).toBeDisabled();
  await page.getByLabel('Model', { exact: true }).fill('example');
  const secret = page.locator('input[type=password]');
  await secret.fill('synthetic-test-only');
  await expect(page.getByLabel('Bật kết nối cho môi trường này')).toBeDisabled();
  await page.getByRole('button', { name: 'Lưu cấu hình AI' }).click();
  await expect(page.getByText(/1 cấu hình/)).toBeVisible();
  await page.getByRole('button', { name: 'Sửa OPENAI' }).click();
  await expect(secret).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Kiểm tra kết nối thật' })).toHaveCount(0);
  expect(writes).toHaveLength(1);
});

test('gateway discovery, budget, history and responsive setup', async ({ page }) => {
  const writes = await visit(page, 'admin', grants, true);
  await page.getByRole('button', { name: /API tùy chỉnh/ }).click();
  const modal = page.getByRole('dialog');
  for (const width of [360, 390, 430, 768, 1366, 1648, 1920]) {
    await page.setViewportSize({ width, height: width < 768 ? 800 : 768 });
    expect(await modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
    await modal.getByRole('button', { name: 'Lưu cấu hình AI' }).click({ trial: true });
  }
  await modal.locator('input[type=password]').fill('synthetic-local-only');
  await modal.getByRole('button', { name: 'Tải model' }).click();
  await modal.getByRole('combobox', { name: 'Model', exact: true }).click();
  await page.getByRole('option', { name: 'demo-model' }).click();
  await modal.getByLabel('Bật kết nối cho môi trường này').check();
  await modal.getByLabel('Ngân sách ngày (USD)').fill('2');
  await modal.getByRole('button', { name: 'Lưu cấu hình AI' }).click();
  await expect(modal).toBeHidden();
  await expect(page.getByText(/demo-model · local/)).toBeVisible();
  await page.getByRole('tab', { name: 'Nhật ký' }).click();
  await expect(page.getByText(/Chưa có lượt gọi AI/)).toBeVisible();
  expect(writes.map(url => new URL(url).pathname.split('/').at(-1))).toEqual(['test', 'policy']);
});
