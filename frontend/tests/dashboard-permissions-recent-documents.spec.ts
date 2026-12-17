import { expect, test } from "@playwright/test";

test("dashboard fetches only permitted metrics and opens a recent document", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("esign.auth", JSON.stringify({
    tokens: { accessToken: "dashboard-permissions" },
    user: { id: 9, email: "reader@example.test", role: "user" },
    tenant: { id: 2, name: "Tenant Two", plan: "test", status: "active" },
    permissions: ["documents:read"],
  })));

  const requestedPaths: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    requestedPaths.push(pathname);
    if (pathname.endsWith("/documents")) {
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ documents: [{
        id: 77,
        tenant_id: 2,
        owner_id: 9,
        original_file_name: "recent-contract.pdf",
        title: "Recent contract",
        status: "active",
        version: 1,
        created_at: new Date().toISOString(),
      }] }) });
    }
    if (pathname.endsWith("/tenants/me")) {
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ tenant: { id: 2, name: "Tenant Two", status: "active" } }) });
    }
    return route.fulfill({ contentType: "application/json", body: JSON.stringify({ notifications: [], count: 0 }) });
  });

  await page.goto("/");
  await expect(page.getByTestId("workspace-home")).toBeVisible();
  await expect(page.getByText("Tài liệu gần đây")).toHaveCount(0);
  expect(requestedPaths.some(path => path.endsWith("/documents"))).toBe(false);
  await page.getByRole("tab", { name: "Thống kê", exact: true }).click();
  await expect(page.getByTestId("workspace-home")).toHaveCount(0);
  const recentDocument = page.getByRole("link", { name: "Mở tài liệu recent-contract.pdf" });
  await expect(recentDocument).toBeVisible();
  expect(requestedPaths.some((path) => path.endsWith("/approvals"))).toBe(false);
  expect(requestedPaths.some((path) => path.endsWith("/sign-requests"))).toBe(false);
  expect(requestedPaths.some((path) => path.endsWith("/users/stats"))).toBe(false);

  await recentDocument.click();
  await expect(page).toHaveURL(/\/documents\/77\/flow$/);
});
