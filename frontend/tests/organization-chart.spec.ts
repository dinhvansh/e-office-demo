import { expect, test, type Page } from '@playwright/test';
import { reportingTree, layoutChart } from '../features/organization/model/chart';

const names = ['Ban điều hành', 'Kinh doanh', 'Vận hành', 'Nhân sự', 'Kế toán', 'Kho vận', 'Sản xuất'];
const heads = ['Nguyễn Minh Anh', 'Lê Hoàng Nam', 'Trần Thu Hà', 'Phạm Phương Linh', 'Vũ Đức Long', 'Đỗ Văn Hùng', 'Bùi Ngọc Lan'];
const people = names.map((name, i) => ({
  id: i + 1, department_id: i + 1, full_name: heads[i], email: 'manager' + i + '@example.test',
  department: { name, id: i + 1 }, position: { id: i + 1, name: i ? 'Trưởng phòng' : 'Giám đốc', code: 'P' + i },
  manager_id: i > 4 ? 3 : i ? 1 : null,
}));
function dept(i: number, children: unknown[] = []) {
  return { id: i + 1, code: ['BĐH', 'KD', 'VH', 'NS', 'KT', 'KV', 'SX'][i], name: names[i],
    manager_id: i + 1, manager: people[i], children, _count: { users: 1 }, is_active: i !== 6 };
}
const tree = [dept(0, [dept(1), dept(2, [dept(5), dept(6)]), dept(3), dept(4)])];

async function open(page: Page, fail = false, edit = false, team = people) {
  const permissions = ['departments:read', 'positions:read', 'users:read', ...(edit ? ['users:update', 'departments:update', 'users:create'] : [])];
  await page.addInitScript(permissions => localStorage.setItem('esign.auth', JSON.stringify({
    tokens: { accessToken: 'chart-test' }, user: { id: 1, role: 'user', full_name: 'Minh Anh', email: 'test@example.test' },
    permissions, tenant: { id: 1, name: 'Công ty Minh An' },
  })), permissions);
  const writes: string[] = [];
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== 'GET') writes.push(path);
    if (path.endsWith('/roles/my-permissions')) return route.fulfill({ json: { data: permissions.map(key => {
      const [resource, action] = key.split(':');
      return { resource, action };
    }) } });
    if (path.endsWith('/departments/tree')) {
      if (fail) return route.fulfill({ status: 500, json: {} });
      const data = structuredClone(tree);
      if (team.length > people.length) (data[0].children[1] as ReturnType<typeof dept>)._count.users += team.length - people.length;
      return route.fulfill({ json: data });
    }
    const id = Number(path.match(/departments\/(\d+)\/organization/)?.[1]);
    if (id) return route.fulfill({ json: { department: { ...dept(id - 1), users: [people[id - 1]], support_managers: [] },
      available_users: team, positions: people.map(person => person.position) } });
    return route.fulfill({ json: { count: 0, notifications: [] } });
  });
  await page.goto('/organization');
  return { writes, recover: () => { fail = false; } };
}

test('chart renders connected departments and reporting lines with responsive navigation', async ({ page }) => {
  test.setTimeout(90000);
  const { writes } = await open(page);
  const chart = page.getByRole('region', { name: 'Sơ đồ tổ chức' });
  await expect(chart.getByText('Sản xuất')).toBeVisible();
  await expect(chart.getByText('Tạm dừng')).toBeVisible();
  for (const [width, height] of [[1366,768],[360,800],[390,844],[430,932],[768,1024],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.locator('main').first().evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(chart.getByText('Công ty Minh An')).toBeInViewport();
    if (width === 390) {
      const before = await chart.evaluate(el => el.scrollLeft);
      const rect = await chart.boundingBox();
      await page.mouse.move(rect!.x + 30, rect!.y + 25);
      await page.mouse.down();
      await page.mouse.move(rect!.x + 135, rect!.y + 25, { steps: 5 });
      await page.mouse.up();
      expect(await chart.evaluate(el => el.scrollLeft)).toBeLessThan(before);
      await page.getByRole('button', { name: 'Căn giữa sơ đồ' }).click();
    }
    if (width === 1366 || width === 390) await page.screenshot({ path: 'test-results/org-chart-' + width + '.png',
      animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
  }
  await chart.getByRole('button', { name: 'Thu gọn Vận hành' }).click();
  await expect(chart.getByText('Kho vận')).toHaveCount(0);
  const search = page.getByPlaceholder('Tên phòng, mã hoặc trưởng phòng');
  await search.fill('kho van');
  await expect(chart.getByText('Kho vận')).toBeInViewport();
  await expect(chart.getByText('Kế toán')).toHaveCount(0);
  await expect(chart.getByText('Vận hành')).toBeVisible();
  await search.clear();
  await expect(chart.getByText('Kho vận')).toHaveCount(0);
  await page.getByRole('button', { name: 'Nhân sự', exact: true }).click();
  await expect(chart.getByText('Trần Thu Hà')).toBeVisible();
  await page.getByRole('button', { name: 'Phóng to' }).click();
  await expect(page.getByText('115%')).toBeVisible();
  await page.getByRole('button', { name: 'Căn giữa sơ đồ' }).click();
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(chart.getByText('Nguyễn Minh Anh')).toBeInViewport();
  await page.screenshot({ path: 'test-results/org-people-1366.png', animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
  const person = chart.getByRole('button', { name: /Trần Thu Hà/ }).first();
  await person.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Đỗ Văn Hùng');
  await expect(dialog).toContainText('Nguyễn Minh Anh');
  await page.keyboard.press('Escape');
  await expect(person).toBeFocused();
  await person.click();
  await dialog.getByRole('button', { name: 'Mở phòng ban' }).click();
  await expect(page.getByRole('heading', { name: 'Vận hành', exact: true })).toBeVisible();
  await expect(page.locator('main table')).toContainText('Trần Thu Hà');
  expect(writes).toEqual([]);
});

test('orphaned managers and cycles cannot hide people or recurse forever', () => {
  const nodes = reportingTree([{ id: 1, manager_id: 2, email: 'a' }, { id: 2, manager_id: 1, email: 'b' },
    { id: 3, manager_id: 99, email: 'c' }, { id: 4, manager_id: 2, email: 'd' }]);
  expect(nodes.filter(n => n.broken)).toHaveLength(2);
  expect(layoutChart(nodes, '', new Set(), true).boxes).toHaveLength(4);
});

test('switching from chart keeps unsaved directory edits until confirmation', async ({ page }) => {
  const { writes } = await open(page, false, true);
  await page.getByRole('tab', { name: 'Danh sách' }).click();
  await page.getByRole('combobox', { name: 'Chưa chỉ định', exact: true }).first().click();
  await page.getByRole('option', { name: 'Chưa chỉ định', exact: true }).click();
  await expect(page.getByText('Có thay đổi chưa lưu')).toBeVisible();
  await page.getByRole('tab', { name: 'Sơ đồ' }).click();
  await page.getByText('Kinh doanh', { exact: true }).click();
  await page.getByRole('button', { name: 'Mở phòng ban' }).click();
  await expect(page.getByText('Bỏ thay đổi chưa lưu?')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Danh sách' }).click();
  await expect(page.getByText('Có thay đổi chưa lưu')).toBeVisible();
  await page.getByRole('button', { name: /Kinh doanh/ }).click();
  await page.getByRole('button', { name: 'Bỏ thay đổi và chuyển' }).click();
  await expect(page.getByRole('heading', { name: 'Kinh doanh', exact: true })).toBeVisible();
  expect(writes).toEqual([]);
});

test('tree errors offer retry and empty search is recoverable', async ({ page }) => {
  const { recover } = await open(page, true);
  await expect(page.getByText('Không thể tải phòng ban')).toBeVisible({ timeout: 20000 });
  recover();
  await page.getByRole('button', { name: /Thử lại/ }).click();
  await page.getByPlaceholder('Tên phòng, mã hoặc trưởng phòng').fill('xxxxxx');
  await expect(page.getByText('Không có kết quả phù hợp')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa tìm kiếm' }).click();
  await expect(page.getByText('Ban điều hành', { exact: true })).toBeVisible();
});

test('a department expands in place with direct members and individual details', async ({ page }) => {
  const extra = ['Phan Khánh An', 'Đặng Hoài Thu', 'Đào Ngọc Minh'].map((full_name, i) => ({
    ...people[2], id: 50 + i, full_name, email: 'staff' + i + '@example.test', manager_id: i === 1 ? 50 : 3,
    position: { id: 42, name: i === 0 ? 'Tổ trưởng vận hành' : 'Chuyên viên vận hành', code: 'CV' },
  }));
  const { writes } = await open(page, false, false, [...extra, ...people]);
  const chart = page.getByRole('region', { name: 'Sơ đồ tổ chức' });
  const card = chart.getByText('Vận hành', { exact: true });
  const team = chart.getByRole('group', { name: 'Nhân sự phòng Vận hành' });
  for (const [width, height] of [[1366,768],[390,844],[360,800],[430,932],[768,1024],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await card.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const lead = team.getByText('Trần Thu Hà', { exact: true });
    const supervisor = team.getByText('Phan Khánh An', { exact: true });
    const report = team.getByText('Đặng Hoài Thu', { exact: true });
    const sibling = team.getByText('Đào Ngọc Minh', { exact: true });
    await expect(lead).toBeInViewport();
    await expect(team.getByText('Báo cáo ngoài phòng')).toHaveCount(1);
    const row = (await supervisor.boundingBox())!.y;
    expect(row).toBeGreaterThan((await lead.boundingBox())!.y);
    expect((await report.boundingBox())!.y).toBeGreaterThan(row);
    expect((await sibling.boundingBox())!.y).toBeCloseTo(row, 0);
    await expect(team.getByText('Đỗ Văn Hùng')).toHaveCount(0);
    const rect = await team.boundingBox();
    const child = await chart.getByText('Kho vận', { exact: true }).boundingBox();
    expect(child!.y).toBeGreaterThan(rect!.y + rect!.height);
    if (width === 1366 || width === 390) await page.screenshot({ path: 'test-results/department-team-' + width + '.png',
      animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
    await team.getByRole('button', { name: 'Ẩn cấp dưới của Phan Khánh An' }).click();
    await expect(report).toHaveCount(0);
    await expect(sibling).toBeVisible();
    await team.getByRole('button', { name: 'Hiện cấp dưới của Phan Khánh An' }).click();
    await expect(report).toBeVisible();
    const employee = team.getByRole('button').filter({ hasText: 'Phan Khánh An' });
    await employee.click();
    await expect(page.getByRole('dialog')).toContainText('staff0@example.test');
    await expect(page.getByRole('dialog')).toContainText('Quản lý trực tiếp · Trần Thu Hà');
    await page.keyboard.press('Escape');
    await expect(employee).toBeFocused();
    await card.click();
    await expect(team).toHaveCount(0);
  }
  expect(writes).toEqual([]);
});

test('long teams can be panned and multiple departments can stay open', async ({ page }) => {
  const team = Array.from({ length: 12 }, (_, i) => ({ ...people[2], id: i + 100, manager_id: 3, full_name: 'Employee ' + i }));
  await open(page, false, false, [...people, ...team]);
  const chart = page.getByRole('region', { name: 'Sơ đồ tổ chức' });
  await chart.getByText('Vận hành', { exact: true }).click();
  await chart.getByText('Kinh doanh', { exact: true }).click();
  await expect(chart.getByRole('group')).toHaveCount(2);
  const list = chart.getByRole('group', { name: 'Nhân sự phòng Vận hành' });
  expect(await chart.evaluate(el => el.scrollWidth > el.clientWidth)).toBeTruthy();
  await list.getByRole('button', { name: 'Ẩn cấp dưới của Trần Thu Hà' }).click();
  await expect(list.getByText('Employee 11')).toHaveCount(0);
  await list.getByRole('button', { name: 'Hiện cấp dưới của Trần Thu Hà' }).click();
  await list.getByText('Employee 11', { exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Employee 11');
});

test('saved directory users appear in both charts without resetting a pending edit', async ({ page }) => {
  await open(page, false, true);
  await page.route('**/api/v1/users', route => route.fulfill({ json: { ...people[0], id: 88,
    full_name: 'Mai Anh', email: 'mai@example.test' } }));
  await page.getByRole('tab', { name: 'Danh sách' }).click();
  await page.getByRole('combobox', { name: 'Chưa chỉ định', exact: true }).first().click();
  await page.getByRole('option', { name: 'Chưa chỉ định', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo nhân sự mới' }).click();
  const modal = page.getByRole('dialog');
  await modal.locator('input').first().fill('Mai Anh');
  await modal.locator('input[type=email]').fill('mai@example.test');
  await modal.locator('input[type=password]').fill('Test-only-2026');
  await modal.getByRole('combobox').first().click();
  await page.getByRole('option', { name: 'Giám đốc' }).click();
  await modal.getByRole('button', { name: 'Tạo mới' }).click();
  await expect(modal).toHaveCount(0);
  await page.getByRole('tab', { name: 'Sơ đồ' }).click();
  const chart = page.getByRole('region', { name: 'Sơ đồ tổ chức' });
  await chart.getByText('Ban điều hành', { exact: true }).click();
  await expect(chart.getByText('Mai Anh', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Nhân sự', exact: true }).click();
  await expect(chart.getByText('Mai Anh', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Danh sách' }).click();
  await expect(page.getByText('Có thay đổi chưa lưu')).toBeVisible();
});
