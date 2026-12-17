import { expect, test, type Page } from '@playwright/test';

async function setup(page: Page, role = 'user', permissions = ['archive:view'], fail = false) {
  await page.addInitScript(auth => localStorage.setItem('esign.auth', JSON.stringify(auth)), {
    tokens: { accessToken: 'fixture' }, tenant: { id: 2, name: 'Văn phòng' },
    user: { id: 7, role, full_name: 'Nguyễn An', email: 'an@example.test' }, permissions,
  });
  const rows = [
    ['Quy chế làm việc', 'QC-2026-018', 'completed', 'Đã ban hành phiên bản mới'],
    ['Hợp đồng dịch vụ văn phòng', 'HD-2026-042', 'cancelled', 'Thay đổi phạm vi dịch vụ'],
    ['Phiếu đề nghị mua thiết bị', 'MS-2026-021', 'rejected', ''],
    ['Biên bản nghiệm thu tháng 11', 'BB-2026-015', 'completed', ''],
    ['Kế hoạch đào tạo nhân viên', 'KH-2026-027', 'cancelled', ''],
    ['Phụ lục hợp đồng vận chuyển', 'PL-2026-008', 'completed', ''],
    ...Array.from({length:5}, (_, i) => ['Tài liệu ' + (i + 7), 'HS-' + (i + 7), 'cancelled', '']),
  ].map(([title, document_number, previous_status, archive_reason], i) => ({
    id: 41 + i, title, document_number, previous_status, archive_reason, revision_no: i ? 1 : 2,
    sign_request: i === 2 ? null : {id: 124 - i}, archived_at: '2026-12-' + (21 - i) + 'T02:15:00Z',
  }));
  const calls: string[] = [];
  let rejectWrite = false;
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    if (path === '/roles/my-permissions') return route.fulfill({json: { data: permissions.map(value => {
      const [resource, action] = value.split(':');
      return { resource, action };
    }) }});
    if (!path.startsWith('/archive/documents')) return route.fulfill({json: { notifications: [], count: 0 }});
    calls.push(request.method() + ' ' + path + url.search);
    if (request.method() === 'GET') {
      if (fail) { fail = false; return route.fulfill({status: 503, json: {error: 'fixture'}}); }
      const q = url.searchParams.get('search') || '';
      return route.fulfill({json: {documents: rows.filter(row => (row.title + row.document_number).includes(q))}});
    }
    if (rejectWrite) return route.fulfill({status:403, json:{error:'private-error'}});
    const index = rows.findIndex(row => path.includes('/' + row.id + '/'));
    if (index < 0) return route.fulfill({status:404, json:{}});
    const [removed] = rows.splice(index, 1);
    return route.fulfill({json:{status: removed.previous_status === 'completed' ? 'completed' : 'cancelled'}});
  });
  await page.goto('/archive');
  return { calls, deny: (deny: boolean) => { rejectWrite = deny; } };
}

test('archive list supports filter, safe row navigation and read-only access', async ({ page }) => {
  test.setTimeout(100000);
  const { calls } = await setup(page, 'user', ['archive:view', 'archive:delete_permanently'], true);
  await page.getByRole('button', { name:'Thử lại' }).click();
  const title = page.getByRole('link', {name:'Quy chế làm việc'});
  await expect(title).toHaveAttribute('href','/documents/41/flow');
  await expect(page.getByRole('button', {name:/^(Xem|Khôi phục|Xóa vĩnh viễn)$/})).toHaveCount(0);
  await page.getByRole('button',{name:'Trang sau'}).click();
  await expect(page.getByText('Trang 2/2')).toBeVisible();
  await page.getByRole('button',{name:'Trang trước'}).click();
  const filter = page.getByRole('combobox', {name:'Trạng thái trước'});
  await filter.click();
  await page.getByRole('option',{name:'Từ chối',exact:true}).click();
  await expect(page.getByText('1 tài liệu',{exact:true})).toBeVisible();
  await page.getByRole('button', {name:'Đặt lại bộ lọc'}).click();
  await page.getByRole('textbox').fill('QC & ?');
  await expect(page.getByText('Không có tài liệu phù hợp')).toBeVisible();
  expect(calls).toContain('GET /archive/documents?search=QC%20%26%20%3F');
  await page.getByRole('button', {name:'Đặt lại bộ lọc'}).click();
  await expect(title).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  await page.route('**/api/v1/**/41/flow', route => route.fulfill({status:404,json:{}}));
  await page.getByText('Đã ban hành phiên bản mới',{exact:false}).click();
  await expect(page).toHaveURL(/\/documents\/41\/flow$/, {timeout:25000});
  expect(calls.every(call => call.startsWith('GET '))).toBe(true);
});

test('archive restore and purge confirm the right record, preserve focus and refresh once', async ({ page }) => {
  test.setTimeout(100000);
  const {calls, deny} = await setup(page, 'super_admin');
  const row = page.getByRole('row').filter({hasText:'QC-2026-018'});
  const restore = row.getByRole('button',{name:'Khôi phục'});
  const dialog = page.getByRole('dialog');
  await expect(restore).toBeVisible();
  for (const [width,height] of [[1366,768],[390,844],[360,800],[430,932],[768,1024],[1024,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({width,height});
    await page.locator('main').first().evaluate(el => el.scrollTop = 0);
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await expect.poll(() => page.locator('main').first().evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const capture = async (suffix:string) => {
      if (width === 1366 || width === 390) await page.screenshot({path:'test-results/archive-' + width + suffix + '.png',
        animations:'disabled', style:'nextjs-portal {visibility:hidden}'});
    };
    await capture('');
    const filter = page.getByRole('combobox',{name:'Trạng thái trước'});
    await filter.click();
    await expect(page.getByRole('listbox')).toBeInViewport({ratio:0.98});
    await page.keyboard.press('Escape');
    await expect(filter).toBeFocused();
    await restore.click();
    await expect(dialog).toContainText('trạng thái Hoàn thành');
    await expect(dialog).toContainText('QC-2026-018');
    await expect(dialog.getByRole('button',{name:'Khôi phục'})).toBeInViewport();
    await capture('-restore');
    await page.keyboard.press('Escape');
    await expect(restore).toBeFocused();
    await expect(page).toHaveURL(/\/archive$/);
  }
  expect(calls.filter(call => !call.startsWith('GET '))).toEqual([]);
  await restore.press('Enter');
  await dialog.getByRole('button',{name:'Khôi phục'}).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('textbox')).toBeFocused();
  await expect(page.getByText('Đã khôi phục về Hoàn thành').first()).toBeVisible();
  const next = page.getByRole('row').filter({hasText:'HD-2026-042'});
  await next.getByRole('button',{name:'Khôi phục'}).click();
  await expect(dialog).toContainText('trạng thái Đã hủy');
  await dialog.getByRole('button',{name:'Hủy',exact:true}).click();
  await next.getByRole('button',{name:'Xóa vĩnh viễn'}).click();
  await expect(dialog).toContainText('HD-2026-042');
  deny(true);
  const purge = dialog.getByRole('button',{name:'Xóa vĩnh viễn'});
  await purge.click();
  await expect(dialog.getByRole('alert')).toContainText('Không thể xóa');
  await expect(page.getByText('private-error')).toHaveCount(0);
  deny(false);
  await purge.click();
  await expect(dialog).toHaveCount(0);
  await expect(next).toHaveCount(0);
  expect(calls.filter(call => !call.startsWith('GET '))).toEqual([
    'POST /archive/documents/41/restore','DELETE /archive/documents/42/permanent','DELETE /archive/documents/42/permanent',
  ]);
});

test('archive denies listing without view permission', async ({ page }) => {
  const {calls} = await setup(page,'user',['archive:restore']);
  await expect(page.getByText('Bạn không có quyền xem kho lưu trữ.')).toBeVisible();
  expect(calls).toEqual([]);
});

test('a restore-only operator can restore the last row and returns to the preceding page', async ({ page }) => {
  const { calls } = await setup(page, 'user', ['archive:view', 'archive:restore']);
  await expect(page.getByRole('button', {name:'Xóa vĩnh viễn'})).toHaveCount(0);
  await page.getByRole('button', { name: 'Trang sau' }).click();
  await page.getByRole('button', { name: 'Khôi phục' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('HS-11');
  const button = dialog.getByRole('button', { name: 'Khôi phục', exact: true });
  await button.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Đã khôi phục về Đã hủy').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Quy chế làm việc' })).toBeVisible();
  expect(calls.filter(call => call.startsWith('POST '))).toEqual(['POST /archive/documents/51/restore']);
});
