import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const backendRoot = path.resolve(__dirname, "..", "..");
const route = fs.readFileSync(path.join(backendRoot, "src/modules/dynamicForms/dynamicFormCapabilities.routes.ts"), "utf8");
const adminRoutes = fs.readFileSync(path.join(backendRoot, "src/modules/dynamicForms/dynamicFormsAdmin.routes.ts"), "utf8");
const env = fs.readFileSync(path.join(backendRoot, "src/config/env.ts"), "utf8");

test("Dynamic Form capability contract is authenticated and every feature defaults off", () => {
  assert.match(route, /use\(authGuard\)/);
  for (const name of ["DYNAMIC_FORMS_ENABLED", "DOCX_TEMPLATE_ENABLED", "FORM_WORKFLOW_CONDITIONS_ENABLED", "ERP_INTEGRATION_ENABLED"]) {
    assert.match(env, new RegExp(`${name}:[\\s\\S]{0,80}default\\(\"false\"\\)`));
    if (name !== "DYNAMIC_FORMS_ENABLED") assert.match(route, new RegExp(`env\\.${name} === \"true\"`));
  }
});

test("Disabled capabilities are enforced at server route boundaries, not only hidden in UI", () => {
  assert.match(adminRoutes, /import \{ requireDynamicFormsEnabled \} from "\.\/dynamicFormFeature.service"/);
  assert.match(adminRoutes, /DOCX_TEMPLATE_DISABLED/);
  assert.match(adminRoutes, /FORM_WORKFLOW_PLAN_DISABLED/);
  assert.doesNotMatch(adminRoutes, /documentTypeConfigurationRouter\.use\(requireDynamicFormsEnabled\)/);
  assert.match(adminRoutes, /documentTypeConfigurationRouter\.get\("\/:id\/configuration", requireDynamicFormsEnabled/);
  assert.match(adminRoutes, /formInstancesRouter\.use\(requireDynamicFormsEnabled\)/);
  assert.match(adminRoutes, /documentTemplateVersionsRouter\.use\(requireDynamicFormsEnabled, requireDocxEnabled\)/);
  assert.match(adminRoutes, /formWorkflowPlanVersionsRouter\.use\(requireDynamicFormsEnabled, requireConditionsEnabled\)/);
});
