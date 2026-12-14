import { expect, test, type Page } from '@playwright/test';

const session = {
  tokens: { accessToken: 'workflow-parallel-blocks' },
  user: { id: 1, email: 'admin@example.test', full_name: 'Admin User', role: 'super_admin' },
  tenant: { id: 1, name: 'Workflow Studio', plan: 'test', status: 'active' },
  permissions: [],
};

const assignment = [{ assignment_type: 'USER', user_id: 1 }];
const step = (id: number, order: number, blockId: number, name: string) => ({
  id,
  step_order: order,
  order_in_block: blockId === 501 ? order : 1,
  workflow_block_id: blockId,
  step_name: name,
  step_type: 'APPROVAL',
  completion_mode: 'ALL',
  minimum_required: null,
  assignments: assignment,
  due_in_days: 2,
  is_required: true,
});

async function openStudio(page: Page, withBlocks = true, multiple = false) {
  await page.addInitScript((value) => localStorage.setItem('esign.auth', JSON.stringify(value)), session);
  const steps = [step(701, 1, 501, 'Pháp chế'), step(702, 2, 501, 'Tài chính'), step(703, 3, 502, 'Giám đốc')];
  if (multiple) steps[0].assignments = [
    { assignment_type: 'USER', user_id: 1 },
    { assignment_type: 'USER', user_id: 2 },
  ];
  const blocks = [
    { id: 501, block_order: 1, name: 'Thẩm định song song', completion_mode: 'ANY', minimum_required: null, steps: steps.slice(0, 2) },
    { id: 502, block_order: 2, name: 'Phê duyệt cuối', completion_mode: 'ALL', minimum_required: null, steps: steps.slice(2) },
  ];
  const writes: Array<{ path: string; body: unknown }> = [];
  let savedBlock: Record<string, unknown> | null = null;

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (method === 'PUT' && url.pathname.endsWith('/workflows/steps/701')) {
      writes.push({ path: url.pathname, body: route.request().postDataJSON() });
      return route.fulfill({ json: { step: { ...steps[0], ...route.request().postDataJSON() } } });
    }
    if (method === 'POST' && url.pathname.endsWith('/reorder')) {
      writes.push({ path: url.pathname, body: route.request().postDataJSON() });
      return route.fulfill({ json: {} });
    }
    if (url.pathname.endsWith('/roles/my-permissions')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    if (url.pathname.endsWith('/workflows/88') && method === 'GET') {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ workflow: { id: 88, name: 'Luồng hỗn hợp', description: '', is_active: false, steps, blocks: withBlocks ? blocks : [] } }) });
    }
    if (url.pathname.endsWith('/workflows/blocks/501') && method === 'PUT') {
      savedBlock = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ block: { ...blocks[0], ...savedBlock } }) });
    }
    if (url.pathname.endsWith('/users/active')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify([{ id: 1, full_name: 'Admin User', email: 'admin@example.test' }]) });
    if (url.pathname.endsWith('/departments') || url.pathname.endsWith('/document-types')) return route.fulfill({ contentType: 'application/json', body: '[]' });
    if (url.pathname.endsWith('/positions')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ positions: [] }) });
    return route.fulfill({ contentType: 'application/json', body: '{}' });
  });

  await page.goto('/workflows/88/configure');
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  if (!withBlocks) return { writes, savedBlock: () => savedBlock };
  await expect(page.getByText('Thẩm định song song', { exact: true })).toBeVisible();
  await expect(page.getByText('Một bất kỳ', { exact: true })).toBeVisible();
  await expect(page.getByText('Pháp chế', { exact: true })).toBeVisible();
  await expect(page.getByText('Tài chính', { exact: true })).toBeVisible();

  return { writes, savedBlock: () => savedBlock };
}

test('Workflow Studio hiển thị block song song và lưu MINIMUM_N', async ({ page }) => {
  const { savedBlock } = await openStudio(page);
  await page.getByRole('button', { name: 'Chọn khối Thẩm định song song' }).click();
  await page.getByRole('combobox', { name: 'Chính sách hoàn tất khối' }).click();
  await page.getByRole('option', { name: 'Tối thiểu N nhánh hoàn tất' }).click();
  await page.getByRole('spinbutton', { name: 'Số nhánh tối thiểu' }).fill('2');
  await page.getByRole('button', { name: 'Lưu chính sách khối' }).click();

  await expect.poll(savedBlock).toMatchObject({
    name: 'Thẩm định song song',
    completion_mode: 'MINIMUM_N',
    minimum_required: 2,
  });
});

test('canvas pans, clamps zoom and resets without persisting geometry', async ({ page }) => {
  const { writes } = await openStudio(page);
  const canvas = page.getByRole('main', { name: 'Canvas quy trình' });
  const surface = canvas.locator(':scope > div').first();
  await canvas.dispatchEvent('wheel', { deltaX: 24, deltaY: 52 });
  await expect(surface).toHaveCSS('transform', 'matrix(1, 0, 0, 1, -24, -52)');
  await canvas.dispatchEvent('wheel', { deltaY: -1200, ctrlKey: true });
  await expect(canvas.getByText('150%', { exact: true })).toBeVisible();
  await canvas.dispatchEvent('wheel', { deltaY: 1200, ctrlKey: true });
  await expect(canvas.getByText('50%', { exact: true })).toBeVisible();
  await canvas.getByRole('button', { name: 'Đưa canvas về trung tâm' }).click();
  await expect(surface).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y + 120);
  await page.mouse.up();
  await expect(surface).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 30, 20)');
  await canvas.getByRole('button', { name: 'Đặt lại khung nhìn' }).click();
  await expect(surface).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  for (const [width, height] of [[360,800],[390,844],[430,932],[768,1024],[1366,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await canvas.scrollIntoViewIfNeeded();
    const zoomIn = canvas.getByRole('button', { name: 'Phóng to' });
    await zoomIn.click();
    await expect(canvas.getByText('110%', { exact: true })).toBeVisible();
    await canvas.getByRole('button', { name: 'Thu nhỏ' }).click();
    await expect(canvas.getByText('100%', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: 'test-results/workflow-canvas-' + width + '.png', animations: 'disabled' });
  }
  expect(writes).toEqual([]);
});

test('canvas keyboard reorder uses the correct block and branch endpoints', async ({ page }) => {
  const { writes } = await openStudio(page);
  const block = page.getByRole('button', { name: 'Chọn khối Thẩm định song song' });
  const branch = page.locator('[data-block-id="501"][data-branch-index="0"]');
  await branch.dragTo(page.locator('[data-block-id="502"][data-branch-index="0"]'));
  await block.press('Alt+ArrowLeft');
  await branch.press('Alt+ArrowUp');
  await block.press('Alt+ArrowRight');
  await expect.poll(() => writes).toEqual([{
    path: '/api/v1/workflows/88/blocks/reorder',
    body: { blocks: [{ id: 502, block_order: 1 }, { id: 501, block_order: 2 }] },
  }]);
  await branch.press('Alt+ArrowDown');
  await expect.poll(() => writes[1]).toEqual({
    path: '/api/v1/workflows/88/blocks/501/steps/reorder',
    body: { steps: [{ id: 702, order_in_block: 1 }, { id: 701, order_in_block: 2 }] },
  });
  await expect(branch).toBeFocused();
  expect(writes).toHaveLength(2);
});

test('a workflow without persisted blocks only reorders real step IDs', async ({ page }) => {
  const { writes } = await openStudio(page, false);
  await page.getByRole('button', { name: 'Chọn khối Pháp chế' }).press('Alt+ArrowRight');
  await expect.poll(() => writes).toEqual([{
    path: '/api/v1/workflows/88/steps/reorder',
    body: { steps: [{ id: 702, step_order: 1 }, { id: 701, step_order: 2 }, { id: 703, step_order: 3 }] },
  }]);
});


test('step properties retain other assignments and enforce the minimum before saving', async ({ page }) => {
  const { writes } = await openStudio(page, true, true);
  await page.locator('[data-block-id="501"][data-branch-index="0"]').click();
  const save = page.getByRole('button', { name: 'Lưu bước', exact: true });
  const kind = page.getByRole('combobox', { name: 'Loại người xử lý 2' });
  await kind.click();
  await expect(page.getByRole('option', { name: 'Người ký bên ngoài' })).toHaveCount(0);
  await page.getByRole('option', { name: 'Trưởng phòng ban' }).click();
  await expect(save).toBeDisabled();
  await kind.click();
  await page.getByRole('option', { name: 'Quản lý trực tiếp' }).click();
  await page.getByRole('combobox', { name: 'Hoàn tất bước khi' }).click();
  await page.getByRole('option', { name: 'Tối thiểu N người' }).click();
  const minimum = page.getByLabel('Số người tối thiểu');
  await minimum.fill('3');
  await expect(save).toBeDisabled();
  await minimum.fill('0');
  await expect(minimum).toHaveValue('0');
  await expect(save).toBeDisabled();
  expect(writes).toEqual([]);
  await minimum.fill('2');
  await save.click();
  await expect.poll(() => writes).toEqual([{
    path: '/api/v1/workflows/steps/701',
    body: expect.objectContaining({
      step_type: 'APPROVAL', completion_mode: 'MINIMUM_N', minimum_required: 2,
      assignments: [{ assignment_type: 'USER', user_id: 1 }, { assignment_type: 'MANAGER' }],
    }),
  }]);
});

test('step type dropdown fits seven viewports and external signing saves only the placeholder', async ({ page }) => {
  const { writes } = await openStudio(page);
  await page.locator('[data-block-id="501"][data-branch-index="0"]').click();
  const type = page.getByRole('combobox', { name: 'Loại bước', exact: true });
  for (const [width, height] of [[360,800],[390,844],[430,932],[768,1024],[1366,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await type.evaluate(node => node.scrollIntoView({ block: 'center' }));
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await type.press('Enter');
    const menu = page.getByRole('listbox');
    await expect(menu.getByRole('option')).toHaveCount(4);
    await expect(menu).toBeInViewport({ ratio: 0.99 });
    await page.screenshot({ path: 'test-results/step-properties-' + width + '.png', animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(type).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await type.click();
  await page.getByRole('option', { name: 'Ký ngoài hệ thống' }).click();
  const kind = page.getByRole('combobox', { name: 'Loại người xử lý' });
  await expect(kind).toBeDisabled();
  await expect(kind).toContainText('Người ký bên ngoài');
  await expect(page.getByRole('combobox', { name: 'Chọn người dùng' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Lưu bước', exact: true }).click();
  await expect.poll(() => writes).toEqual([{
    path: '/api/v1/workflows/steps/701',
    body: expect.objectContaining({
      step_type: 'EXTERNAL_SIGN',
      assignments: [{ assignment_type: 'EXTERNAL_PLACEHOLDER', quantity: 1 }],
    }),
  }]);
});


test('header save persists a block draft and a rejected preview keeps the draft editable', async ({ page }) => {
  const { savedBlock } = await openStudio(page);
  await page.getByRole('button', { name: 'Chọn khối Thẩm định song song' }).click();
  const name = page.getByLabel('Tên khối');
  await name.fill('Khối đã chỉnh');
  await page.route('**/workflows/blocks/501', route => route.fulfill({
    status: 422, json: { success: false, error: { message: 'Chưa thể lưu chính sách' } },
  }), { times: 1 });
  await page.locator('header').getByRole('button', { name: 'Xem trước' }).click();
  await expect(page.getByText('Chưa thể lưu chính sách')).toBeVisible();
  await expect(name).toHaveValue('Khối đã chỉnh');
  await expect(page.getByRole('heading', { name: 'Xác nhận kích hoạt workflow' })).toHaveCount(0);
  await page.locator('header').getByRole('button', { name: 'Lưu nháp' }).click();
  await expect.poll(savedBlock).toMatchObject({ name: 'Khối đã chỉnh', completion_mode: 'ANY', minimum_required: null });
});

test('activation requires review and cancelling the dialog sends no activation', async ({ page }) => {
  await openStudio(page);
  const activations: unknown[] = [];
  await page.route('**/workflows/88', async route => {
    if (route.request().method() === 'PUT') activations.push(route.request().postDataJSON());
    await route.fallback();
  });
  const header = page.locator('header');
  await header.getByRole('button', { name: 'Xem trước' }).click();
  const activate = header.getByRole('button', { name: 'Kích hoạt' });
  await expect(activate).toBeDisabled();
  await page.getByRole('checkbox', { name: /Tôi đã kiểm tra/ }).check();
  await activate.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(activations).toEqual([]);
});
