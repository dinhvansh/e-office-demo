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
    approver_type: "user";
    participant_role: "approver";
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
  approver_type: "user" as const,
  participant_role: "approver" as const,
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
  await page.route(/^http:\/\/127\.0\.0\.1:(4000|4010)\//, async (route) => {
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
  await expect(assignedRow).toContainText("HOP_DONG");
  await expect(assignedRow).toContainText("PHU_LUC");
  await expect(assignedRow.getByRole("link", { name: "Chỉnh gán" })).toHaveAttribute("href", "/document-types");

  await expect(page.locator("tr").filter({ hasText: "Luồng chưa gán" })).toContainText("Chưa gán mặc định");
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
  await expect(sequential).toContainText("Trưởng phòng");
  await expect(sequential).toContainText("Giám đốc");
  await expect(sequential.getByTestId("sequential-connector")).toHaveCount(2);

  const legacyParallel = visibleFlow(page, 2);
  await expect(legacyParallel).toContainText("Tuần tự");
  await expect(legacyParallel.getByText("Đồng thời")).toHaveCount(0);
  await expect(legacyParallel.getByTestId("sequential-connector")).toHaveCount(2);

  await expect(visibleFlow(page, 3)).toContainText("Tuần tự");
  await expect(visibleFlow(page, 4)).toContainText("Chưa cấu hình");
});

test("quick preview reuses the detailed workflow preview", async ({ page }) => {
  await prepare(page, [workflow(5, "Preview nhanh", "parallel", steps(["A", "B"], 30))]);
  await page.goto("/workflows");

  await visibleFlow(page, 5).getByRole("button", { name: "Xem luồng của Preview nhanh" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Luồng phê duyệt: Preview nhanh" })).toBeVisible();
  await expect(dialog.getByText("Tuần tự", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Các bước được kích hoạt lần lượt theo thứ tự.")).toBeVisible();
});

test("editing a workflow keeps sequential mode fixed", async ({ page }) => {
  await prepare(page, [workflow(6, "Đổi chế độ", "sequential", steps(["A", "B"], 40))]);
  await page.goto("/workflows");

  await page.locator("tr").filter({ hasText: "Đổi chế độ" }).getByTitle("Chỉnh sửa").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Chế độ duyệt")).toHaveCount(0);
  await dialog.getByPlaceholder("VD: Phê duyệt hợp đồng").fill("Đổi tên tuần tự");
  await dialog.getByRole("button", { name: "Lưu" }).click();

  await expect(page.locator("tr").filter({ hasText: "Đổi tên tuần tự" })).toBeVisible();
  await expect(visibleFlow(page, 6)).toContainText("Tuần tự");
  await expect(visibleFlow(page, 6).getByTestId("sequential-connector")).toHaveCount(1);
});

test("language switch updates flow labels and mobile layout does not overflow", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await prepare(page, [workflow(7, "Mobile", "parallel", steps(["A", "B", "C", "D", "E", "F"], 50))]);
  await page.goto("/workflows");

  const flow = visibleFlow(page, 7);
  await expect(flow).toContainText("Tuần tự");
  await expect(flow).toContainText("+1");
  await page.locator("header").getByRole("button").filter({ hasText: "Admin" }).click();
  await page.getByRole("menuitem", { name: "Ngôn ngữ" }).hover();
  await page.getByRole("menuitemradio", { name: "English" }).click();
  await expect(flow).toContainText("Tuần tự");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
