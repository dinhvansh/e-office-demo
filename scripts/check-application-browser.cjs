// Local cross-layer rehearsal. Intercept requests in Chrome, never register a server route.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createRequire } = require("node:module");
const { resolve } = require("node:path");
const { chromium, expect } = createRequire(resolve(__dirname, "../frontend/package.json"))("@playwright/test");
const domain = name => require("../backend/.test-dist/src/modules/applications/" + name);
const { initializeApp, actorFor, assignRole, workspace, summary } = domain("catalog");
const { reviewDraft, publishDraft, makeDraft } = domain("lifecycle");
const { createRecord, listRecords, getRecord } = domain("record.service");
const { RecordFixture } = require("../backend/.test-dist/tests/helpers/applicationRecordFixture");
const repository = new RecordFixture();
const base = new URL(process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3211");
assert.ok(["localhost", "127.0.0.1"].includes(base.hostname));
const subject = userId => ({ userId, tenantId: 1, session: true, active: true, tenantOwner: userId === 1 });
const members = [];
let app, ctx, failure;

async function reply(userId, req) {
  const path = new URL(req.url()).pathname.slice("/api/v1".length);
  if (path === "/roles/my-permissions") return [{ resource: "documents", action: "read" }];
  if (!path.startsWith("/applications")) return [];
  const body = req.postDataJSON();
  const person = subject(userId);
  if (path === "/applications" && req.method() === "POST") {
    assert.ok(!app);
    const created = initializeApp(person, body);
    app = created.app;
    members.push(created.owner);
    const owner = actorFor(person, app, created.owner);
    for (const [id, role] of [[2, "REVIEWER"], [3, "PUBLISHER"], [4, "USER"]]) {
      members.push(assignRole(app, owner, subject(id), role).member);
    }
    return summary(app, owner);
  }
  const actor = app && actorFor(person, app, members.find(m => m.user_id === userId));
  if (path === "/applications") return { apps: app ? [summary(app, actor)] : [], canCreate: person.tenantOwner };
  const root = "/applications/" + app.scope.appId + "/" + app.scope.environment;
  assert.ok(path.startsWith(root));
  const suffix = path.slice(root.length);
  if (!suffix) return workspace(app, actor, app.active ? [app.active] : [], members);
  if (suffix === "/draft") {
    app.draft = makeDraft(app, actor, body.lock_version, body.manifest);
    app.revision = app.draft.lock_version;
  } else if (suffix === "/review") {
    app.draft = reviewDraft(app, actor, body);
  } else if (suffix === "/publish") {
    const release = publishDraft(app, actor, body, members.find(m => m.user_id === app.draft.reviewer_id));
    app.active = { ...release, id: randomUUID(), created_at: new Date() };
    app.draft = null;
  } else if (suffix.startsWith("/records/requests")) {
    if (!ctx) {
      ctx = { ...app.scope, ...actor, repository, releaseId: app.active.id, manifest: app.active.manifest };
      repository.register(ctx);
    }
    assert.equal(ctx.userId, userId);
    if (req.method() === "POST") return repository.transaction(() => createRecord(ctx, "requests", body.values));
    if (suffix === "/records/requests") return listRecords(ctx, "requests");
    return getRecord(ctx, "requests", suffix.split("/").pop());
  } else throw new Error("Unexpected path " + suffix);
  return {};
}

async function run() {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL || undefined });
  try {
    for (const userId of [1, 2, 3, 4]) {
      const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
      page.setDefaultTimeout(15000);
      await page.addInitScript(id => localStorage.setItem("esign.auth", JSON.stringify({
        tokens: { accessToken: "fixture" }, user: { id, role: "user", email: "qa@example.test", full_name: "QA " + id },
        tenant: { id: 1, name: "Demo" }, permissions: ["documents:read"],
      })), userId);
      await page.route("**/api/v1/**", async route => {
        try {
          const data = await reply(userId, route.request());
          await route.fulfill({ json: { success: true, data } });
        } catch (e) {
          failure ??= e;
          await route.fulfill({ status: 400, json: { success: false } });
        }
      });
      await page.goto(new URL("/applications", base).href);
      const button = name => page.getByRole("button", { name, exact: true });
      if (userId === 1) {
        await button("Tạo ứng dụng").click();
        await page.getByRole("dialog").getByRole("button", { name: /Đề nghị thanh toán/ }).click();
        await button("Tạo bản nháp").click();
        await button("Đưa lên Hình thức").click();
        await button("Lưu bản nháp").click();
        await expect(page.getByText("Bản nháp 2 · Chờ kiểm tra")).toBeVisible();
      } else {
        await button("Mở Đề nghị thanh toán · Phát triển").click();
        if (userId < 4) {
          const name = userId === 2 ? "Xác nhận kiểm tra" : "Xuất bản";
          await button(name).click();
          await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
          await expect.poll(() => userId === 2 ? app.draft.reviewer_id : app.active?.published_by).toBe(userId);
        } else {
          await button("Tạo hồ sơ").click();
          await page.getByLabel("Người nhận").fill("Công ty mẫu");
          await button("Thêm dòng").click();
          await page.getByLabel("Khoản chi").fill("Vé");
          await page.getByLabel("Thành tiền").fill("123.45");
          await button("Lưu hồ sơ").click();
          await expect(page.getByRole("button", { name: /Công ty mẫu/ })).toBeVisible();
          const result = await listRecords(ctx, "requests");
          assert.equal(result.total, 1);
          assert.equal(result.items[0].values.total, "123.45");
          assert.equal(result.items[0].release_id, app.active.id);
        }
      }
      await page.close();
      if (failure) throw failure;
      console.log("PASS browser actor", userId);
    }
  } finally { await browser.close(); }
}
run().catch(error => { console.error(failure || error); process.exitCode = 1; });
