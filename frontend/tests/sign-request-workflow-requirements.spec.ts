import { expect, test } from "@playwright/test";

const session = {
  tokens: { accessToken: "sign-request-workflow-requirements" },
  user: { id: 1, email: "admin@example.test", role: "super_admin" },
  tenant: { id: 1, name: "Requirements", plan: "test", status: "active" },
  permissions: ["sign_requests:create", "sign_requests:read", "documents:read"],
};

const workflow = {
  id: 30,
  name: "Duyệt và ký nội bộ",
  is_active: true,
  is_template: true,
  steps: [
    { id: 1, step_name: "Phê duyệt", step_type: "APPROVAL", assignments: [{ assignment_type: "USER", user_id: 10 }] },
    { id: 2, step_name: "Ký nội bộ", step_type: "INTERNAL_ELECTRONIC_SIGN", assignments: [{ assignment_type: "USER", user_id: 11 }] },
  ],
};

test("sign-request capabilities come from Runtime V2 workflow steps", async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem("esign.auth", JSON.stringify(value)), session);
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/document-types")) {
      expect(url.searchParams.get("purpose")).toBe("sign_request");
      return route.fulfill({ contentType: "application/json", body: JSON.stringify([
        { id: 3, name: "Hợp đồng", code: "HD", is_active: true, default_workflow_id: 30, allow_workflow_override: false },
        { id: 4, name: "Công văn", code: "CV", is_active: true, default_workflow_id: null, allow_workflow_override: false },
      ]) });
    }
    if (url.pathname.endsWith("/workflows/30")) {
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ workflow }) });
    }
    if (url.pathname.endsWith("/workflows")) {
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ workflows: [workflow] }) });
    }
    if (url.pathname.endsWith("/external-orgs")) {
      return route.fulfill({ contentType: "application/json", body: "[]" });
    }
    if (url.pathname.endsWith("/roles/my-permissions")) {
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ data: [] }) });
    }
    return route.fulfill({ contentType: "application/json", body: "[]" });
  });

  await page.goto("/sign-requests/create");
  await page.locator("#file-upload").setInputFiles({ name: "sign.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await page.getByRole("combobox").click();
  await expect(page.getByRole("option", { name: "Hợp đồng (HD)" })).toBeVisible();
  await expect(page.getByRole("option", { name: "Công văn (CV)" })).toBeVisible();
  await page.getByRole("option", { name: "Hợp đồng (HD)" }).click();

  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText("Phê duyệt", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Ký nội bộ", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText("Workflow không có bước ký bên ngoài")).toBeVisible();
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByRole("heading", { name: "Rà soát trước khi tạo" })).toBeVisible();
  await expect(page.getByText("Workflow không có bước ký", { exact: false })).toHaveCount(0);
});
