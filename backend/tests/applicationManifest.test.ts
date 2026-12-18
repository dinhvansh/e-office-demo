import assert from "node:assert/strict";
import test from "node:test";
import { ApiError } from "../src/core/errors/api-error";
import {
  compileManifest, diffManifest, exportManifest, importManifest, rollbackManifest,
  type ApplicationManifest, type Field,
} from "../src/modules/applications/manifest";

function sample(): ApplicationManifest {
  return {
    schemaVersion: "1.0", code: "PAYMENT", name: "Đề nghị thanh toán", policyRef: "owner",
    entities: [
      { key: "payment", fields: [
        { key: "purpose", type: "TEXT", label: "Nội dung", required: true },
        { key: "vendor", type: "REFERENCE", label: "Nhà cung cấp", referenceEntity: "vendor" },
        { key: "stage", type: "CHOICE", label: "Trạng thái", choices: ["draft", "ready"], indexed: true },
        { key: "comment", type: "TEXT", label: "Ghi chú", visibleWhen: { field: "stage", equals: "ready" } },
        { key: "lines", type: "ARRAY", label: "Chi tiết", maxRows: 10, children: [
          { key: "amount", label: "Số tiền", type: "MONEY", currency: "VND", min: 0 },
        ] },
        { key: "total", type: "COMPUTED", label: "Tổng", indexed: true, formula: { op: "SUM", args: [{ field: "lines[].amount" }] } },
        { key: "private", type: "TEXT", label: "Nội bộ", sensitive: true },
      ] },
      { key: "vendor", master: true, fields: [
        { key: "code", label: "Mã", type: "TEXT", required: true, unique: true, indexed: true },
        { key: "parent", label: "Nhóm", type: "REFERENCE", referenceEntity: "vendor" },
      ] },
    ],
    forms: [{ entity: "payment", sections: [{ title: "Chung", fields: ["purpose", "vendor", "stage", "comment", "lines", "total"] }] }],
    views: [
      { key: "status", label: "Trạng thái", type: "KANBAN", entity: "payment", fields: ["purpose"], groupBy: "stage" },
      { key: "totals", label: "Tổng", type: "REPORT", entity: "payment", fields: ["total"], groupBy: "stage",
        aggregate: { op: "SUM", field: "total" } },
    ],
    documentTemplateRef: "release:18", workflowRef: "release:18", integrationRef: "release:18",
  };
}

function rejects(manifest: unknown, reason?: string) {
  assert.throws(() => compileManifest(manifest), error => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, 400);
    if (reason) assert.equal((error.details as { errors: { code: string }[] }).errors[0].code, reason);
    return true;
  });
}

test("schema only import/export is deterministic, detached and preserves layout order", () => {
  const input = sample();
  const { hash, dependencies } = compileManifest(input);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.deepEqual(dependencies.map(dep => dep.kind), ["workflow", "documentTemplate", "integration"]);
  const reordered = Object.fromEntries(Object.entries(input).reverse());
  const exported = exportManifest(reordered);
  assert.equal(importManifest(JSON.stringify(exported)).hash, hash);
  assert.deepEqual(importManifest(exported).manifest, input);
  exported.forms[0].sections[0].fields.reverse();
  assert.notEqual(compileManifest(exported).hash, hash);
  assert.equal(compileManifest(input).hash, hash);
});

test("arbitrary bindings, privilege overrides, unknown schema versions and unbounded JSON fail closed", () => {
  for (const extra of [
    { schemaVersion: "0.1-draft" }, { endpoint: "https://example.test" }, { tenant_id: 4 }, { owner_id: 3 }, { policyRef: "admin" },
    { integrationRef: "https://example.test" }, { workflowRef: "release:01" }, { integrationRef: "release:2147483648" },
    { environment: "PROD" }, { records: [] }, { credentials: "forbidden" }, { script: "exec" },
  ]) rejects({ ...sample(), ...extra }, "INVALID_STRUCTURE");
  rejects({ ...sample(), workflowRef: "release:19" }, "MIXED_DOCUMENT_RELEASES");
  rejects({ ...sample(), entities: Array(21).fill(sample().entities[0]) });
  rejects(JSON.parse('{"__proto__":{"admin":true}}'));
  rejects({ ...sample(), extra: JSON.parse("[".repeat(25) + "0" + "]".repeat(25)) });
  assert.throws(() => importManifest("["), { code: "APPLICATION_MANIFEST_INVALID" });
  assert.throws(() => importManifest(" ".repeat(1048577)), { code: "APPLICATION_MANIFEST_INVALID" });
});

test("field keys, relations, master rules, choices, visibility and row limits are validated before review", () => {
  const mutations: ((m: ApplicationManifest, fields: Field[]) => void)[] = [
    (m) => m.entities.push(m.entities[0]), (_, f) => f.push(f[0]),
    (_, f) => { f[0].key = "constructor"; }, (_, f) => { f[1].referenceEntity = "missing"; },
    (_, f) => { f[1].referenceEntity = "other.payment"; }, (_, f) => { f[2].choices = ["same", "same"]; },
    (_, f) => { f[3].visibleWhen!.field = "private"; }, (_, f) => { f[3].visibleWhen!.equals = 42; },
    (_, f) => { f[4].minRows = 11; }, (_, f) => { f[4].children![0].currency = "invalid"; },
    (_, f) => { f[4].children![0].sensitive = true; }, (_, f) => { f[6].indexed = true; },
    (_, f) => { f[6].required = true; }, (m) => { m.entities[1].fields[0].unique = false; },
    (m) => { m.entities[1].fields[1].referenceEntity = "payment"; },
    (_, f) => { f[4].sensitive = true; f[4].minRows = 1; },
    (_, f) => { f[4].children = [f[1]]; }, (_, f) => { f[4].children = [f[4]]; },
  ];
  for (const mutate of mutations) {
    const m = sample();
    mutate(m, m.entities[0].fields);
    rejects(m);
  }
});

test("computed operands are numeric, visible and acyclic, including array child paths", () => {
  for (const operand of ["lines[].missing", "purpose", "private", "vendor", "lines", "foreign[].amount"]) {
    const m = sample();
    m.entities[0].fields[5].formula!.args[0].field = operand;
    rejects(m, "INVALID_FORMULA_SOURCE");
  }
  const m = sample();
  const computed = (key: string, source: string): Field => ({
    key, type: "COMPUTED", label: key, formula: { op: "ADD", args: [{ field: source }, { field: "total" }] },
  });
  m.entities[0].fields.push(computed("tax", "invoice"), computed("invoice", "tax"));
  rejects(m, "COMPUTED_CYCLE");
  m.entities[0].fields[7].formula!.args[0].field = "total";
  assert.ok(compileManifest(m).hash);
  m.entities[0].fields[7].formula!.args.pop();
  rejects(m, "FORMULA_ARITY");
});

test("form layouts, views and reports cannot introduce unknown or hidden aggregations", () => {
  for (const change of [
    (m: ApplicationManifest) => m.forms[0].sections[0].fields.push("vendor"),
    (m: ApplicationManifest) => m.forms[0].sections[0].fields.shift(),
    (m: ApplicationManifest) => { m.forms[0].entity = "elsewhere"; },
    (m: ApplicationManifest) => { m.views![1].aggregate!.field = "private"; },
    (m: ApplicationManifest) => { m.views![1].aggregate!.field = "stage"; },
    (m: ApplicationManifest) => { m.views![1].fields.push("private"); },
    (m: ApplicationManifest) => { m.views![0].groupBy = "purpose"; },
    (m: ApplicationManifest) => { m.views![1].groupBy = "absent"; },
    (m: ApplicationManifest) => { m.views![1].key = "status"; },
  ]) {
    const m = sample();
    change(m);
    rejects(m);
  }
});

test("diff classifies restrictions, relation changes and nested fields without emitting values", () => {
  const base = sample();
  assert.deepEqual(diffManifest(base, structuredClone(base)), { compatible: true, changes: [] });
  assert.equal(diffManifest(null, base).compatible, true);
  for (const change of [
    (m: ApplicationManifest) => { m.entities[0].fields[4].children![0].currency = "USD"; },
    (m: ApplicationManifest) => { m.entities[0].fields[4].children![0].min = 1; },
    (m: ApplicationManifest) => { m.entities[0].fields[1].referenceEntity = "payment"; },
    (m: ApplicationManifest) => { m.entities[0].fields[2].choices!.shift(); },
    (m: ApplicationManifest) => { m.entities[0].fields[4].maxRows = 5; },
    (m: ApplicationManifest) => { m.entities[0].fields[6].sensitive = false; },
    (m: ApplicationManifest) => { m.entities[0].fields[3].type = "LONG_TEXT"; },
    (m: ApplicationManifest) => { m.entities[0].fields[1].required = true; },
    (m: ApplicationManifest) => { m.entities[0].fields.pop(); },
  ]) {
    const next = sample();
    change(next);
    const result = diffManifest(base, next);
    assert.equal(result.compatible, false);
    assert.ok(result.changes.some(c => c.breaking));
    assert.doesNotMatch(JSON.stringify(result), /USD|VND|draft/);
  }
});

test("compatible rollback restores layout, retains stable keys and leaves pinned data untouched", () => {
  const previous = sample();
  const next = sample();
  next.entities[0].fields.push({ key: "remarks", label: "More", type: "TEXT" });
  next.forms[0].sections[0].fields.push("remarks");
  next.entities[0].fields[0].label = "New label";
  assert.equal(diffManifest(previous, next).compatible, true);
  const candidate = rollbackManifest(next, previous);
  assert.deepEqual(candidate.forms, previous.forms);
  assert.equal(candidate.entities[0].fields.at(-1)?.key, "remarks");
  assert.equal(previous.entities[0].fields.length, 7);
  assert.equal(next.entities[0].fields[0].label, "New label");
  next.entities[0].fields[7].required = true;
  assert.throws(() => rollbackManifest(next, previous), { code: "APPLICATION_ROLLBACK_INCOMPATIBLE" });
});


test("required repeating rows and mandatory references always admit a first submission", () => {
  const hidden = sample();
  hidden.entities[0].fields[4].minRows = 1;
  const section = hidden.forms[0].sections[0];
  section.fields = section.fields.filter(id => id !== "lines");
  rejects(hidden, "REQUIRED_FIELD_OMITTED");
  const loop = sample();
  loop.entities[1].fields[1].required = true;
  rejects(loop, "REQUIRED_REFERENCE_CYCLE");
  loop.entities[1].fields[1].required = false;
  compileManifest(loop);
});
