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
          task_id: 12 + i, task_type: type, status, document_title: "Hồ sơ " + i,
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
  const feedback = page.getByRole("button", { name: "Gửi phản hồi hoặc báo lỗi" });
  await feedback.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(feedback).toBeFocused();
  expect(requests.some(path => /\/(documents|users\/stats|dynamic-form-capabilities)$/.test(path))).toBe(false);
});
