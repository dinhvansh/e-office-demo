// Run after backend test compilation. Import the same starter factory that the browser uses.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { resolve } = require("node:path");
const { createRequire } = require("node:module");
const fromBackend = createRequire(resolve(__dirname, "../backend/package.json"));
fromBackend("ts-node").register({
  transpileOnly: true, skipProject: true, compilerOptions: { module: "commonjs", target: "es2022", moduleResolution: "node" },
});
const { starter, starters } = require("../frontend/features/applications/model/templates.ts");
const { writable, moveField } = require("../frontend/features/applications/model/layout.ts");
const { makeDraft, reviewDraft, publishDraft } = fromBackend("./.test-dist/src/modules/applications/lifecycle");
const { createRecord, getRecord, updateRecord, listRecords, previewRecord } = fromBackend("./.test-dist/src/modules/applications/record.service");
const { RecordFixture } = fromBackend("./.test-dist/tests/helpers/applicationRecordFixture");
const { exportManifest, importManifest } = fromBackend("./.test-dist/src/modules/applications/manifest");
const samples = {
  PAYMENT: { vendor: "Ví dụ", method: "Tiền mặt", bank: "Hidden" },
  TRAVEL: { destination: "Huế", start: "2026-12-17", end: "2026-12-18" },
  PURCHASE: { supplier: "Demo", budget: "5000000" },
};

async function exercise(template) {
  const repository = new RecordFixture();
  const scope = { tenantId: 1, appId: randomUUID(), environment: "TEST", code: template.code };
  const state = { scope, ownerId: 1, revision: 0, active: null, draft: null };
  const source = starter(template.code, template.name, template);
  const layout = source.forms[0];
  const first = layout.sections[0].fields[0];
  layout.sections = moveField(layout.sections, first, 0, 1);
  const cloned = importManifest(JSON.stringify(exportManifest(source))).manifest;
  assert.equal(cloned.forms[0].sections[0].fields[1], first);
  state.draft = makeDraft(state, { role: "OWNER", userId: 1 }, 0, cloned);
  state.revision = state.draft.lock_version;
  state.draft = reviewDraft(state, { role: "REVIEWER", userId: 2 }, state.draft);
  const release = publishDraft(state, { role: "PUBLISHER", userId: 3 }, state.draft, { user_id: 2, role: "REVIEWER" });
  assert.equal(release.version, 1);
  const ctx = { ...scope, userId: 4, role: "USER", manifest: release.manifest, releaseId: randomUUID(), repository };
  repository.register(ctx);
  const entity = release.manifest.entities[0];
  const itemKey = template.code === "PURCHASE" ? "item" : "expense";
  const input = writable(entity, { ...samples[template.code], total: "99999",
    lines: [{ [itemKey]: "A", amount: "1000000.1" }, { [itemKey]: "B", amount: "0.2" }] });
  assert.ok(!("bank" in input) && !("total" in input));
  const preview = previewRecord(release.manifest, entity.key, input);
  assert.equal(preview.values.total, "1000000.3");
  assert.equal((await listRecords(ctx, entity.key, {})).total, 0);
  const record = await repository.transaction(() => createRecord(ctx, entity.key, input));
  assert.deepEqual(record.values, preview.values);
  const updated = await repository.transaction(() => updateRecord(ctx, entity.key, record.id, record.row_version,
    { lines: [{ [itemKey]: "C", amount: "3.50" }] }));
  assert.equal(updated.values.total, "3.5");
  assert.equal((await getRecord(ctx, entity.key, record.id)).release_id, ctx.releaseId);
  for (const patch of [{ tenantId: 2 }, { environment: "PROD" }, { userId: 5 }, { appId: randomUUID() }]) {
    const other = { ...ctx, ...patch };
    assert.equal((await listRecords(other, entity.key, {})).total, 0);
    await assert.rejects(getRecord(other, entity.key, record.id), { code: "APP_RECORD_NOT_FOUND" });
  }
  console.log("PASS", template.code, "layout, roundtrip, review, release, preview, CRUD, isolation (memory fixture)");
}

(async () => {
  for (const code of Object.keys(samples)) await exercise(starters.find(t => t.code === code));
})().catch(error => { console.error(error); process.exitCode = 1; });
