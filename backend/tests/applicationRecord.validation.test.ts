import assert from "node:assert/strict";
import test from "node:test";
import type { ApplicationManifest, Entity } from "../src/modules/applications/manifest";
import { parseField, previewRecord, validateRecord } from "../src/modules/applications/record.validation";

const entity: Entity = { key: "purchase", fields: [
  { key: "name", label: "Name", type: "TEXT", required: true },
  { key: "reason", label: "Reason", type: "TEXT", visibleWhen: { field: "urgent", equals: true }, required: true },
  { key: "urgent", label: "Urgent", type: "BOOLEAN" },
  { key: "private", label: "Private", type: "TEXT", sensitive: true },
  { key: "rate", label: "Rate", type: "DECIMAL", min: 0, max: 1 },
  { key: "tax", label: "Tax", type: "COMPUTED", formula: { op: "MULTIPLY", args: [{ field: "rate" }, { field: "total" }] } },
  { key: "total", label: "Total", type: "COMPUTED", formula: { op: "SUM", args: [{ field: "lines[].amount" }] } },
  { key: "lines", label: "Lines", type: "ARRAY", minRows: 1, maxRows: 2,
    children: [{ key: "amount", type: "MONEY", currency: "VND", label: "Amount", min: 0, required: true }] },
] };
const manifest: ApplicationManifest = { code: "BUY", schemaVersion: "1.0", name: "Buy", entities: [entity], policyRef: "owner", forms: [] };
const valid = { name: "  Purchase ", rate: "0.100000", lines: [{ amount: "0.1" }, { amount: "0.2" }] };
const invalid = { code: "APPLICATION_RECORD_INVALID" };

test("canonical decimal arithmetic and repeating rows never pass through Number", () => {
  assert.deepEqual(previewRecord(manifest, "purchase", valid).values,
    { ...valid, name: "Purchase", rate: "0.1", total: "0.3", tax: "0.03" });
  const large = validateRecord(entity, { ...valid, lines: [{ amount: "99999999999999999999.01" }, { amount: "0.01" }] });
  assert.equal(large.computed.total, "99999999999999999999.02");
  assert.equal(large.computed.tax, "9999999999999999999.902");
});

test("updates clear hidden values, remove optional cells and recompute totals", () => {
  const first = validateRecord(entity, { ...valid, urgent: true, reason: "Now" });
  const next = validateRecord(entity, { urgent: false, lines: [{ amount: "42" }], rate: null }, first.input);
  assert.equal(next.input.reason, undefined);
  assert.equal(next.input.rate, undefined);
  assert.equal(next.computed.total, "42");
  assert.equal(next.computed.tax, null);
  for (const extra of [{ urgent: true }, { urgent: false, reason: "hidden" }, { name: "  " }, { lines: [] },
    { rate: "1.1" }, { rate: 0.1 }, { rate: "1e-3" }, { lines: [{ amount: "1.0000001" }] },
    { lines: [{ amount: "-0.01" }] }, { lines: [{ amount: "1" }, { amount: "1" }, { amount: "1" }] }]) {
    assert.throws(() => validateRecord(entity, { ...valid, ...extra }), invalid);
  }
});

test("field assignment blocks unknown, protected, control and nested payloads", () => {
  for (const extra of [{ private: "12" }, { total: 7 }, { owner_id: 1 }, { state: "ARCHIVED" },
    { lines: [{ amount: "1", injected: true }] }, { tenant_id: 2 }]) {
    assert.throws(() => previewRecord(manifest, "purchase", { ...valid, ...extra }), { code: "APPLICATION_FIELD_FORBIDDEN" });
  }
  assert.throws(() => validateRecord(entity, JSON.parse('{"__proto__":{"admin":true}}')), { code: "FORM_DATA_FORBIDDEN_KEY" });
  assert.throws(() => previewRecord(manifest, "unknown", valid), { code: "APPLICATION_ENTITY_NOT_FOUND" });
});

test("reject dates that roll over, invalid references, duplicate choices and unsafe integers", () => {
  const field = { key: "sample", label: "Sample" };
  for (const [type, value] of [["DATE", "2025-02-29"], ["DATE", "2024-04-31"], ["DATETIME", "2023-02-29T12:20:02Z"],
    ["DATETIME", "2024-01-01T15:50:20+02:00"], ["INTEGER", Number.MAX_SAFE_INTEGER + 1],
    ["REFERENCE", "../../1"], ["MULTI_CHOICE", ["x", "x"]], ["CHOICE", "y"], ["BOOLEAN", "false"]] as const) {
    assert.throws(() => parseField({ ...field, type, choices: ["x"] }, value), invalid);
  }
  assert.equal(parseField({ ...field, type: "DATE" }, "2024-02-29"), "2024-02-29");
  assert.equal(parseField({ ...field, type: "DATETIME" }, "2024-02-29T12:00:00Z"), "2024-02-29T12:00:00.000Z");
});

test("division rejects zero, rounds half-even and rejects oversized projections", () => {
  const numbers: Entity = { key: "math", fields: [
    { key: "a", label: "A", type: "DECIMAL" }, { key: "b", label: "B", type: "DECIMAL" },
    { key: "c", label: "C", type: "COMPUTED", formula: { op: "DIVIDE", args: [{ field: "a" }, { field: "b" }] } },
  ] };
  assert.throws(() => validateRecord(numbers, { a: "1", b: "0" }), invalid);
  assert.equal(validateRecord(numbers, { a: "1", b: "128" }).computed.c, "0.007812");
  assert.throws(() => validateRecord(numbers, { a: "99999999999999999999999999", b: "0.1" }), invalid);
});
