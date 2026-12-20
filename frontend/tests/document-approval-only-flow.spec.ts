import { expect, test } from "@playwright/test";

const validPdf = 'JVBERi0xLjQKJeLjz9MKMyAwIG9iago8PC9UeXBlL1BhZ2UvUGFyZW50IDIgMCBSL1Jlc291cmNlczw8L0ZvbnQ8PC9GMSA1IDAgUj4+Pj4vTWVkaWFCb3hbMCAwIDYxMiA3OTJdL0NvbnRlbnRzIDQgMCBSPj4KZW5kb2JqCjQgMCBvYmoKPDwvTGVuZ3RoIDQ0Pj4Kc3RyZWFtCkJUCi9GMSA0OCBUZgoxMCA3MDAgVGQKKFRlc3QpIFRqCkVUCmVuZHN0cmVhbQplbmRvYmoKMiAwIG9iago8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PgplbmRvYmoKMSAwIG9iago8PC9UeXBlL0NhdGFsb2cvUGFnZXMgMiAwIFI+PgplbmRvYmoKNSAwIG9iago8PC9UeXBlL0ZvbnQvU3VidHlwZS9UeXBlMS9CYXNlRm9udC9IZWx2ZXRpY2E+PgplbmRvYmoKeHJlZgowIDYKMDAwMDAwMDAwMCA2NTUzNSBmDQowMDAwMDAwMjczIDAwMDAwIG4NCjAwMDAwMDAyMjQgMDAwMDAwIG4NCjAwMDAwMDAxNSAwMDAwMCBuDQowMDAwMDAwMTI1IDAwMDAwIG4NCjAwMDAwMDAzMjIgMDAwMDAgbg0KdHJhaWxlcgo8PC9TaXplIDYvUm9vdCAxIDAgUj4+CnN0YXJ0eHJlZgo0MDIKJSVFT0YK';

const session = {
  tokens: { accessToken: "approval-only-flow" },
  user: { id: 1, email: "owner@example.test", full_name: "Owner", role: "super_admin" },
  tenant: { id: 1, name: "Flow UX", plan: "test", status: "active" },
  permissions: ["documents:read"],
};

const approvals = [1, 2, 3].map((order) => ({
  id: order,
  step_order: order,
  step_name: `Bước ${order}`,
  actor: `Người duyệt ${order}`,
  action: "approved",
  acted_at: `2026-07-20T0${order + 3}:00:00.000Z`,
  comment: order === 3 ? "Đồng ý hoàn tất" : null,
}));

test("signed preview keeps the rendered PDF on status refresh and reloads on a new signature", async ({ page }) => {
  test.setTimeout(120000);
  await page.addInitScript(auth => localStorage.setItem("esign.auth", JSON.stringify(auth)), session);
  let revision = 1;
  let refresh = 0;
  const downloads: number[] = [];
  const firstPdf = Buffer.from(validPdf, "base64");
  const secondPdf = Buffer.from(firstPdf.toString("latin1").replace("(Test)", "(Next)"), "latin1");
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/documents/3/flow")) {
      return route.fulfill({ json: {
        document: { id: 3, title: `Hợp đồng · ${++refresh}`, status: "pending_signature", signed_file_path: `signed-r${revision}.pdf` },
        steps: [], activities: [],
      } });
    }
    if (path.endsWith("/view-signed")) {
      if (route.request().headers().authorization !== "Bearer approval-only-flow") return route.fulfill({ status: 401 });
      downloads.push(revision);
      return route.fulfill({ contentType: "application/pdf", body: revision === 1 ? firstPdf : secondPdf });
    }
    if (path.endsWith("/comments")) return route.fulfill({ json: { comments: [] } });
    if (path.endsWith("/attachments")) return route.fulfill({ json: { attachments: [] } });
    if (path.endsWith("/revision-history")) return route.fulfill({ json: { revisions: [] } });
    if (path.includes("/notifications")) return route.fulfill({ json: { notifications: [], count: 0 } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  await page.goto("/documents/3/flow");
  const canvas = page.locator("canvas").first();
  const painted = () => canvas.evaluate(element => {
    const el = element as HTMLCanvasElement;
    const ctx = el.getContext("2d");
    return ctx && el.width > 300 && ctx.getImageData(0, 0, el.width, el.height).data.some(
      (value: number, index: number, pixels: Uint8ClampedArray) => index % 4 === 0 && value < 80 && pixels[index + 3] === 255,
    );
  });
  await expect.poll(painted, { timeout: 30000 }).toBe(true);
  const initialRequests = downloads.length;
  const nextRefresh = refresh + 1;
  await expect(page.getByRole("heading", { name: `Hợp đồng · ${nextRefresh}`, exact: true })).toBeVisible({ timeout: 20000 });
  revision = 2;
  await expect.poll(() => downloads.includes(2), { timeout: 20000 }).toBe(true);
  await expect.poll(painted).toBe(true);
  expect(downloads.filter(id => id === 1)).toHaveLength(initialRequests);
  expect(downloads.filter(id => id === 2)).toHaveLength(1);
});

test("approval-only completed document keeps flow history, progress and downloads the original artifact", async ({ page }) => {
  await page.addInitScript((auth) => localStorage.setItem("esign.auth", JSON.stringify(auth)), session);
  test.setTimeout(120000);
  let downloadedEndpoint = "";
  let failHistory = true;
  const revisions = [1, 2].map(n => ({
    id: n, revision_no: n, title: "Quy chế làm việc", status: "completed", is_current: n === 2,
    is_superseded: n === 1, created_at: "2026-12-0" + n + "T07:00:00Z",
    owner: { full_name: "Nguyễn An" }, revision_comment: n === 2 ? "Cập nhật lịch làm việc" : null,
  }));

  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/form-context") || url.pathname.endsWith("/integration-status")) return route.fulfill({ json: { success: true, data: null } });
    if (url.pathname.includes("/notifications")) return route.fulfill({ json: { notifications: [], count: 0 } });
    if (url.pathname.endsWith("/revision-history")) {
      if (failHistory) return route.fulfill({ status: 500, json: { error: "fixture" } });
      return route.fulfill({ json: { revisions } });
    }
    if (url.pathname.endsWith("/comments")) return route.fulfill({ json: { comments: [] } });
    if (url.pathname.endsWith("/documents/2/flow")) return route.fulfill({ json: {
      document: { id: 2, title: "Quy chế làm việc", status: "active", document_number: "QC-002" },
      can_download: false, can_share: false, activities: [], steps: [],
    } });
    if (url.pathname.endsWith("/documents/1/flow")) {
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({
        document: { id: 1, title: "Quy chế làm việc", document_number: "DOC-001", original_file_name: "approval-only.pdf", status: "completed", sign_request_id: 1, document_type: "Hợp đồng", signed_file_path: null, owner: { id: 1, name: "Nguyễn An", email: "owner@example.test" } },
        phases: [{ key: "approval", label: "Phê duyệt", status: "completed" }],
        steps: approvals.map((item) => ({ id: `approval-${item.id}`, type: "approval", order: item.step_order, user: { id: item.id, name: item.actor, email: `approver${item.id}@example.test` }, status: "approved", completed_at: item.acted_at })),
        activities: [],
        workflow_runs: [{ id: 10, run_number: 1, status: "completed", workflow_name: "Duyệt hợp đồng", started_at: "2026-07-20T03:00:00.000Z", completed_at: "2026-07-20T06:00:00.000Z", approvals }],
        status_summary: { status: "completed", current_actor: null, next_action: "REVIEW_STATUS", progress: { completed: 3, total: 3, kind: "approval" }, deadline: null, can_retry_artifact: false },
        can_download: true, can_approve: false, can_sign: false, can_manage_sign_request: true, can_share: false, can_view_audit: true,
      }) });
    }
    if (url.pathname.endsWith("/documents/1/download")) {
      downloadedEndpoint = url.pathname;
      return route.fulfill({ contentType: "application/pdf", body: "%PDF-1.4\n%%EOF" });
    }
    if (url.pathname.includes("/documents/1/download-signed")) {
      downloadedEndpoint = url.pathname;
      return route.fulfill({ status: 404, body: "signed artifact missing" });
    }
    if (url.pathname.endsWith("/view")) return route.fulfill({ contentType: "application/pdf", body: Buffer.from(validPdf, "base64") });
    if (url.pathname.endsWith("/attachments")) return route.fulfill({ contentType: "application/json", body: JSON.stringify({ attachments: [], can_upload: false }) });
    if (url.pathname.endsWith("/roles/my-permissions")) return route.fulfill({ contentType: "application/json", body: JSON.stringify({ data: [] }) });
    if (url.pathname.endsWith("/users") || url.pathname.endsWith("/departments")) return route.fulfill({ contentType: "application/json", body: "[]" });
    if (url.pathname.endsWith("/positions")) return route.fulfill({ contentType: "application/json", body: JSON.stringify({ positions: [] }) });
    return route.fulfill({ contentType: "application/json", body: "{}" });
  });

  await page.goto("/documents/1/flow");
  await expect(page.getByText("3/3 bước đã phê duyệt")).toBeVisible();
  const history = page.getByRole("tab", { name: "Lịch sử" });
  const details = page.getByRole("tab", { name: "Quy trình" });
  await expect(page.getByRole("heading", { name: "Thảo luận" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tài liệu bổ sung" })).toBeVisible();
  await history.click();
  await expect(page.getByText("Không thể tải lịch sử phiên bản")).toBeVisible();
  failHistory = false;
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.getByText("v1 · Đã thay thế")).toBeVisible();
  await expect(page.getByTestId("workflow-run-1")).toContainText("Lần chạy 1");
  await expect(page.getByTestId("workflow-run-1")).toContainText("Người duyệt 3");
  await expect(page.locator("canvas").first()).toBeVisible({ timeout: 20000 });
  for (const [width,height] of [[1366,768],[390,844],[360,800],[430,932],[768,1024],[1024,768],[1648,928],[1920,1080]]) {
    await page.setViewportSize({width,height});
    await details.click();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const capture = async (suffix: string) => {
      if (width !== 1366 && width !== 390) return;
      await page.screenshot({path: 'test-results/document-detail-' + width + suffix + '.png', animations: 'disabled', style: 'nextjs-portal { visibility:hidden }'});
    };
    await page.locator('main').first().evaluate(el => el.scrollTop = 0);
    await capture('');
    await page.getByRole('button', {name:'Mở lịch sử phiên bản'}).click();
    await expect(history).toHaveAttribute('aria-selected','true');
    await expect(page.getByRole("link", {name: /Bản hiện hành/})).toHaveAttribute("href", "/documents/2/flow");
    await expect(page.getByText("Đang xem", {exact:true})).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 390) await history.evaluate(el => el.scrollIntoView({block:'start'}));
    await capture('-history');
    if (width >= 1280) {
      await page.getByRole("button", {name:"Thu gọn bảng thông tin"}).click();
      await expect(page.getByRole("button", {name:"Mở bảng thông tin"})).toBeFocused();
      await page.getByRole("button", {name:"Mở bảng thông tin"}).click();
      await expect(page.getByRole("button", {name:"Thu gọn bảng thông tin"})).toBeFocused();
      await expect(history).toHaveAttribute('aria-selected','true');
    }
    const trigger = page.getByRole("button", { name: "Tải xuống", exact: true });
    await trigger.click();
    await expect(page.getByRole('menu')).toBeInViewport({ ratio: 0.98 });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  }
  await page.getByRole("button", { name: "Tải xuống" }).click();
  await page.getByRole("menuitem", { name: "Tải tài liệu" }).click();
  await expect.poll(() => downloadedEndpoint).toBe("/api/v1/documents/1/download");
  await page.getByRole("link", {name: /Bản hiện hành/}).click();
  await expect(page).toHaveURL(/\/documents\/2\/flow$/);
  await expect(page.getByText("v2 · Bản hiện hành")).toBeVisible();
  await expect(page.getByRole('button', {name:'Tải xuống'})).toHaveCount(0);
  await expect(page.getByText("Ghi chú thay thế · Cập nhật lịch làm việc")).toBeVisible();
});

test("discussion draft survives panel changes and archived evidence stays read only", async ({ page }) => {
  await page.addInitScript(auth => localStorage.setItem('esign.auth', JSON.stringify(auth)), session);
  test.setTimeout(90000);
  let refreshStatus = 200;
  const requested: string[] = [];
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    requested.push(path);
    if (path.endsWith('/documents/3/flow') && refreshStatus !== 200) {
      return route.fulfill({ status: refreshStatus, json: { error: 'fixture' } });
    }
    if (path === '/documents/4/flow') return route.fulfill({ status: 403, json: { error: 'denied' } });
    if (path.endsWith('/flow')) {
      const archived = path.startsWith('/archive/');
      return route.fulfill({ json: {
        document: { id: archived ? 4 : 3, title: 'Biên bản', sign_request_id: 20, status: archived ? 'archived' : 'pending_approval' },
        active_approval_id: 45, can_download: false, steps: [], activities: [],
      } });
    }
    if (path.endsWith('/view')) return route.fulfill({ contentType: 'application/pdf', body: Buffer.from(validPdf, 'base64') });
    if (path.endsWith('/comments')) return route.fulfill({ json: { comments: [] } });
    if (path.endsWith('/attachments')) return route.fulfill({ json: { attachments: [], can_upload: true } });
    if (path.endsWith('/revision-history')) return route.fulfill({ json: { revisions: [] } });
    if (path.includes('/notifications')) return route.fulfill({ json: { notifications: [], count: 0 } });
    return route.fulfill({ json: { success: true, data: null } });
  });
  await page.goto('/documents/3/flow');
  const draft = page.getByPlaceholder(/Viết bình luận/);
  await draft.fill('Cần bổ sung phụ lục');
  await expect(page.getByRole('button', {name:'Thêm tệp'})).toBeVisible();
  await expect.poll(() => requested.includes('/approvals/45/comments')).toBe(true);
  await page.getByRole('tab', { name: 'Lịch sử' }).click();
  await expect(draft).toBeHidden();
  await page.getByRole('tab', { name: 'Thông tin' }).click();
  await expect(draft).toHaveValue('Cần bổ sung phụ lục');
  await page.locator('#discussion input[type=file]').setInputFiles({
    name: 'phu-luc.pdf', mimeType: 'application/pdf', buffer: Buffer.from(validPdf, 'base64'),
  });
  await expect(page.getByText('phu-luc.pdf')).toBeVisible();
  refreshStatus = 503;
  await expect(page.getByText(/Chưa thể cập nhật tài liệu/)).toBeVisible({ timeout: 30000 });
  await expect(draft).toHaveValue('Cần bổ sung phụ lục');
  refreshStatus = 200;
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.getByText(/Chưa thể cập nhật tài liệu/)).toHaveCount(0);
  await expect(draft).toHaveValue('Cần bổ sung phụ lục');
  await expect(page.getByText('phu-luc.pdf')).toBeVisible();
  refreshStatus = 403;
  await expect(page.getByText('Không thể tải tài liệu', { exact: true })).toBeVisible({ timeout: 30000 });
  await expect(draft).toHaveCount(0);
  await page.goto('/documents/4/flow');
  await expect(page.getByText(/Tài liệu đã thanh lý/)).toBeVisible();
  await expect(draft).toHaveCount(0);
  await expect(page.getByRole('button', {name:'Thêm tệp'})).toHaveCount(0);
  await page.getByRole('tab', { name: 'Lịch sử' }).click();
  await expect(page.getByText('Chưa có hoạt động nào')).toBeVisible();
  expect(requested).not.toContain('/documents/4/revision-history');
  expect(requested).not.toContain('/documents/4/attachments');
});
