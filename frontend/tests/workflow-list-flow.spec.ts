import { expect, test, type Page } from "@playwright/test";

type WorkflowFixture = {
  id: number;
  name: string;
  description: string;
  is_active: boolean;
  approval_mode?: "sequential" | "parallel";
  steps: Array<{
    id: number;
    step_order: number;
    step_name: string;
    step_type: "APPROVAL" | "INTERNAL_ELECTRONIC_SIGN" | "USB_TOKEN_SIGN" | "EXTERNAL_SIGN";
    assignments: Array<{ assignment_type: "USER" | "EXTERNAL_PLACEHOLDER"; user_id?: number }>;
    due_in_days: number;
    is_required: boolean;
  }>;
};

type DocumentTypeFixture = {
  id: number;
  code: string;
  name: string;
  default_workflow_id: number | null;
  is_active: boolean;
};

const session = {
  tokens: { accessToken: "workflow-list-flow" },
  user: { id: 1, email: "admin@example.test", full_name: "Admin", role: "super_admin" },
  tenant: { id: 1, name: "Workflow UX", plan: "test", status: "active" },
  permissions: [],
};

const steps = (names: string[], idOffset = 0) => names.map((stepName, index) => ({
  id: idOffset + index + 1,
  step_order: index + 1,
  step_name: stepName,
  step_type: "APPROVAL" as const,
  assignments: [{ assignment_type: "USER" as const, user_id: 1 }],
  due_in_days: 2,
  is_required: true,
}));

function workflow(
  id: number,
  name: string,
  approvalMode: "sequential" | "parallel" | undefined,
  approvalSteps: WorkflowFixture["steps"],
): WorkflowFixture {
  return {
    id,
    name,
    description: `Mô tả ${name}`,
    is_active: true,
    approval_mode: approvalMode,
    steps: approvalSteps,
  };
}

async function prepare(
  page: Page,
  initialWorkflows: WorkflowFixture[],
  documentTypes: DocumentTypeFixture[] = [],
) {
  const workflows = structuredClone(initialWorkflows);
  await page.addInitScript((auth) => window.localStorage.setItem("esign.auth", JSON.stringify(auth)), session);
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    const detailMatch = url.pathname.match(/\/workflows\/(\d+)$/);

    if (url.pathname.endsWith("/roles/my-permissions")) {
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ data: [] }) });
    }
    if (detailMatch && method === "GET") {
      const selected = workflows.find((item) => item.id === Number(detailMatch[1]));
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ workflow: selected }) });
    }
    if (detailMatch && method === "PUT") {
      const selected = workflows.find((item) => item.id === Number(detailMatch[1]));
      Object.assign(selected || {}, route.request().postDataJSON());
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(selected) });
    }
    if (url.pathname.endsWith("/workflows") && method === "GET") {
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ workflows }) });
    }
    if (url.pathname.endsWith("/document-types") && method === "GET") {
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(documentTypes) });
    }
    if (url.pathname.endsWith("/users") || url.pathname.endsWith("/departments")) {
      return route.fulfill({ contentType: "application/json", body: "[]" });
    }
    if (url.pathname.endsWith("/positions")) {
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ positions: [] }) });
    }
    return route.fulfill({ contentType: "application/json", body: "{}" });
  });
}

test("workflow list shows document types assigned as the default workflow", async ({ page }) => {
  await prepare(
    page,
    [
      workflow(8, "Luồng hợp đồng", "sequential", steps(["Phê duyệt", "Ký"], 60)),
      workflow(9, "Luồng chưa gán", "sequential", steps(["Phê duyệt"], 70)),
    ],
    [
      { id: 3, code: "HOP_DONG", name: "Hợp đồng", default_workflow_id: 8, is_active: true },
      { id: 4, code: "PHU_LUC", name: "Phụ lục", default_workflow_id: 8, is_active: true },
    ],
  );

  await page.goto("/workflows");

  const assignedRow = page.locator("tr").filter({ hasText: "Luồng hợp đồng" });
  await expect(assignedRow).toContainText("HOP_DONG", { timeout: 20000 });
  await expect(assignedRow).toContainText("PHU_LUC");
  await expect(assignedRow.getByRole("link", { name: "Chỉnh gán" })).toHaveAttribute("href", "/document-types");

  await expect(page.locator("tr").filter({ hasText: "Luồng chưa gán" })).toContainText("Chưa gán loại văn bản");
  await page.getByLabel("Tìm quy trình").fill("PHU_LUC");
  await expect(assignedRow).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "Xóa lọc" }).click();
  await page.getByRole("combobox", { name: "Loại văn bản" }).click();
  await page.getByRole("option", { name: "Phụ lục" }).click();
  await expect(assignedRow).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(1);
});

const visibleFlow = (page: Page, workflowId: number) =>
  page.locator(`[data-testid="workflow-flow-${workflowId}"]:visible`);

test("workflow list renders every supported flow sequentially and flags empty flows", async ({ page }) => {
  await prepare(page, [
    workflow(1, "Tuần tự", "sequential", steps(["Trưởng phòng", "Giám đốc", "CEO"])),
    workflow(2, "Song song", "parallel", steps(["Pháp chế", "Tài chính", "Vận hành"], 10)),
    workflow(3, "Legacy", undefined, steps(["Bước cũ"], 20)),
    workflow(4, "Chưa cấu hình", "parallel", []),
  ]);

  await page.goto("/workflows");

  const sequential = visibleFlow(page, 1);
  await expect(sequential).toContainText("Tuần tự");
  await expect(sequential).toContainText("3 bước xử lý");
  await expect(sequential).toContainText("Phê duyệt");
  await expect(sequential.getByTestId("sequential-connector")).toHaveCount(2);

  const legacyParallel = visibleFlow(page, 2);
  await expect(legacyParallel).toContainText("Tuần tự");
  await expect(legacyParallel.getByText("Đồng thời")).toHaveCount(0);
  await expect(legacyParallel.getByTestId("sequential-connector")).toHaveCount(2);

  await expect(visibleFlow(page, 3)).toContainText("Tuần tự");
  await expect(visibleFlow(page, 4)).toContainText("Chưa có bước xử lý");
  await expect(page.locator("tr").filter({ hasText: "Chưa cấu hình" })).toContainText("Cần cấu hình");
});

test("runtime v2 list distinguishes every processing step type and external placeholder", async ({ page }) => {
  const mixedSteps: WorkflowFixture["steps"] = [
    { ...steps(["Trưởng phòng phê duyệt"])[0], step_type: "APPROVAL" },
    { ...steps(["Lãnh đạo ký điện tử"], 10)[0], step_type: "INTERNAL_ELECTRONIC_SIGN" },
    { ...steps(["Giám đốc ký số"], 20)[0], step_type: "USB_TOKEN_SIGN" },
    { ...steps(["Đối tác ký"], 30)[0], step_type: "EXTERNAL_SIGN", assignments: [{ assignment_type: "EXTERNAL_PLACEHOLDER" }] },
  ].map((step, index) => ({ ...step, step_order: index + 1 })) as WorkflowFixture["steps"];

  await prepare(page, [workflow(10, "Runtime V2 đầy đủ", "sequential", mixedSteps)]);
  await page.goto("/workflows");

  const flow = visibleFlow(page, 10);
  await expect(flow).toContainText("4 bước xử lý");
  await expect(flow).toContainText("Phê duyệt");
  await expect(flow).toContainText("Ký điện tử");
  await expect(flow).toContainText("Ký số USB Token");
  await expect(flow).toContainText("Ký ngoài");

  await page.getByRole("button", { name: "Thêm thao tác cho Runtime V2 đầy đủ" }).click();
  await page.getByRole("menuitem", { name: "Xem chi tiết" }).click();
  await expect(page.getByRole("dialog").getByText("Người ký bên ngoài · nhập khi tạo trình ký")).toBeVisible();
});

test("quick preview reuses the detailed workflow preview", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await prepare(page, [workflow(5, "Preview nhanh", "parallel", steps(["A", "B", "C"], 30))]);
  await page.goto("/workflows");

  await page.getByRole("button", { name: "Xem luồng của Preview nhanh" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Luồng xử lý: Preview nhanh" })).toBeVisible();
  await expect(dialog.getByText("Tuần tự", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Các bước được kích hoạt lần lượt theo thứ tự.")).toBeVisible();
  await expect.poll(async () => (await dialog.boundingBox())?.width || 0).toBeGreaterThan(1200);
  await expect.poll(() => dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
});

test("closing workflow detail opened from action menu does not block the page", async ({ page }) => {
  await prepare(page, [workflow(11, "Không khóa màn hình", "sequential", steps(["Phê duyệt"], 80))]);
  await page.goto("/workflows");

  const actionButton = page.getByRole("button", { name: "Thêm thao tác cho Không khóa màn hình" });
  await actionButton.click();
  await page.getByRole("menuitem", { name: "Xem chi tiết" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Đóng hộp thoại" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await actionButton.click();
  await expect(page.getByRole("menuitem", { name: "Cấu hình bước xử lý" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).pointerEvents)).not.toBe("none");
});

test("editing a workflow opens the block-aware Workflow Studio", async ({ page }) => {
  await prepare(page, [workflow(6, "Đổi chế độ", "sequential", steps(["A", "B"], 40))]);
  await page.goto("/workflows");

  await page.getByRole("button", { name: "Sửa Đổi chế độ" }).click();
  await expect(page).toHaveURL(/\/workflows\/6\/configure$/);
  await expect(page.getByLabel("Chế độ duyệt")).toHaveCount(0);
});

test("language switch updates flow labels and mobile layout does not overflow", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await prepare(page, [workflow(7, "Mobile", "parallel", steps(["A", "B", "C", "D", "E", "F"], 50))]);
  await page.goto("/workflows");

  const flow = visibleFlow(page, 7);
  await expect(flow).toContainText("Tuần tự");
  await expect(flow).toContainText("+1");
  await page.locator("header").getByRole("button").filter({ hasText: "Admin" }).click();
  await page.getByRole("menuitemradio", { name: "English" }).click();
  await expect(flow).toContainText("Tuần tự");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("mobile creation dialog scrolls and restores keyboard focus after both exit paths", async ({ page }) => {
  await prepare(page, []);
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto("/workflows");
  const add = page.getByRole("button", { name: "Tạo quy trình mới" });
  await add.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveCSS("overflow-y", "auto");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).scrollIntoViewIfNeeded();
  await expect(dialog.getByRole("button", { name: "Đóng", exact: true })).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
  await page.keyboard.press("Enter");
  await dialog.getByRole("button", { name: /Dùng mẫu có sẵn/ }).click();
  const search = page.getByLabel("Tìm quy trình nguồn");
  await expect(search).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
});

test('compact workflow directory groups parallel branches and filters incomplete entries', async ({ page }) => {
  const mixed = steps(['Kiểm tra', 'Pháp chế', 'Kế toán', 'Giám đốc']);
  const first = { ...workflow(1, 'Phê duyệt hợp đồng dịch vụ', 'sequential', mixed),
    blocks: [{ id: 1, steps: mixed.slice(0, 1) }, { id: 2, steps: mixed.slice(1, 3) }, { id: 3, steps: mixed.slice(3) }] };
  const signing = steps(['Xác nhận', 'Ký nội bộ', 'Ký số'], 10);
  const second = workflow(2, 'Trình ký đề nghị thanh toán', 'sequential', [
    signing[0], { ...signing[1], step_type: 'INTERNAL_ELECTRONIC_SIGN' }, { ...signing[2], step_type: 'USB_TOKEN_SIGN' },
  ]);
  await prepare(page, [first, second, { ...workflow(3, 'Duyệt đơn nghỉ phép', 'sequential', steps(['Quản lý', 'Nhân sự'], 20)), is_active: false },
    workflow(4, 'Tiếp nhận công văn đến', 'sequential', [])],
    ['Hợp đồng dịch vụ', 'Đề nghị thanh toán', 'Đơn nghỉ phép'].map((name, index) =>
      ({ name, id: index + 1, code: 'VB' + index, default_workflow_id: index + 1, is_active: true })));
  await page.goto('/workflows');
  await expect(visibleFlow(page, 1)).toContainText('Kết hợp');
  await expect(visibleFlow(page, 1).getByTestId('sequential-connector')).toHaveCount(2);
  for (const [width, height] of [[1366,768], [390,844], [360,800]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.locator('main table').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: 'test-results/compact-workflows-' + width + '.png', animations: 'disabled', style: 'nextjs-portal {visibility:hidden}' });
  }
  await page.getByRole('combobox', { name: 'Trạng thái' }).click();
  await page.getByRole('option', { name: 'Cần cấu hình' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody tr')).toContainText('Tiếp nhận công văn đến');
});
