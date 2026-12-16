import { expect, test } from "@playwright/test";

const session = {
  tokens: { accessToken: "sign-request-draft-edit" },
  user: { id: 1, email: "admin@example.test", role: "super_admin" },
  tenant: { id: 1, name: "Runtime V2", plan: "test", status: "active" },
  permissions: [],
};

test("editing workflow after field placement preserves the external signer identity", async ({
  page,
}) => {
  await page.addInitScript(
    (value) => localStorage.setItem("esign.auth", JSON.stringify(value)),
    session,
  );
  let draftPayload: any;
  const externalStep = {
    id: 301,
    step_name: "External signature",
    step_type: "EXTERNAL_SIGN",
    due_in_days: 3,
    order: 1,
    assignments: [
      {
        assignment_type: "EXTERNAL_PLACEHOLDER",
        role_label: "Customer",
        quantity: 1,
      },
    ],
  };
  const workflow = {
    id: 30,
    name: "External workflow",
    is_active: true,
    steps: [externalStep],
  };

  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/document-types"))
      return route.fulfill({
        json: [
          {
            id: 5,
            name: "Contract",
            code: "HD",
            default_workflow_id: 30,
            allow_workflow_override: true,
            is_active: true,
          },
        ],
      });
    if (url.pathname.endsWith("/workflows/30"))
      return route.fulfill({ json: { workflow } });
    if (url.pathname.endsWith("/workflows"))
      return route.fulfill({ json: { workflows: [workflow] } });
    if (url.pathname.endsWith("/users/active"))
      return route.fulfill({ json: [] });
    if (url.pathname.endsWith("/external-orgs"))
      return route.fulfill({ json: [] });
    if (
      url.pathname.endsWith("/sign-requests/90") &&
      route.request().method() === "GET"
    ) {
      return route.fulfill({
        json: {
          sign_request: {
            id: 90,
            status: "draft",
            document_id: 100,
            message: "Please sign",
            document: {
              id: 100,
              document_type_id: 5,
              original_file_name: "contract.pdf",
            },
            signers: [
              {
                id: 501,
                email: "partner@example.test",
                name: "External partner",
                role: "signer",
                is_internal: false,
                signing_order: 1,
              },
            ],
            workflow_snapshot: {
              id: 40,
              based_on_template: 30,
              steps: [externalStep],
            },
          },
        },
      });
    }
    if (
      url.pathname.endsWith("/sign-requests/90/draft-config") &&
      route.request().method() === "PATCH"
    ) {
      draftPayload = route.request().postDataJSON();
      return route.fulfill({ json: { sign_request: { id: 90 } } });
    }
    if (url.pathname.endsWith("/documents/100/attachments"))
      return route.fulfill({ json: { attachments: [] } });
    if (
      url.pathname.endsWith("/documents/100") &&
      route.request().method() === "GET"
    )
      return route.fulfill({ json: { document: { id: 100, cc_emails: [] } } });
    if (url.pathname.endsWith("/documents/100/cc-emails"))
      return route.fulfill({ json: { document: { id: 100 } } });
    return route.fulfill({ json: [] });
  });

  await page.goto("/sign-requests/create?signRequestId=90");
  const wizardSteps = page.locator("main nav[aria-label] button");
  await expect(wizardSteps).toHaveCount(5);
  await expect(wizardSteps.nth(3)).toContainText("Đặt vị trí ký");
  await wizardSteps.nth(1).click();
  const stepName = page.locator('input[value="External signature"]');
  await expect(stepName).toBeVisible();
  await stepName.fill("External signature updated");
  await wizardSteps.nth(2).click();
  const actions = page.locator("form").getByRole("button", { name: /^(Quay lại|Lưu và đặt trường ký)$/ });
  await expect(actions).toHaveCount(2);
  await actions.filter({ hasText: "Lưu và đặt trường ký" }).click();

  await expect.poll(() => draftPayload).toBeTruthy();
  expect(draftPayload.signers).toEqual([
    expect.objectContaining({ id: 501, email: "partner@example.test" }),
  ]);
  expect(draftPayload.workflow_steps).toEqual([
    expect.objectContaining({
      step_name: "External signature updated",
      step_type: "EXTERNAL_SIGN",
      assignments: [
        expect.objectContaining({ assignment_type: "EXTERNAL_PLACEHOLDER" }),
      ],
    }),
  ]);
  await expect(page).toHaveURL(/\/sign-requests\/90\/editor$/, {
    timeout: 15_000,
  });
});
