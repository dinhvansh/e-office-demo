import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("background Agent activation is a separate session-reference exchange", () => {
  const routes = fs.readFileSync(path.join(process.cwd(), "src/modules/signRequests/usbTokenAgent.routes.ts"), "utf8");
  const controller = fs.readFileSync(path.join(process.cwd(), "src/modules/signRequests/usbTokenAgent.controller.ts"), "utf8");
  assert.match(routes, /:sessionId\/activate-background/);
  const method = controller.slice(controller.indexOf("activateBackground ="), controller.indexOf("private async session"));
  assert.match(method, /status: "issued"/);
  assert.match(method, /activated_at: null/);
  assert.match(method, /expires_at: \{ gt: now \}/);
  assert.match(method, /agent_token_expires_at/);
  assert.match(method, /activation_token_hash: sha256\(crypto\.randomBytes\(32\)\)/);
  assert.doesNotMatch(method, /req\.body|activation_token:\s*req|tenant_id:\s*req|user_id:\s*req/);
});
