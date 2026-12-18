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

async function openStudio(page: Page, withBlocks = true, multiple = false, conditions = false, withRule = false) {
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
    if (conditions) {
      if (withRule && url.pathname.endsWith('/form-definition-versions/66')) return route.fulfill({ json: {
        id: 66, compiled_schema_json: {
          field_catalog: [{ key: 'payment.amount', type: 'MONEY' }, { key: 'payment.limit', type: 'MONEY' }],
          definition: { sections: [{ fields: [{ key: 'payment.amount', label: 'Số tiền' }, { key: 'payment.limit', label: 'Hạn mức' }] }] },
        },
      } });
      if (withRule && url.pathname.endsWith('/form-workflow-plan-versions/77')) {
        if (method === 'PUT') writes.push({ path: url.pathname, body: route.request().postDataJSON() });
        const rule = { kind: 'CONDITION', id: 'budget',
          condition: { kind: 'GROUP', connector: 'AND', items: [
            { kind: 'ROW', left: { field: 'payment.amount' }, operator: 'GT', right: { kind: 'FIELD', field: 'payment.limit' } },
          ] },
          if_yes: [{ kind: 'BLOCK', source_block_id: 502 }], if_no: [{ kind: 'BLOCK', source_block_id: 501 }],
        };
        return route.fulfill({ json: { id: 77, version_no: 1, lock_version: 1,
          definition_json: (writes.at(-1)?.body as {definition_json?: unknown})?.definition_json ?? { version: 1, actions: [rule] } } });
      }
      if (withRule && url.pathname.endsWith('/77/test')) {
        const payment = route.request().postDataJSON().sample_data.user_input.payment;
        const result = payment.amount > payment.limit;
        return route.fulfill({ json: { result_summary: [{ condition_id: 'budget', result }], resolved_block_ids: [result ? 502 : 501] } });
      }
      const draft = { id: 99, status: 'DRAFT', version_no: 3, base_workflow_id: 88, form_schema_version_id: 66, form_workflow_plan_version_id: 77 };
      if (url.pathname.endsWith('/dynamic-form-capabilities')) return route.fulfill({ json: { dynamic_forms: true, form_workflow_conditions: true } });
      if (url.pathname.endsWith('/55/releases')) return route.fulfill({ json: [draft, { ...draft, id: 100, base_workflow_id: 89 }, { ...draft, id: 101, status: 'PUBLISHED' }] });
      if (url.pathname.endsWith('/55/releases/99')) return route.fulfill({ json: draft });
      if (url.pathname.endsWith('/form-workflow-plan-versions/77')) return route.fulfill({ json: { id: 77, version_no: 1, lock_version: 1, definition_json: { version: 1, actions: [] } } });
      if (url.pathname.endsWith('/77/test')) {
        const result = route.request().postDataJSON().sample_data.user_input.amount > 100;
        return route.fulfill({ json: { result_summary: [{ condition_id: 'budget', result }], resolved_block_ids: [result ? 501 : 502] } });
      }
    }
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
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ workflow: { id: 88, document_type_id: conditions ? 55 : null, name: 'Luồng hỗn hợp', description: '', is_active: false, steps, review: { steps: steps.map(step => ({
        id: step.id, eligible: step.assignments.length, required: step.assignments.length, manager: false, external: false, error: null,
      })) }, blocks: withBlocks ? blocks : [] } }) });
    }
    if (url.pathname.endsWith('/workflows/blocks/501') && method === 'PUT') {
      savedBlock = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ block: { ...blocks[0], ...savedBlock } }) });
    }
    if (url.pathname.endsWith('/users/active')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify([{ id: 1, full_name: 'Admin User', email: 'admin@example.test' }, { id: 2, full_name: 'Lê Anh', email: 'anh@example.test' }]) });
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
    await page.screenshot({ path: 'test-results/workflow-canvas-' + width + '.png', animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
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
    await page.screenshot({ path: 'test-results/step-properties-' + width + '.png', animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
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

test('rehearsal skips the losing branch, advances and resets without creating tasks', async ({ page }) => {
  await openStudio(page, true, true);
  const writes: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/api/v1/') && request.method() !== 'GET') writes.push(request.url());
  });
  await page.getByRole('button', { name: 'Xem trước' }).click();
  const vote = (name: string) => page.getByRole('button', { name: 'Mô phỏng một lượt tại ' + name });
  await expect(vote('Giám đốc')).toHaveCount(0);
  await vote('Pháp chế').click();
  await expect(page.getByText(/1\/2 lượt cần thiết/)).toBeVisible();
  await vote('Tài chính').click();
  await expect(page.getByText('Bỏ qua', { exact: true })).toBeVisible();
  await vote('Giám đốc').click();
  await expect(page.getByText('Đã hoàn thành lần chạy thử')).toBeVisible();
  await page.getByRole('button', { name: 'Chạy lại' }).click();
  await expect(vote('Pháp chế')).toBeEnabled();
  await expect(vote('Giám đốc')).toHaveCount(0);
  for (const [width, height] of [[1366,768],[390,844],[360,800],[768,1024]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    if (width === 1366 || width === 390) await page.screenshot({ path: 'test-results/studio-review-' + width + '.png', animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
  }
  await page.getByRole('button', { name: 'Sửa bước Pháp chế' }).click();
  await expect(page.getByLabel('Tên bước *')).toHaveValue('Pháp chế');
  expect(writes).toEqual([]);
});

test('review blocks activation if an assignee became inactive', async ({ page }) => {
  await openStudio(page);
  await page.route('**/workflows/88?review=1', async route => {
    const steps = [step(701, 1, 501, 'Pháp chế')];
    const blocks = [{ id: 501, block_order: 1, name: 'Kiểm tra', completion_mode: 'ALL', steps }];
    await route.fulfill({ json: { workflow: { id: 88, name: 'Thẩm định', is_active: false, steps, blocks,
      review: { steps: [{ id: 701, eligible: 0, required: 0, error: 'Người xử lý đã ngừng hoạt động.' }] } } } });
  });
  await page.getByRole('button', { name: 'Xem trước' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Pháp chế' })).toContainText('ngừng hoạt động');
  await expect(page.getByRole('checkbox', { name: /Tôi đã kiểm tra/ })).toBeDisabled();
  await expect(page.locator('header').getByRole('button', { name: 'Kích hoạt' })).toBeDisabled();
});

test('switching branches keeps an unsaved edit until explicitly discarded', async ({ page }) => {
  const { writes } = await openStudio(page);
  await page.getByText('Pháp chế', { exact: true }).click();
  const input = page.getByLabel('Tên bước *');
  await input.fill('Đang sửa');
  await page.getByText('Tài chính', { exact: true }).click();
  await page.getByRole('button', { name: 'Ở lại' }).click();
  await expect(input).toHaveValue('Đang sửa');
  await page.getByText('Tài chính', { exact: true }).click();
  await page.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
  await expect(input).toHaveValue('Tài chính');
  expect(writes).toEqual([]);
});

test('only pinned drafts allow condition tests and edits clear stale results', async ({ page }) => {
  await openStudio(page, true, false, true);
  await page.locator('#workflow-release').click();
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.getByRole('option', { name: /#99/ }).click();
  const run = page.getByRole('button', { name: 'Thử điều kiện', exact: true });
  for (const amount of [200, 50]) {
    await page.getByLabel('Dữ liệu mẫu', { exact: true }).fill(JSON.stringify({ user_input: { amount } }));
    await run.click();
    await expect(page.getByText(amount > 100 ? 'budget: Đúng' : 'budget: Sai')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Khối xử lý', exact: true }).click();
  await expect(run).toBeDisabled();
  await expect(page.getByText('Kết quả điều kiện')).toHaveCount(0);
});

test('Studio edits the pinned condition, follows the tested branch and saves source block IDs', async ({ page }) => {
  const { writes } = await openStudio(page, true, false, true, true);
  await page.locator('#workflow-release').click();
  await page.getByRole('option', { name: /#99/ }).click();
  const panel = page.locator('#workflow-conditions');
  await panel.locator('summary').first().click();
  await page.getByRole('button', { name: 'Điều kiện biểu mẫu' }).click();
  const diagram = panel.getByLabel('Sơ đồ điều kiện');
  await expect(diagram.getByText('Số tiền lớn hơn Hạn mức')).toBeVisible();
  await panel.getByLabel('Hạn mức', { exact: true }).fill('500000000');
  for (const amount of [500000000, 500000001]) {
    await panel.getByLabel('Số tiền', { exact: true }).fill(String(amount));
    await panel.getByRole('button', { name: 'Thử điều kiện' }).click();
    await expect(diagram.getByText(amount > 500000000 ? 'Nếu đúng · Đã chọn khi thử' : 'Nếu sai · Đã chọn khi thử')).toBeVisible();
  }
  await panel.getByLabel('Cách so sánh').click();
  await page.getByRole('option', { name: 'Lớn hơn hoặc bằng' }).click();
  await expect(diagram.getByText(/Đã chọn khi thử/)).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Thử điều kiện' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Lưu nháp điều kiện' }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].body).toMatchObject({ expected_lock_version: 1, definition_json: { actions: [{
    condition: { items: [{ operator: 'GTE', right: { kind: 'FIELD', field: 'payment.limit' } }] },
    if_yes: [{ source_block_id: 502 }], if_no: [{ source_block_id: 501 }],
  }] } });
  await expect(panel.getByRole('button', { name: 'Thử điều kiện' })).toBeEnabled();
  await diagram.getByRole('button', { name: /Phê duyệt cuối/ }).click();
  await expect(panel.getByLabel('Khối nguồn')).toContainText('Phê duyệt cuối');
  await diagram.getByRole('button', { name: /Số tiền lớn hơn/ }).click();
  await panel.getByRole('button', { name: 'Thử điều kiện' }).click();
  await expect(diagram.getByText('Nếu đúng · Đã chọn khi thử')).toBeVisible();
  await expect(page.getByText('Đã lưu bản nháp', { exact: true })).toHaveCount(0);
  for (const [width, height] of [[360,800],[390,844],[430,932],[768,1024],[1366,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (process.env.STUDIO_EVIDENCE && [390,1366].includes(width)) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await panel.screenshot({ path: process.env.STUDIO_EVIDENCE + '/studio-' + width + '.png' });
    }
  }
});

test('HTTPS and email previews wait for the selected block and never send', async ({ page }) => {
  await openStudio(page);
  const unexpected: string[] = [];
  page.on('request', request => {
    if (request.url().includes('example.com') || (request.url().includes('/api/v1/') && request.method() !== 'GET')) unexpected.push(request.url());
  });
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Gọi API (HTTPS)', exact: true }).click();
  for (const [width, height] of [[360,800],[390,844],[430,932],[768,1024],[1366,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    if (process.env.STUDIO_EVIDENCE && [390,1366].includes(width)) {
      await page.screenshot({ path: process.env.STUDIO_EVIDENCE + '/https-' + width + '.png', style: 'nextjs-portal {visibility:hidden}' });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await dialog.getByLabel('URL HTTPS').fill('http://example.com/test');
  await expect(dialog.getByText('Thêm vào bản thử')).toBeDisabled();
  await dialog.getByLabel('URL HTTPS').fill('https://example.com/test');
  await dialog.getByLabel('Phương thức HTTP').click();
  await page.getByRole('option', { name: 'POST' }).click();
  await dialog.getByRole('textbox', { name: /Nội dung yêu cầu/ }).fill('{');
  await expect(dialog.getByText('Thêm vào bản thử')).toBeDisabled();
  await dialog.getByRole('textbox', { name: /Nội dung yêu cầu/ }).fill('{"amount":500000001}');
  await dialog.getByLabel('Đặt sau khối').click();
  await page.getByRole('option', { name: 'Thẩm định song song' }).click();
  await dialog.getByText('Thêm vào bản thử').click();
  await page.setViewportSize({ width: 1648, height: 928 });
  const apiNode = page.getByRole('button', { name: /POST https:/ });
  await apiNode.click();
  await dialog.getByLabel('URL HTTPS').fill('https://example.com/updated');
  await dialog.getByText('Cập nhật').click();
  await expect(apiNode).toContainText('example.com/updated');
  await page.getByRole('button', { name: 'Gửi email', exact: true }).click();
  await dialog.getByLabel('Email người nhận').fill('test@example.com');
  await dialog.getByLabel('Tiêu đề thư', { exact: true }).fill('Thử xóa');
  await dialog.getByLabel('Nội dung thư', { exact: true }).fill('Bản nháp');
  await dialog.getByText('Thêm vào bản thử').click();
  await page.getByRole('button', { name: /test@example.com/ }).click();
  await dialog.getByText('Xóa bước thử').click();
  await expect(page.getByText('Chỉ mô phỏng · Sửa')).toHaveCount(1);
  await page.getByRole('button', { name: 'Gửi email', exact: true }).click();
  await dialog.getByLabel('Đặt sau khối').click();
  await page.getByRole('option', { name: 'Phê duyệt cuối' }).click();
  await dialog.getByLabel('Email người nhận').fill('travel@example.com');
  await dialog.getByLabel('Tiêu đề thư', { exact: true }).fill('Chuyến công tác');
  await dialog.getByLabel('Nội dung thư', { exact: true }).fill('Yêu cầu đặt vé máy bay');
  await dialog.getByText('Thêm vào bản thử').click();
  await expect(page.getByText('Chỉ mô phỏng · Sửa')).toHaveCount(2);
  await page.getByRole('button', { name: 'Xem trước' }).click();
  await expect(page.getByText('Chờ khối hoàn tất')).toHaveCount(2);
  await page.getByRole('button', { name: 'Mô phỏng một lượt tại Tài chính' }).click();
  await expect(page.getByText('Đã mô phỏng · Không gửi thật')).toHaveCount(1);
  await expect(page.getByText('{"amount":500000001}', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mô phỏng một lượt tại Giám đốc' }).click();
  await expect(page.getByText('Yêu cầu đặt vé máy bay')).toBeVisible();
  await page.getByRole('button', { name: 'Chạy lại' }).click();
  await expect(page.getByText('Chờ khối hoàn tất')).toHaveCount(2);
  expect(unexpected).toEqual([]);
});

test('dynamic data picker resolves typed HTTPS fields and inserts into email at the cursor', async ({ page }) => {
  await openStudio(page, true, false, true, true);
  await page.locator('#workflow-release').click();
  await page.getByRole('option', { name: /#99/ }).click();
  await page.locator('#workflow-conditions').getByLabel('Số tiền', { exact: true }).fill('600000000');
  await page.locator('#workflow-conditions > summary').click();
  const dialog = page.getByRole('dialog').first();
  const api = page.getByRole('button', { name: 'Gọi API (HTTPS)', exact: true });
  const add = page.getByRole('button', { name: 'Thêm vào bản thử' });
  const chooseBlock = async (name: string) => {
    await dialog.getByLabel('Đặt sau khối').click();
    await page.getByRole('option', { name }).click();
  };
  await api.click();
  await chooseBlock('Thẩm định song song');
  await dialog.getByLabel('Tên bước API').fill('Lấy ngân sách');
  await dialog.getByLabel('URL HTTPS').fill('https://example.com/budget');
  await dialog.getByText('Phản hồi mẫu cho bước sau').click();
  await dialog.getByLabel('Phản hồi mẫu', { exact: true }).fill('{"data":{"remaining":750000000,"allowed":true,"items":[1,2]}}');
  await add.click();
  await api.click();
  await chooseBlock('Phê duyệt cuối');
  await dialog.getByLabel('URL HTTPS').fill('https://example.com/payment');
  await dialog.getByLabel('Phương thức HTTP').click();
  await page.getByRole('option', { name: 'POST' }).click();
  const insert = page.getByRole('combobox', { name: /Chèn dữ liệu vào Nội dung yêu cầu/ });
  await insert.click();
  const picker = page.locator('[cmdk-root]');
  for (const [width, height] of [[360,800],[390,844],[430,932],[768,1024],[1366,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => picker.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    if (process.env.STUDIO_EVIDENCE && [390,1366].includes(width)) {
      await page.screenshot({ path: process.env.STUDIO_EVIDENCE + '/variables-' + width + '.png', style: 'nextjs-portal {visibility:hidden}' });
    }
  }
  await picker.getByPlaceholder('Tìm theo bước hoặc tên trường…').fill('so tien');
  await expect(picker.getByRole('option', { name: /Số tiền/ })).toBeVisible();
  await picker.getByPlaceholder('Tìm theo bước hoặc tên trường…').press('Enter');
  await expect(dialog.getByRole('textbox', { name: /Nội dung yêu cầu/ })).toBeFocused();
  await expect(dialog.getByLabel('URL HTTPS')).toHaveValue('https://example.com/payment');
  for (const key of ['remaining', 'allowed', 'items']) {
    await insert.click();
    await picker.getByPlaceholder('Tìm theo bước hoặc tên trường…').fill(key);
    await picker.getByRole('option', { name: new RegExp(key + ' ') }).first().click();
  }
  expect(JSON.parse(await page.getByTestId('resolved-body').innerText())).toEqual({
    amount: 600000000, remaining: 750000000, allowed: true, items: [1, 2],
  });
  await add.click();
  await page.getByRole('button', { name: /Lấy ngân sách.*GET/ }).click();
  await expect(dialog.getByText('Xóa bước thử')).toBeDisabled();
  await dialog.getByText('Hủy').click();
  await page.getByRole('button', { name: 'Gửi email', exact: true }).click();
  await chooseBlock('Thẩm định song song');
  await dialog.getByLabel('Email người nhận').fill('demo@example.com');
  await dialog.getByLabel('Tiêu đề thư', { exact: true }).fill('Kết quả');
  await dialog.getByRole('combobox', { name: 'Chèn dữ liệu vào Tiêu đề thư' }).click();
  await picker.getByPlaceholder('Tìm theo bước hoặc tên trường…').fill('nguoi gui');
  await picker.getByRole('option', { name: /Họ tên/ }).click();
  await expect(dialog.getByLabel('Tiêu đề thư', { exact: true })).toHaveValue('Kết quả{{creator.name}}');
  const mail = dialog.getByLabel('Nội dung thư', { exact: true });
  await mail.fill('Còn  đồng');
  await mail.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(4,4));
  await dialog.getByRole('combobox', { name: 'Chèn dữ liệu vào Nội dung thư' }).click();
  await expect(picker.getByText(/Phê duyệt cuối/)).toHaveCount(0);
  await picker.getByRole('option', { name: /remaining/ }).click();
  await expect(page.getByTestId('resolved-body')).toHaveText('Còn 750000000 đồng');
  await add.click();
  await page.getByRole('button', { name: 'Xem trước' }).click();
  await page.getByRole('button', { name: 'Mô phỏng một lượt tại Tài chính' }).click();
  await expect(page.getByText('Còn 750000000 đồng')).toBeVisible();
});
