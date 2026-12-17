import { expect, test } from "@playwright/test";

test("PDF stays local through workflow selection and all five signing views fit", async ({ page }) => {
  test.setTimeout(180000);
  await page.setContent("<h1>Hợp đồng dịch vụ</h1><p>Phạm vi dịch vụ và thời hạn thực hiện</p><h2 style='page-break-before:always'>Điều khoản thanh toán</h2>");
  const pdf = await page.pdf({ format: "A4" });
  await page.addInitScript(() => localStorage.setItem("esign.auth", JSON.stringify({
    tokens: { accessToken: "fixture" }, user: { id: 1, full_name: "Nguyễn An", email: "an@example.test", role: "super_admin" },
    tenant: { id: 1, name: "Văn phòng", status: "active" }, permissions: [],
  })));
  const workflow = { id: 21, name: "Ký hợp đồng dịch vụ", is_active: true, steps: [{
    id: 201, step_name: "Giám đốc ký", step_type: "INTERNAL_ELECTRONIC_SIGN", due_in_days: 3,
    is_required: true, assignments: [{ assignment_type: "USER", user_id: 1 }],
  }] };
  const sourceDocument = { id: 99, document_type_id: 3, original_file_name: "Hợp đồng dịch vụ.pdf" };
  const signRequest = { id: 89, document_id: 99, status: "draft", flow_state: "DRAFT", document: sourceDocument,
    signers: [{ id: 1, name: "Nguyễn An", email: "an@example.test", is_internal: true }],
    workflow_snapshot: { id: 31, based_on_template: 21, steps: workflow.steps } };
  let writes = 0;
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (route.request().method() === "POST") writes++;
    const reply = (json: unknown) => route.fulfill({ json });
    if (path === "/document-types") return reply([{ id: 3, name: "Hợp đồng", code: "HD", default_workflow_id: 21, allow_workflow_override: false, is_active: true }]);
    if (path === "/workflows") return reply({ workflows: [workflow] });
    if (path === "/workflows/21") return reply({ workflow });
    if (path === "/documents") return reply({ document: { sign_request_id: 89 } });
    if (path === "/sign-requests/89/editor") return reply({ signRequest, fields: [], participants: [] });
    if (path === "/sign-requests/89") return reply({ sign_request: signRequest });
    if (path === "/documents/99/view") return route.fulfill({ contentType: "application/pdf", body: pdf });
    if (path === "/documents/99") return reply({ document: { ...sourceDocument, cc_emails: [] } });
    if (path === "/documents/99/attachments") return reply({ attachments: [] });
    if (path.includes("notifications")) return reply({ count: 0, notifications: [] });
    return reply([]);
  });
  const check = async (step: number, variant = "") => {
    const nav = page.getByRole("navigation", { name: "Các bước tạo trình ký" });
    await expect(nav.locator("[aria-current=step]")).toHaveAccessibleName(new RegExp("^" + step), { timeout: 30000 });
    const next = page.getByRole("button", { name: /^(Tiếp tục|Lưu và đặt trường ký|Tiếp tục kiểm tra|Gửi yêu cầu ký|Gửi trình ký)$/ });
    for (const [width, height] of [[360,800],[390,844],[430,932],[768,1024],[1366,768],[1648,928],[1920,1080]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const action = step === 5 ? page.locator("form button[type=submit]") : next;
      await expect(action).toBeInViewport({ ratio: 0.98 });
      if (step === 5) await page.getByRole("checkbox").check();
      await expect.poll(() => action.evaluate(el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })).toBe(true);
      if (step === 5) {
        await page.getByRole("checkbox").uncheck();
        await nav.scrollIntoViewIfNeeded();
      }
      if (width === 390 || width === 1366) await page.screenshot({
        path: "test-results/wizard-" + step + variant + "-" + width + ".png",
        animations: "disabled", style: "nextjs-portal { visibility:hidden }",
      });
    }
  };
  await page.goto("/sign-requests/create");
  await check(1, "-empty");
  await page.locator("#file-upload").setInputFiles({ name: sourceDocument.original_file_name, mimeType: "application/pdf", buffer: pdf });
  await expect(page.locator("canvas")).toBeVisible({ timeout: 25000 });
  await page.getByRole("button", { name: "Trang sau" }).click();
  await expect(page.getByLabel("Đi tới trang")).toHaveValue("2");
  await page.getByRole("button", { name: "Phóng to PDF" }).click();
  await page.getByRole("button", { name: "Vừa một trang" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const type = page.getByRole("combobox", { name: /Loại văn bản/ });
  await type.click();
  await expect(page.getByRole("option", { name: "Hợp đồng (HD)" })).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(type).toBeFocused();
  await type.click();
  await page.getByRole("option", { name: "Hợp đồng (HD)" }).click();
  await expect(page.getByText("Ký hợp đồng dịch vụ", { exact: true })).toBeVisible();
  await page.locator("form > div").first().evaluate(el => el.scrollTo(0,0));
  await check(1);
  await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  await check(2);
  await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  await check(3);
  expect(writes).toBe(0);
  await page.getByRole("button", { name: "Lưu và đặt trường ký" }).click();
  await expect(page.locator("canvas")).toBeVisible({ timeout: 30000 });
  await check(4);
  expect(writes).toBe(1);
  await page.getByRole("button", { name: "Tiếp tục kiểm tra" }).click();
  await expect(page).toHaveURL(/signRequestId=89&step=review/, { timeout: 25000 });
  expect(writes).toBe(2);
  await expect(page.getByText("Giám đốc ký")).toBeVisible();
  await check(5);
  await expect(page.locator("form button[type=submit]")).toBeDisabled();
});
