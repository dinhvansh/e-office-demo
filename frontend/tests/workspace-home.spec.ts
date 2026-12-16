import { expect, test } from "@playwright/test";

test("workspace limits shortcuts, handles retries and uses server task destinations", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("esign.auth", JSON.stringify({
    tokens: { accessToken: "workspace-test" },
    user: { id: 5, role: "user", full_name: "Nguyễn An", email: "an@example.test" },
    tenant: { id: 3, name: "Workspace Test" },
    permissions: ["approvals:read"],
  })));
  let unavailable = true;
  const requests: string[] = [];
  await page.route("**/api/v1/**", async route => {
    const { pathname, searchParams } = new URL(route.request().url());
    requests.push(pathname);
    const reply = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (pathname.endsWith("/approvals/my-tasks")) {
      const type = searchParams.get("task_type");
      const status = searchParams.get("status");
      if (type === "approval") {
        if (unavailable) return route.fulfill({ status: 503, json: { success: false } });
        return reply({ tasks: Array.from({ length: 5 }, (_, i) => ({
          task_id: 12 + i, document_id: 32 + i, task_type: type, status, document_title: "Hồ sơ " + i,
          next_action: "REVIEW_APPROVAL", created_at: "2026-12-02",
        })), pagination: { total: 14 } });
      }
      return reply({ tasks: [{
        task_type: type, status, task_id: 21, sign_request_id: status === "otp_sent" ? 45 : 55,
        document_title: "Hợp đồng", created_at: "2026-12-01",
        next_action: status === "otp_sent" ? "SIGN_NOW" : "VIEW_STATUS",
      }], pagination: { total: 1 } });
    }
    if (pathname.endsWith("/approvals")) return reply([]);
    if (pathname.endsWith("/tenants/me")) return reply({ tenant: { name: "Workspace Test" } });
    return reply({ notifications: [], count: 0 });
  });
  await page.goto("/");
  const home = page.getByTestId("workspace-home");
  await expect(home.getByRole("alert")).toBeVisible({ timeout: 20000 });
  await expect(home.locator('a[href="/documents"], a[href$="/create"]')).toHaveCount(0);
  await expect(home.getByText("Chưa có thông báo.")).toBeVisible();
  unavailable = false;
  await home.getByRole("button", { name: "Thử lại" }).click();
  await expect(home.locator('a[href="/approvals/12"]')).toBeVisible();
  await home.getByRole("tab", { name: "Chờ duyệt" }).press("ArrowRight");
  await expect(home.getByRole("tab", { name: "Chờ ký" })).toHaveAttribute("aria-selected", "true");
  await expect(home.locator('a[href="/sign-requests/45/internal-sign"]')).toBeVisible();
  await expect(home.locator('a[href="/sign-requests/55/internal-sign"]')).toHaveCount(0);
  await expect(home.getByText("Tiến trình yêu cầu")).toHaveCount(0);
  expect(requests.some(path => path.endsWith("/flow"))).toBe(false);
  const find = page.getByRole("button", { name: /Tìm màn hình/ });
  await find.focus();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("combobox")).toBeFocused();
  await expect(dialog.getByRole("option", { name: "Tài liệu" })).toHaveCount(0);
  await dialog.getByRole("combobox").fill("Công việc");
  await expect(dialog.getByRole("option", { name: "Công việc của tôi" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(find).toBeFocused();
  await home.getByRole("button", { name: "Tháng sau" }).click();
  await expect(home.locator('[aria-current="date"]')).toHaveCount(0);
  await home.getByRole("button", { name: "Hôm nay" }).click();
  await expect(home.locator('[aria-current="date"]')).toBeVisible();
  const feedback = page.getByRole("button", { name: "Gửi phản hồi hoặc báo lỗi" });
  await feedback.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(feedback).toBeFocused();
  expect(requests.some(path => /\/(documents|users\/stats|dynamic-form-capabilities)$/.test(path))).toBe(false);
});

test("progress stays isolated on denial and follows the selected task group", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("esign.auth", JSON.stringify({
    tokens: { accessToken: "flow-test" },
    user: { id: 7, role: "user", full_name: "Lan", email: "lan@example.test" },
    tenant: { id: 3, name: "Workspace Test" },
    permissions: ["documents:read", "approvals:read"],
  })));
  await page.route("**/api/v1/**", async route => {
    const { pathname, searchParams } = new URL(route.request().url());
    const reply = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (pathname.endsWith("/approvals/my-tasks")) {
      const signing = searchParams.get("task_type") === "signing";
      const tasks = searchParams.get("status") !== "pending" ? [] : [{
        task_type: signing ? "signing" : "approval", status: "pending", task_id: signing ? 2 : 1,
        document_id: signing ? 42 : 41, document_title: signing ? "Hồ sơ ký" : "Hồ sơ duyệt",
        next_action: signing ? "SIGN_NOW" : "REVIEW_APPROVAL", sign_request_id: 51,
        created_at: signing ? "2026-12-01" : "2026-12-02",
      }];
      return reply({ tasks, pagination: { total: tasks.length } });
    }
    if (pathname.endsWith("/documents/41/flow")) return route.fulfill({ status: 403, json: { success: false } });
    if (pathname.endsWith("/documents/42/flow")) return reply({
      document: { id: 42, created_at: "2026-12-01" },
      steps: [{ id: "s1", status: "pending", type: "signing", user: { name: "Nguyễn Lan" } }],
    });
    return reply({ notifications: [], documents: [], count: 0, tenant: {} });
  });
  await page.goto("/");
  const home = page.getByTestId("workspace-home");
  await expect(home.getByText("Không thể tải tiến trình.")).toBeVisible();
  await expect(home.locator('a[href="/approvals/1"]')).toBeVisible();
  await home.getByRole("tab", { name: "Chờ ký" }).click();
  await expect(home.locator('a[href="/documents/42/flow"]')).toBeVisible();
  await expect(home.getByText("Nguyễn Lan")).toBeVisible();
  await home.getByRole("tab", { name: "Chờ duyệt" }).click();
  await expect(home.getByText("Nguyễn Lan")).toHaveCount(0);
});
