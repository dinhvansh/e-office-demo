import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("external signing links remain manager-only, tenant-scoped and task-active", () => {
  const service = fs.readFileSync(path.join(process.cwd(), "src/modules/signRequests/signRequests.service.ts"), "utf8");
  const routes = fs.readFileSync(path.join(process.cwd(), "src/modules/signRequests/signRequests.routes.ts"), "utf8");
  const controller = fs.readFileSync(path.join(process.cwd(), "src/modules/signRequests/signRequests.controller.ts"), "utf8");

  assert.match(service, /ensureCanManageSignRequest\(signRequestId, tenantId, userId\)/);
  assert.match(service, /sign_request: \{ tenant_id: tenantId \}/);
  assert.match(service, /signer\.workflow_task\?\.status !== "ACTIVE"/);
  assert.match(service, /\["pending", "otp_sent"\]/);
  assert.ok(routes.includes("/:id/signers/:signerId/sign-link"));
  assert.ok(routes.includes("/:id/signers/:signerId/resend-invite"));
  assert.match(service, /outboxDeliveryService\.enqueueEmail\(tx/);
  assert.match(service, /SIGNER_INVITE_COOLDOWN/);
  assert.doesNotMatch(controller.slice(controller.indexOf("getById ="), controller.indexOf("listComments =")), /signing_token|otp|signature_data/);
});
