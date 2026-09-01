import assert from "node:assert/strict";
import test from "node:test";
import { compileFormSchema } from "../src/modules/dynamicForms/formSchema.compiler";
import { evaluateForm } from "../src/modules/dynamicForms/formRuntime.engine";
import { compareReleaseCatalogs } from "../src/modules/dynamicForms/formInstance.service";

const definition = {
  version: 1 as const,
  sections: [{ id: "payment", title: "Payment", columns: 2 as const, fields: [
    { key: "payment.amount", label: "Amount", type: "MONEY", required: true, validation: { min: 0, scale: 2 } },
    { key: "payment.tax", label: "Tax", type: "MONEY", required: true, validation: { min: 0, scale: 2 } },
    { key: "payment.total", label: "Total", type: "COMPUTED", read_only: true, validation: { scale: 2, rounding: "HALF_UP" }, formula: { op: "ADD", args: [{ field: "payment.amount" }, { field: "payment.tax" }] } },
    { key: "payment.lines", label: "Lines", type: "ARRAY", required: true, min_rows: 1, max_rows: 3, children: [
      { key: "payment.lines[].description", label: "Description", type: "TEXT", required: true, validation: { max_length: 20 } },
      { key: "payment.lines[].amount", label: "Line amount", type: "MONEY", required: true, validation: { min: 0 } },
    ] },
    { key: "payment.line_total", label: "Line total", type: "COMPUTED", read_only: true, validation: { scale: 2 }, formula: { op: "SUM", args: [{ field: "payment.lines[].amount" }] } },
  ] }],
};

const compiled = compileFormSchema(definition).compiledSchema;

test("Form Runtime computes money with decimal arithmetic and repeating-row SUM", () => {
  const result = evaluateForm({ compiledSchema: compiled, userInput: { payment: { amount: 0.1, tax: 0.2, lines: [{ description: "A", amount: 1.1 }, { description: "B", amount: 2.2 }] } } });
  assert.equal(result.valid, true);
  assert.deepEqual(result.computed, { payment: { line_total: 3.3, total: 0.3 } });
});

test("Form Runtime reports typed validation issues without accepting computed client values", () => {
  const result = evaluateForm({ compiledSchema: compiled, userInput: { payment: { amount: -1, tax: "bad", total: 999, injected: "unsafe", lines: [{ description: "", amount: -2, injected: true }] }, unknown_root: true } });
  assert.equal(result.valid, false);
  const codes = result.issues.map((issue) => `${issue.field_key}:${issue.code}`);
  assert.ok(codes.includes("payment.amount:MIN"));
  assert.ok(codes.includes("payment.tax:TYPE"));
  assert.ok(codes.includes("payment.lines[].description:REQUIRED"));
  assert.ok(codes.includes("payment.lines[].amount:MIN"));
  assert.deepEqual(result.computed, { payment: { line_total: -2, total: null } });
  assert.deepEqual(result.userInput, { payment: { amount: -1, lines: [{ amount: -2, description: "" }], tax: "bad" } });
  assert.ok(codes.includes("payment.total:COMPUTED_VALUE_INVALID"));
});

test("Form Runtime excludes read-only and System fields from canonical User input", () => {
  const owned = compileFormSchema({ version: 1, sections: [{ id: "main", title: "Main", fields: [
    { key: "request.subject", label: "Subject", type: "TEXT" },
    { key: "request.server_value", label: "Server value", type: "TEXT", read_only: true },
    { key: "system.document_number", label: "Number", type: "SYSTEM", read_only: true },
  ] }] }).compiledSchema;
  const result = evaluateForm({ compiledSchema: owned, userInput: { request: { subject: "Allowed", server_value: "forged" }, system: { document_number: "forged" } } });
  assert.deepEqual(result.userInput, { request: { subject: "Allowed" } });
});

test("Form Runtime reports division by zero deterministically", () => {
  const division = compileFormSchema({ version: 1, sections: [{ id: "main", title: "Main", fields: [
    { key: "input.amount", label: "Amount", type: "NUMBER" },
    { key: "result.value", label: "Value", type: "COMPUTED", formula: { op: "DIVIDE", args: [{ field: "input.amount" }, { value: 0 }] } },
  ] }] }).compiledSchema;
  const result = evaluateForm({ compiledSchema: division, userInput: { input: { amount: 1 } } });
  assert.equal(result.valid, false);
  assert.deepEqual(result.computed, { result: { value: null } });
  assert.ok(result.issues.some((issue) => issue.code === "COMPUTED_DIVISION_BY_ZERO"));
});

test("Release migration preview reports added, required and dropped stable fields", () => {
  const source = compileFormSchema({ version: 1, sections: [{ id: "main", title: "Main", fields: [
    { key: "request.keep", label: "Keep", type: "TEXT" },
    { key: "request.remove", label: "Remove", type: "TEXT" },
  ] }] }).compiledSchema;
  const target = compileFormSchema({ version: 1, sections: [{ id: "main", title: "Main", fields: [
    { key: "request.keep", label: "Keep", type: "TEXT" },
    { key: "request.required", label: "Required", type: "TEXT", required: true },
  ] }] }).compiledSchema;
  const comparison = compareReleaseCatalogs(source, target);
  assert.deepEqual(comparison.dropped_field_keys, ["request.remove"]);
  assert.deepEqual(comparison.added_field_keys, ["request.required"]);
  assert.deepEqual(comparison.added_required_field_keys, ["request.required"]);
});
