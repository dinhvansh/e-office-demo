import { expect, test } from "@playwright/test";

test("request summary, parallel actors, history and actions fit all dashboard widths", async ({ page }) => {
  test.setTimeout(120000);
  await page.setContent("<h1>Hợp đồng dịch vụ</h1><p>Điều 1. Phạm vi công việc</p><p>Điều 2. Thời hạn thực hiện</p>");
  const pdf = await page.pdf({ format: "A4" });
  await page.addInitScript(() => localStorage.setItem("esign.auth", JSON.stringify({
    tokens: { accessToken: "fixture" }, user: { id: 1, full_name: "Nguyễn An", email: "an@example.test", role: "user" },
    tenant: { id: 1, name: "Văn phòng" }, permissions: ["sign_requests:read", "documents:read"],
  })));
  const started = "2026-12-10T07:00:00Z";
  const current = { id: 2, order: 2, name: "Ký hợp đồng", step_type: "INTERNAL_ELECTRONIC_SIGN", status: "ACTIVE" };
  const people = ["Lê Minh", "Trần Lan"].map((name, i) => ({ id: i+1, name, task_status: "COMPLETED",
    comment: i ? "Đã kiểm tra phụ lục" : "Đồng ý", acted_at: "2026-12-11T08:0" + i + ":00Z" }));
  const actor = { id: 3, name: "Nguyễn An", task_status: "ACTIVE" };
  const reviewer = { id: 4, name: "Vũ Mai", task_status: "ACTIVE" };
  let parallel = false;
  const writes: string[] = [];
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === "POST") writes.push(path);
    if (path.endsWith("/documents/88/view")) return route.fulfill({ contentType: "application/pdf", body: pdf });
    if (path.endsWith("/sign-requests/76")) return route.fulfill({ json: { sign_request: {
      id: 76, status: "pending", flow_state: "AWAITING_SIGNATURES", title: "Hợp đồng dịch vụ văn phòng",
      created_at: started, deadline: "2026-12-28T07:00:00Z", available_actions: ["INTERNAL_SIGN"], signers: [],
      document: { id: 88, document_number: "HD-2026-088", original_file_name: "hop-dong.pdf" },
      workflow_profile: { submit_intent: "APPROVAL_AND_SIGN" }, document_versions: [],
      runtime_execution: { runtime_status: "ACTIVE", run_number: 1, started_at: started, current_step: current,
        completed_tasks: 2, total_tasks: parallel ? 4 : 3, active_actors: parallel ? [actor, reviewer] : [actor], steps: [
          { id: 1, order: 1, name: "Kiểm tra hợp đồng", step_type: "APPROVAL", status: "COMPLETED", participants: people },
          { ...current, participants: [actor] },
          ...(parallel ? [{ id: 3, order: 3, name: "Duyệt chi phí", step_type: "APPROVAL", status: "ACTIVE", participants: [reviewer] }] : []),
        ] },
    } } });
    return route.fulfill({ json: { notifications: [], count: 0, comments: [] } });
  });
  await page.goto("/sign-requests/76");
  await expect(page.getByRole("progressbar", { name: "Tác vụ hoàn thành" })).toHaveAttribute("aria-valuenow", "2");
  await expect(page.getByText("Chờ ký", { exact: true })).toBeVisible();
  await expect(page.locator("canvas")).toBeVisible({ timeout: 20000 });
  const tabs = page.getByRole("tablist", { name: "Chi tiết trình ký" });
  const overview = tabs.getByRole("tab", { name: "Tổng quan" });
  const action = page.getByRole("button", { name: "Ký điện tử", exact: true });
  const discussion = tabs.getByRole("tab", { name: "Thảo luận" });
  const composer = page.getByPlaceholder("Viết bình luận cho luồng phê duyệt/ký...");
  for (const [width,height] of [[1366,768],[390,844],[360,800],[430,932],[768,1024],[1648,928],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect(action).toBeInViewport({ ratio: 0.98 });
    await action.click({ trial: true });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(discussion).toHaveCount(width >= 1280 ? 0 : 1);
    if (width >= 1280) {
      await expect(composer).toBeVisible();
      await expect(page.locator("canvas")).toBeVisible();
      expect((await composer.boundingBox())!.x).toBeGreaterThan((await page.locator("canvas").boundingBox())!.x);
    } else {
      await expect(composer).toBeHidden();
    }
    if (width === 1366 || width === 390) await page.screenshot({ path: "test-results/detail-" + width + ".png",
      animations: "disabled", style: "nextjs-portal { visibility:hidden }" });
    await overview.press("End");
    const history = tabs.getByRole("tab", { name: "Lịch sử" });
    await expect(history).toBeInViewport({ ratio: 0.98 });
    await expect(page.getByText("Kiểm tra hợp đồng · Trần Lan")).toBeVisible();
    await history.press("Home");
    await expect(overview).toBeInViewport({ ratio: 0.98 });
    await overview.press("ArrowRight");
    await expect(page.getByText("Đã kiểm tra phụ lục")).toBeVisible();
    await expect(page.getByText("Đồng ý", { exact: true })).toBeVisible();
    if (width < 1280) {
      await discussion.click();
      await expect(composer).toBeVisible();
      await expect(page.locator("canvas")).toBeHidden();
      if (width === 768) {
        await composer.fill("Giữ nội dung khi mở rộng");
        await page.setViewportSize({ width: 1366, height: 768 });
        await expect(overview).toHaveAttribute("aria-selected", "true");
        await expect(composer).toHaveValue("Giữ nội dung khi mở rộng");
        await page.setViewportSize({ width, height });
        await expect(discussion).toHaveAttribute("aria-selected", "true");
      }
    }
    await overview.click();
    await expect(page.locator("canvas")).toBeVisible();
  }
  await composer.fill("Bản nháp từ desktop");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(discussion).toHaveAttribute("aria-selected", "true");
  await expect(composer).toHaveValue("Bản nháp từ desktop");
  await page.setViewportSize({ width: 1366, height: 768 });
  parallel = true;
  await page.reload();
  const signing = page.getByRole("region", { name: "Ký hợp đồng" });
  const approval = page.getByRole("region", { name: "Duyệt chi phí" });
  await expect(signing).toContainText("Nguyễn An");
  await expect(signing).not.toContainText("Vũ Mai");
  await expect(approval).toContainText("Vũ Mai");
  await expect(approval).not.toContainText("Nguyễn An");
  expect(writes).toEqual([]);
});
