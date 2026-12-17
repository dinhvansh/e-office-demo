import { test, expect } from "@playwright/test";

test("home and PDF intake fit the dashboard at all supported widths", async ({ page }) => {
  test.setTimeout(180000);
  await page.addInitScript(() => localStorage.setItem("esign.auth", JSON.stringify({
    tokens: { accessToken: "fixture" }, user: { id: 7, role: "user", full_name: "Nguyễn An", email: "an@example.test" },
    tenant: { id: 3, name: "Văn phòng" },
    permissions: ["documents:read","documents:create","sign_requests:create","approvals:read"],
  })));
  await page.route("**/api/v1/**", route => {
    const url = new URL(route.request().url());
    const approval = url.searchParams.get("task_type") === "approval";
    const tasks = approval ? [{ task_id: 1, document_id: 41, task_type: "approval", status: "pending",
      document_title: "Đề nghị thanh toán tháng 12", next_action: "REVIEW_APPROVAL", created_at: "2026-12-02" }] : [];
    if (url.pathname.endsWith("/documents/41/flow")) return route.fulfill({ json: { success: true, data: {
      document: { id: 41, created_at: "2026-12-02", owner: { name: "Nguyễn An" } },
      steps: [{ id: "1", status: "pending", type: "approval", user: { name: "Trần Minh" } }],
    } } });
    const data = url.pathname.endsWith("/document-types") ? [] : url.pathname.endsWith("/approvals") ? [] :
      { tasks, pagination: { total: tasks.length }, documents: [], notifications: [], count: 0, tenant: { name: "Văn phòng" }, steps: [] };
    return route.fulfill({ json: { success: true, data } });
  });
  for (const [name, path, selector] of [["home", "/", "[data-testid=workspace-home]"], ["sign", "/sign-requests/create", "#file-upload"], ["library", "/documents", "#file-upload-input"]]) {
    await page.goto(path, { timeout: 90000 });
    await expect(page.locator(selector)).toBeAttached({ timeout: 30000 });
    if (name === "home") await expect(page.getByText("Trần Minh")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const [width,height] of [[1366,768],[390,844],[360,800],[430,932],[768,1024],[1648,928],[1920,1080]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (name !== "home") {
        const button = page.getByRole("button", { name: "Tải file lên", exact: true });
        await expect(button).toBeInViewport();
        await expect(button).toBeEnabled();
        await button.click({ trial: true });
      }
      if (width === 1366 || width === 390) await page.screenshot({
        path: "test-results/layout-" + name + "-" + width + ".png", animations: "disabled", style: "nextjs-portal { visibility:hidden }"
      });
    }
    if (name === "home") continue;
    const target = page.getByText("Kéo thả một tệp PDF vào đây");
    const transfer = await page.evaluateHandle(() => {
      const data = new DataTransfer();
      data.items.add(new File(["%PDF-1.4"], "hợp-đồng.pdf", { type: "application/pdf" }));
      return data;
    });
    await target.dispatchEvent("drop", { dataTransfer: transfer });
    await expect(page.getByText("hợp-đồng.pdf", { exact: true }).first()).toBeVisible();
    await page.locator(selector).setInputFiles({ name: "bad.txt", mimeType: "text/plain", buffer: Buffer.from("bad") });
    await expect(page.getByText("Chọn tệp PDF không rỗng.")).toBeVisible();
    await expect(page.getByText("hợp-đồng.pdf", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Bỏ tệp", exact: true }).press("Enter");
    await expect(page.getByRole("button", { name: "Tải file lên", exact: true })).toBeFocused();
    await transfer.dispose();
  }
});
