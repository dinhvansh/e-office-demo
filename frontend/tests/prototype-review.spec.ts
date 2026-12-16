import { expect, test } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const url = pathToFileURL(path.resolve(process.cwd(), '../docs/product/e-office-platform/prototype/index.html')).href;

test('prototype employee journey validates and tracks a synthetic request', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'Tạo yêu cầu', exact: true }).last().click();
  await page.getByRole('button', { name: 'Tạo bản nháp' }).first().click();
  await page.getByLabel('Số tiền (VND)').fill('0');
  await page.getByRole('button', { name: 'Kiểm tra & gửi' }).click();
  await expect(page.getByRole('status')).toContainText('lớn hơn 0');
  await page.getByLabel('Số tiền (VND)').fill('150000001');
  await page.getByRole('button', { name: 'Kiểm tra & gửi' }).click();
  await expect(page.getByText('CEO · Phê duyệt theo điều kiện')).toBeVisible();
  await page.getByRole('button', { name: 'Phê duyệt mô phỏng' }).click();
  await expect(page.getByRole('heading', { name: 'Theo dõi hồ sơ' })).toBeVisible();
});

test('prototype studio generation and review gate remain simulated', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'Studio', exact: true }).click();
  await page.getByRole('button', { name: 'AI Builder', exact: true }).first().click();
  await page.getByRole('button', { name: 'Sinh đề xuất mô phỏng' }).click();
  await expect(page.getByRole('heading', { name: 'Đề xuất giả lập' })).toBeVisible();
  await page.getByRole('button', { name: 'Kiểm thử bản nháp' }).click();
  await expect(page.getByRole('button', { name: 'Publish mô phỏng' })).toBeDisabled();
  await page.getByRole('button', { name: 'Validate mô phỏng' }).click();
  await page.getByRole('button', { name: 'Review mô phỏng' }).click();
  await expect(page.getByRole('button', { name: 'Publish mô phỏng' })).toBeEnabled();
});

test('prototype access simulation and responsive state navigation', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await page.getByRole('button', { name: 'Kiểm tra quyền', exact: true }).click();
  await page.getByRole('button', { name: 'Kiểm tra mô phỏng' }).click();
  await expect(page.locator('#accessResult')).toContainText('DENY (mô phỏng)');
  await page.getByRole('combobox', { name: 'Vai trò', exact: true }).click();
  await page.getByRole('option', { name: 'Publisher', exact: true }).click();
  await page.getByRole('button', { name: 'Kiểm tra mô phỏng' }).click();
  await expect(page.locator('#accessResult')).toContainText('ALLOW (mô phỏng)');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('combobox', { name: 'Màn hình', exact: true }).click();
  await page.getByRole('option', { name: 'Danh mục 153 hạng mục', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Danh mục yêu cầu' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Trạng thái màn hình' }).click();
  await page.getByRole('option', { name: 'Không có quyền', exact: true }).click();
  await expect(page.getByText('Bạn không có quyền thực hiện thao tác này.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('V2 dashboard exposes task tabs, date navigation, local search and AI demo', async ({ page }) => {
  await page.setViewportSize({ width: 1648, height: 928 });
  await page.goto(url);
  await expect(page.getByRole('heading', { name: /Chào anh Minh/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Công việc của tôi' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tiến trình yêu cầu' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lịch làm việc' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'AI Assistant' })).toBeVisible();
  await page.screenshot({ path: 'test-results/e-office-v2-desktop.png', fullPage: true });
  await page.getByRole('button', { name: 'Đã giao (5)' }).click();
  await expect(page.getByText('Đề nghị thanh toán nhà cung cấp', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ngày 16 tháng 12', exact: true }).click();
  await expect(page.getByText('Không có lịch mẫu ngày 16/12.')).toBeVisible();
  await page.getByLabel('Hỏi AI', { exact: true }).fill('Tạo ứng dụng');
  await page.getByRole('button', { name: 'Gửi yêu cầu AI' }).click();
  await expect(page.getByText('Đây là trợ lý mô phỏng.', { exact: false })).toBeVisible();
  await page.getByLabel('Tìm công việc, văn bản, hồ sơ').fill('Form Builder');
  await page.locator('#topPopup').getByRole('button', { name: 'Form Builder' }).click();
  await expect(page.getByRole('heading', { name: 'Form Builder' })).toBeVisible();
  await page.getByRole('button', { name: 'Trang chủ', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/e-office-v2-mobile.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('V2 form, workflow and data workbenches support local editing and invalidate review', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'Studio', exact: true }).click();
  await page.getByRole('button', { name: 'Cấu hình', exact: true }).click();
  await page.getByRole('button', { name: 'Thêm Văn bản', exact: true }).click();
  await page.getByLabel('Nhãn trường').fill('Mã chứng từ');
  await page.getByRole('button', { name: 'Áp dụng nhãn' }).click();
  await expect(page.locator('.designer-field').filter({ hasText: 'Mã chứng từ' })).toBeVisible();
  await page.getByRole('button', { name: 'Mobile', exact: true }).click();
  await expect(page.locator('.form-sheet')).toHaveClass(/mobile-preview/);
  await page.locator('.context-tabs').getByRole('button', { name: 'Quy trình' }).click();
  await page.locator('[data-add-step="USB_TOKEN_SIGN"]').click();
  await page.getByLabel('Tên bước').fill('Ký tài liệu');
  await page.getByRole('button', { name: 'Lưu cấu hình bước' }).click();
  await expect(page.locator('.flow-node-v2').filter({ hasText: 'Ký tài liệu' })).toBeVisible();
  await page.locator('.context-tabs').getByRole('button', { name: 'Dữ liệu' }).click();
  await page.getByLabel('Tên field mới').fill('invoice_no');
  await page.getByRole('button', { name: '+ Thêm TEXT' }).click();
  await expect(page.getByText('invoice_no', { exact: true })).toBeVisible();
  await page.locator('.context-tabs').getByRole('button', { name: 'Phát hành' }).click();
  await page.getByRole('button', { name: 'Validate mô phỏng' }).click();
  await page.getByRole('button', { name: 'Review mô phỏng' }).click();
  await expect(page.getByRole('button', { name: 'Publish mô phỏng' })).toBeEnabled();
  await page.locator('.context-tabs').getByRole('button', { name: 'Biểu mẫu' }).click();
  await page.getByRole('button', { name: 'Thêm Ngày', exact: true }).click();
  await page.locator('.context-tabs').getByRole('button', { name: 'Phát hành' }).click();
  await expect(page.getByRole('button', { name: 'Publish mô phỏng' })).toBeDisabled();
});

test('workflow conditions route the sample through the same branch in the diagram and simulator', async ({page})=>{
  await page.goto(url+'#flow');
  const choose=async(name:string,option:string)=>{
    await page.getByRole('combobox',{name,exact:true}).click();
    await page.getByRole('option',{name:option,exact:true}).click();
  };
  const active=page.locator('.branch.active');
  await page.locator('#ruleNode').click();
  await page.getByLabel('Giá trị 1').fill('200000000');
  await page.getByLabel('Số tiền thử').fill('200000000');
  await expect(active).toContainText('Sai');
  await page.getByLabel('Số tiền thử').fill('200000001');
  await expect(active).toContainText('Đúng');
  await page.locator('#addRule').click();
  await page.getByLabel('Phòng ban thử').fill('IT');
  await expect(active).toContainText('Sai');
  await choose('Nhóm điều kiện','Một trong các điều kiện (OR)');
  await choose('Nếu đúng','Pháp chế kiểm tra');
  await expect(active).toContainText('Pháp chế');
  await choose('Phân công','Chọn trước khi gửi');
  await choose('Thời hạn mẫu (SLA)','48 giờ');
  await expect(page.getByRole('combobox',{name:'Kích hoạt',exact:true})).toBeDisabled();
  await page.getByText('Xem lộ trình',{exact:true}).click();
  await expect(page.locator('#view')).toContainText('Pháp chế kiểm tra');
  await expect(page.locator('#view')).toContainText('48 giờ');
  await page.getByText('Sửa quy trình',{exact:true}).click();
  await choose('Trường 2','Ngày');
  await choose('Toán tử 2','Trong khoảng');
  await expect(active).toHaveCount(0);
  await page.getByLabel('Đến 2').fill('2026-12-16');
  await expect(active).toHaveCount(1);
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.locator('#editRule').click();
  await page.getByText('Xóa dòng 2').click();
  await expect(page.locator('#ruleNode')).toContainText('200.000.000');
});

test('V2 inner list filters and admin profiles are functional local demos', async ({ page }) => {
  await page.goto(url);
  await page.getByRole('button', { name: 'Công việc', exact: false }).first().click();
  await page.getByRole('button', { name: 'Ký số', exact: true }).last().click();
  await expect(page.locator('#taskRowsV2 tbody tr')).toHaveCount(1);
  await page.getByLabel('Tìm công việc', { exact: true }).fill('khong-ton-tai');
  await expect(page.getByText('Không tìm thấy dữ liệu mẫu phù hợp.')).toBeVisible();
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await page.getByRole('button', { name: /Pháp nhân B/ }).click();
  await expect(page.locator('.surface').filter({ has: page.getByRole('heading', { name: 'Danh sách phòng ban' }) }).getByText('Legal', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Vai trò & quyền', exact: true }).click();
  await page.locator('[data-role-profile="Publisher"]').click();
  await expect(page.getByRole('heading', { name: 'Publisher', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Nhật ký', exact: true }).click();
  await page.getByRole('button', { name: 'Deny', exact: true }).click();
  await expect(page.locator('#auditRowsV2 tbody tr')).toHaveCount(2);
});

const V2Groups = [
  ['workspace', ['home','inbox','create','draft','approval','sign','track','documents']],
  ['studio', ['apps','form','flow','data','template','integration','ai','release']],
  ['admin', ['org','roles','fields','access','tokens','audit','catalog']],
] as const;
for (const [zone, screens] of V2Groups) {
  test('V2 '+zone+' screen rendering and responsive evidence', async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    for (const id of screens) {
      await page.setViewportSize({ width:1648,height:928 });
      await page.evaluate(name => (window as unknown as {go:(id:string)=>void}).go(name),id);
      await expect(page.locator('#view h1')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id+' desktop overflow').toBe(true);
      await page.screenshot({path:'test-results/e-office-v2-'+id+'-desktop.png',fullPage:true});
      await page.setViewportSize({width:390,height:844});
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id+' mobile overflow').toBe(true);
      await page.screenshot({path:'test-results/e-office-v2-'+id+'-mobile.png',fullPage:true});
    }
    expect(errors).toEqual([]);
  });
}

test('shared V2 dropdown opens themed overlay, supports keyboard and avoids clipping', async ({ page }) => {
  await page.setViewportSize({width:1648,height:928});
  await page.goto(url);
  await page.evaluate(() => (window as unknown as {go:(id:string)=>void}).go('integration'));
  const state = page.getByRole('combobox',{name:'Trạng thái màn hình'});
  await state.scrollIntoViewIfNeeded();
  await state.click();
  const menu = page.getByRole('listbox',{name:'Trạng thái màn hình'});
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('option',{name:'Bình thường',exact:true})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('select:visible')).toHaveCount(0);
  const box=await menu.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x+box!.width).toBeLessThanOrEqual(1648);
  expect(box!.y+box!.height).toBeLessThanOrEqual(928);
  await page.screenshot({path:'test-results/e-office-v2-dropdown-desktop.png'});
  await state.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(state).toBeFocused();
  await state.press('Enter');
  await state.press('End');
  await state.press('Enter');
  await expect(page.getByText('Dữ liệu đã thay đổi. Tải lại để kiểm tra phiên bản.')).toBeVisible();
  await page.getByRole('button',{name:'Về trạng thái bình thường'}).click();
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('combobox',{name:'Trạng thái màn hình'}).click();
  await expect(menu).toBeVisible();
  const mobileBox=await menu.boundingBox();
  expect(mobileBox!.x).toBeGreaterThanOrEqual(0);
  expect(mobileBox!.x+mobileBox!.width).toBeLessThanOrEqual(390);
  expect(mobileBox!.y+mobileBox!.height).toBeLessThanOrEqual(844);
  await page.screenshot({path:'test-results/e-office-v2-dropdown-mobile.png'});
  await menu.getByRole('option',{name:'Không có quyền',exact:true}).click();
  await expect(page.getByText('Bạn không có quyền thực hiện thao tác này.')).toBeVisible();
});

test('all prototype dropdowns use the shared V2 component, including regenerated controls',async({page})=>{
  await page.goto(url);
  for(const [,screens] of V2Groups){
    for(const id of screens){
      await page.evaluate(name=>(window as unknown as {go:(id:string)=>void}).go(name),id);
      await expect(page.locator('select:visible')).toHaveCount(0);
      const count=await page.locator('select').count();
      await expect(page.locator('.v2-select-trigger')).toHaveCount(count);
    }
  }
  await page.evaluate(()=>(window as unknown as {go:(id:string)=>void}).go('flow'));
  await page.getByRole('combobox',{name:'Completion policy'}).click();
  await page.getByRole('option',{name:'ANY',exact:true}).click();
  await page.getByRole('button',{name:'Lưu cấu hình bước'}).click();
  await expect(page.locator('.flow-node-v2[aria-pressed="true"]')).toContainText('ANY');
  await page.evaluate(()=>(window as unknown as {go:(id:string)=>void}).go('template'));
  await page.getByRole('combobox',{name:'Ánh xạ purpose'}).click();
  await page.getByRole('option',{name:'vendor',exact:true}).click();
  await expect(page.getByRole('combobox',{name:'Ánh xạ purpose'})).toContainText('vendor');
});

test('EX06 directory covers eight groups, deep links and all responsive layouts', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  await page.locator('#nav [data-go="directory"]').click();
  await expect(page.locator('#hub-results section')).toHaveCount(8);
  const ids = await page.locator('#hub-results [data-go]').evaluateAll(rows => rows.map(row => row.getAttribute('data-go')!));
  expect(new Set(ids).size).toBe(78);
  await page.getByLabel('Tìm màn hình', { exact: true }).fill('hop dong');
  await page.locator('#hub-results [data-go="contracts"]').click();
  await expect(page).toHaveURL(/#contracts$/);
  await page.goBack();
  await expect(page.locator('#hub-query')).toHaveValue('hop dong');
  await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click();
  await page.getByRole('combobox', { name: 'Nhóm chức năng' }).click();
  await page.getByRole('option', { name: 'Văn phòng & hợp đồng' }).click();
  await expect(page.locator('#hub-results section')).toHaveCount(1);
  for (const [width,height] of [[390,844],[768,1024],[1366,768],[1920,1080]]) {
    await page.setViewportSize({width,height});
    for (const id of ['directory', ...ids]) {
      const result = await page.evaluate(key => {
        (window as unknown as {go:(id:string)=>void}).go(key);
        return Boolean(document.querySelector('#view h1')?.textContent) &&
          location.hash === '#'+key && document.documentElement.scrollWidth <= innerWidth &&
          !document.querySelector('select:not([hidden])');
      },id);
      expect(result, id+' at '+width).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});

test('EX06 electronic signing requires two fields and two explicit decisions', async ({ page }) => {
  await page.goto(url+'#newsign');
  const view = page.locator('#view');
  const click = (name: string) => view.getByRole('button', {name,exact:true}).click();
  await page.getByLabel('Tiêu đề văn bản').fill('Quy chế mẫu A');
  await click('Đặt vị trí ký');
  await click('Gửi mô phỏng');
  await expect(page.getByRole('status')).toContainText('đủ hai ô ký');
  await click('Đặt ô ký 1');
  await click('Đặt ô ký 2');
  await click('Gửi mô phỏng');
  await expect(view).toContainText('Quy chế mẫu A');
  await click('Mở hồ sơ');
  await click('Mở bản xem trước');
  await click('Xem lại và ký');
  await click('Quay lại');
  await expect(view).toContainText('Lượt ký 1/2');
  for (const step of [1,2]) {
    await expect(view).toContainText('Lượt ký '+step+'/2');
    await click('Xem lại và ký');
    await click('Xác nhận ký mẫu');
    if (step === 1) {
      await page.evaluate(() => { location.hash = 'signlist'; });
      await view.locator('.x-row').filter({ hasText: 'Quy chế mẫu A' }).click();
      await click('Chi tiết trình ký');
      await expect(page).toHaveURL(/#signdetail$/);
      await click('Mở hồ sơ');
      await click('Mở bản xem trước');
    }
  }
  await expect(view).toContainText('Hoàn tất bản mẫu');
  await expect(view.locator('.x-sign')).toHaveCount(2);
});

test('EX06 filters, local changes, workflow thresholds and denial state', async ({ page }) => {
  await page.goto(url+'#users');
  const view = page.locator('#view');
  await view.getByLabel('Tìm trong danh sách').fill('thu ha');
  await expect(view.locator('.x-row:visible')).toHaveCount(1);
  await view.locator('.x-row:visible').click();
  await view.getByRole('button', {name:'Tạm khóa mẫu'}).click();
  await expect(view).toContainText('Đã tạm khóa');
  await page.getByRole('combobox', {name:'Trạng thái màn hình'}).click();
  await page.getByRole('option', {name:'Không có quyền'}).click();
  await expect(view).not.toContainText('Trần Thu Hà');
  await page.goto(url+'#simulate');
  await view.getByRole('button', {name:'100 triệu',exact:true}).click();
  await expect(view).not.toContainText('Giám đốc');
  await view.getByRole('button', {name:'100 triệu + 1'}).click();
  await expect(view).toContainText('Giám đốc');
});

test('EX06 horizontal workflow keeps the order while arranging blocks', async ({ page }) => {
  await page.setViewportSize({width:1440,height:900});
  await page.goto(url+'#flow');
  const board = page.locator('#wf-viewport');
  const nodes = page.locator('#wf-world .wf-terminal, #wf-world .flow-node-v2');
  const positions = () => nodes.evaluateAll(elements => elements.map(el => {
    const {x,y,width,height} = el.getBoundingClientRect();
    return {x,y,width,mid:y+height/2};
  }));
  const before = await positions();
  expect(before).toHaveLength(4);
  for (let i=1;i<before.length;i++) {
    expect(before[i].x).toBeGreaterThan(before[i-1].x+before[i-1].width);
    expect(Math.abs(before[i].mid-before[0].mid)).toBeLessThan(1);
  }
  const drag = async (x:number,y:number,dx:number,dy:number) => {
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:8});
    await page.mouse.up();
  };
  await drag(before[1].x+40,before[1].mid,2,46);
  expect((await positions())[1].mid).toBeGreaterThan(before[1].mid+30);
  await board.scrollIntoViewIfNeeded();
  const bounds = (await board.boundingBox())!;
  await drag(bounds.x+30,bounds.y+25,-36,0);
  expect((await positions())[0].x).toBeLessThan(before[0].x-25);
  await page.locator('[data-camera="align"]').click();
  await expect(nodes.nth(1)).toContainText('Trưởng phòng');
  await page.locator('[data-add-step="USB_TOKEN_SIGN"]').click();
  await page.locator('[data-wf-move="-1"]').click();
  await expect(nodes.nth(2)).toContainText('USB Token');
  await page.setViewportSize({width:390,height:844});
  await page.locator('[data-wf-jump="2"]').click();
  await expect(nodes.nth(3)).toHaveAttribute('aria-pressed','true');
  await page.locator('[data-camera="fit"]').click();
  const mobile = (await board.boundingBox())!;
  for(const node of await positions()){
    expect(node.x).toBeGreaterThanOrEqual(mobile.x);
    expect(node.x+node.width).toBeLessThanOrEqual(mobile.x+mobile.width);
  }
  await page.locator('[data-camera="actual"]').click();
  await expect(page.locator('[data-camera="actual"]')).toHaveText('100%');
  await board.focus();
  await page.keyboard.press('-');
  await expect(page.locator('[data-camera="actual"]')).toHaveText('80%');
});

test('local document selection and discussion preserve the outstanding decision',async({page})=>{
  await page.goto(url+'#newsign');
  await page.locator('#sourceFile').setInputFiles({name:'Hop-dong.docx',mimeType:'application/octet-stream',buffer:Buffer.from('fixture')});
  await page.locator('#view').getByText('Đặt vị trí ký',{exact:true}).click();
  await expect(page.locator('.x-sheet')).toContainText('Hop-dong.docx');
  for (const i of [1,2]) await page.locator('#view').getByText('Đặt ô ký '+i,{exact:true}).click();
  await page.locator('#view').getByText('Gửi mô phỏng',{exact:true}).click();
  await page.locator('#view').getByText('Mở hồ sơ',{exact:true}).click();
  await page.locator('#view').getByText('Mở bản xem trước',{exact:true}).click();
  await page.locator('#reply').fill('Bổ sung phụ lục A');
  await page.locator('#postReply').click();
  await page.locator('#view').getByText('Xem lại và ký',{exact:true}).click();
  await expect(page.locator('#conversation')).toContainText('Bổ sung phụ lục A');
  await expect(page.locator('#view')).toContainText('Lượt ký 1/2');
  await page.goto(url+'#approval');
  await expect(page.locator('#conversation')).toBeEmpty();
  await page.locator('#comment').fill('Đang xem xét');
  await page.locator('#reply').fill('Xin thêm báo giá');
  await page.locator('#postReply').click();
  await expect(page.locator('#comment')).toHaveValue('Đang xem xét');
  await expect(page.locator('#conversation')).toContainText('Xin thêm báo giá');
});

test('account menu toggles, returns focus and opens personal preferences', async ({ page }) => {
  await page.goto(url + '#home');
  const account = page.locator('[data-popup="profile"]');
  const menu = page.locator('#topPopup');
  for (const width of [320, 390, 641, 768, 851, 1024, 1366]) {
    await page.setViewportSize({ width, height: 640 });
    const brand = page.locator(width <= 640 ? '.mobile-brand' : '.brand');
    expect(await brand.evaluate(node => node.scrollWidth <= node.clientWidth && getComputedStyle(node).whiteSpace === 'nowrap')).toBe(true);
    await account.click();
    await expect(menu).toBeInViewport({ ratio: 1 });
    await account.click();
    await expect(menu).toBeHidden();
  }
  await account.press('Enter');
  await page.keyboard.press('Escape');
  await expect(account).toBeFocused();
  for (const key of ['profile', 'avatar', 'signature', 'password', 'language']) {
    await account.click();
    await menu.locator('[data-account="' + key + '"]').click();
    await expect(page.locator('#view [data-account="' + key + '"]')).toHaveAttribute('aria-pressed', 'true');
  }
});

test('system settings switch providers, simulate mail and isolate watermarks by status', async ({ page }) => {
  await page.goto(url+'#system');
  const view = page.locator('#view');
  const choose = async (name: string, label: string) => {
    await view.getByRole('combobox',{name,exact:true}).click();
    await page.getByRole('option',{name:label,exact:true}).click();
  };
  await choose('Nhà cung cấp','Outlook');
  await expect(view.locator('[name=host]')).toHaveValue('smtp.office365.com');
  await choose('Xác thực','OAuth 2.0');
  await expect(view.getByLabel('OAuth Client ID')).toBeVisible();
  await choose('Kịch bản thử','Lỗi xác thực');
  await view.getByRole('button',{name:'Gửi email thử'}).click();
  await expect(page.locator('#mail-result')).toContainText('Lỗi xác thực');
  await view.getByRole('button',{name:'Dấu nền tài liệu'}).click();
  await view.getByLabel('Nội dung dấu nền').fill('NỘI BỘ');
  await view.getByLabel('Lặp dấu nền').check();
  await expect(view.locator('#stamp-layer > div')).toHaveCount(3);
  await choose('Trạng thái tài liệu','Hoàn thành');
  await expect(view.locator('#stamp-layer')).not.toContainText('NỘI BỘ');
  await choose('Trạng thái tài liệu','Bản nháp');
  await expect(view.locator('#stamp-layer')).toContainText('NỘI BỘ');
});

test('account creation, approval and removal keep the correct selected member', async ({page})=>{
  await page.setViewportSize({width:390,height:640});
  await page.goto(url+'#users');
  const dlg=page.getByRole('dialog');
  const view=page.locator('#view');
  await view.locator('[data-op="edit:new"]').click();
  await dlg.getByLabel('Tên hiển thị').fill('Thành viên thử');
  await dlg.getByLabel('Email',{exact:true}).fill('account@example.test');
  await dlg.getByRole('combobox',{name:'Phòng ban',exact:true}).click();
  await page.getByRole('option').last().click();
  await dlg.getByRole('button',{name:'Lưu thay đổi'}).click();
  await expect(view.locator('.x-lead')).toContainText('Thành viên thử');
  await view.locator('[data-op="decision:approve"]').click();
  await dlg.getByRole('button',{name:'Xác nhận'}).click();
  await expect(view.locator('.x-row[aria-pressed=true]')).toContainText('Hoạt động');
  await view.locator('[data-op=remove]').click();
  await dlg.getByRole('button',{name:'Xác nhận'}).click();
  await expect(view).not.toContainText('Thành viên thử');
});

test('library preserves the document when sharing, archiving and restoring',async({page})=>{
  await page.goto(url+'#documents');
  const dlg=page.getByRole('dialog');
  const view=page.locator('#view');
  await view.locator('[data-op=uploadDoc]').click();
  await dlg.locator('input[type=file]').setInputFiles({name:'phieu.pdf',mimeType:'application/pdf',buffer:Buffer.from('sample')});
  await dlg.getByLabel('Tên hiển thị').fill('Phiếu thử nghiệm');
  await dlg.locator('[type=submit]').click();
  await view.locator('[data-op="openDoc:0"]').click();
  await expect(view).toContainText('Phiếu thử nghiệm');
  await view.locator('[data-op=grant]').click();
  await dlg.locator('[type=submit]').click();
  await dlg.getByRole('button',{name:'Thu hồi'}).click();
  await dlg.locator('[type=submit]').click();
  await expect(dlg.getByRole('button',{name:'Thu hồi'})).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.goto(url+'#documents');
  await view.locator('[data-op="docMenu:0"]').click();
  await dlg.locator('[data-op=archiveDoc]').click();
  await dlg.locator('[type=submit]').click();
  await expect(view).not.toContainText('Phiếu thử nghiệm');
  await page.goto(url+'#archive');
  await view.locator('.x-row').filter({hasText:'Phiếu thử nghiệm'}).click();
  await view.locator('[data-op=restore]').click();
  await dlg.locator('[type=submit]').click();
  await page.goto(url+'#documents');
  await expect(view).toContainText('Phiếu thử nghiệm');
});

test('reject needs a reason and attachments do not take an approval decision',async({page})=>{
  await page.goto(url+'#approval');
  const view=page.locator('#view');
  await view.locator('[data-action=reject]').click();
  await expect(page.locator('#comment')).toBeFocused();
  await view.locator('[data-op=attach]').click();
  await page.locator('dialog input[type=file]').setInputFiles({name:'bao-gia.pdf',mimeType:'application/pdf',buffer:Buffer.from('sample')});
  await page.locator('dialog [type=submit]').click();
  await expect(page.getByRole('dialog')).toContainText('bao-gia.pdf');
  await page.keyboard.press('Escape');
  await page.locator('#comment').fill('Cần làm rõ');
  await view.locator('[data-action=reject]').click();
  await expect(page).toHaveURL(/#track$/);
  await page.goBack();
  await expect(view.locator('[data-action=approve]')).toBeDisabled();
});

test('advanced position editor adds, undoes and restores a field',async({page})=>{
  await page.goto(url+'#positionsign');
  const dlg=page.getByRole('dialog');
  await page.locator('[data-op=position]').click();
  await dlg.locator('#position-page').click({position:{x:40,y:80}});
  await dlg.locator('[type=submit]').click();
  await expect(page.locator('#view')).toContainText('Người ký · 1/2');
  await page.locator('[data-op=undo]').click();
  await expect(page.locator('#view')).toContainText('Người ký · 0/2');
  await page.locator('[data-op=redo]').click();
  await expect(page.locator('#view')).toContainText('Người ký · 1/2');
});

test('workflow blocks validate thresholds, and document types respect the forms switch',async({page})=>{
  await page.goto(url+'#flow');
  const dlg=page.getByRole('dialog');
  await page.locator('[data-op=blocks]').click();
  await dlg.getByRole('combobox',{name:'Tài chính kiểm tra'}).click();
  await page.getByRole('option',{name:'Khối 1'}).click();
  await dlg.getByRole('combobox',{name:'Khối 1',exact:true}).click();
  await page.getByRole('option',{name:'MINIMUM_N'}).click();
  await dlg.locator('[name=min0]').fill('3');
  await dlg.locator('[type=submit]').click();
  await expect(dlg.getByRole('alert')).toContainText('vượt');
  await dlg.locator('[name=min0]').fill('2');
  await dlg.locator('[type=submit]').click();
  await expect(page.locator('#rx-summary')).toContainText('MINIMUM_N 2');
  await page.goto(url+'#types');
  await page.locator('[data-op=toggleForm]').click();
  await dlg.locator('[type=submit]').click();
  await page.goto(url+'#create');
  await expect(page.locator('[data-app]').first()).toBeDisabled();
  await page.locator('[data-op=start]').click();
  await expect(dlg.locator('[data-op=startForm]')).toHaveCount(0);
  await dlg.getByRole('button',{name:'Tải PDF lên'}).click();
  await expect(page).toHaveURL(/#newsign$/);
});

test('webhook test and token revocation never contact a network',async({page})=>{
  const calls:string[]=[];
  page.on('request',r=>{if(/^https?:/.test(r.url()))calls.push(r.url())});
  await page.goto(url+'#webhooks');
  const dlg=page.getByRole('dialog');
  await page.locator('[data-op=hookTest]').click();
  await dlg.locator('[type=submit]').click();
  await expect(dlg).toContainText('200 · Đã nhận');
  await page.keyboard.press('Escape');
  await page.locator('[data-op=token]').click();
  await dlg.locator('[name=name]').fill('Kết nối mẫu');
  await dlg.locator('[type=submit]').click();
  await dlg.getByRole('button',{name:'Thu hồi'}).click();
  await dlg.locator('[type=submit]').click();
  await expect(dlg).toContainText('Đã thu hồi');
  expect(calls).toEqual([]);
});

test('studio rejects duplicate columns and draft PDF can recover from a failed conversion',async({page})=>{
  await page.goto(url+'#form');
  const dlg=page.getByRole('dialog');
  await page.locator('[data-op=table]').click();
  await dlg.locator('[name=columns]').fill('price,price');
  await dlg.locator('[type=submit]').click();
  await expect(dlg.getByRole('alert')).toContainText('trùng');
  await dlg.locator('[name=columns]').fill('price,total');
  await dlg.locator('[type=submit]').click();
  await expect(page.locator('#rx-summary')).toContainText('chi_phi');
  await page.goto(url+'#draft');
  await page.locator('#purpose').fill('Chi phí dự án');
  await page.locator('[data-op=pdf]').click();
  await dlg.locator('[name=fail]').check();
  await dlg.locator('[type=submit]').click();
  await expect(page.locator('#rx-summary')).toContainText('Lỗi chuyển đổi');
  await page.locator('[data-op=pdf]').click();
  await dlg.getByRole('button',{name:'Thử lại'}).click();
  await expect(page.locator('#rx-summary')).toContainText('Sẵn sàng');
  await page.locator('[data-op=pdf]').click();
  await dlg.locator('[data-op=viewPdf]').click();
  await expect(dlg).toContainText('Chi phí dự án');
});

test('role manager shares only the selected document',async({page})=>{
  await page.goto(url+'#roles');
  const dlg=page.getByRole('dialog');
  await page.locator('[data-op=chooseDoc]').click();
  await dlg.locator('[data-op="manageGrant:1"]').click();
  await expect(dlg).toContainText('HD-2026-0042');
  await dlg.locator('[type=submit]').click();
  await expect(dlg.getByRole('button',{name:'Thu hồi'})).toHaveCount(1);
  await dlg.locator('[data-op=chooseDoc]').click();
  await dlg.locator('[data-op="manageGrant:0"]').click();
  await expect(dlg).toContainText('PR-2026-001');
  await expect(dlg.getByRole('button',{name:'Thu hồi'})).toHaveCount(0);
});

test('only a failed final PDF can be retried',async({page})=>{
  await page.goto(url+'#signlist');
  const view=page.locator('#view');
  const retry=view.locator('[data-op=retry]');
  await expect(retry).toHaveCount(0);
  await view.locator('.x-row').filter({hasText:'PL-0091'}).click();
  await expect(view.locator('[data-op=cancelSignRequest]')).toHaveCount(0);
  await retry.click();
  await page.getByRole('dialog').locator('[type=submit]').click();
  await expect(retry).toHaveCount(0);
  await expect(view.locator('.x-row').filter({hasText:'PL-0091'})).toContainText('Hoàn tất');
});
