import assert from "node:assert/strict";
import test from "node:test";
import { compileFormSchema } from "../src/modules/dynamicForms/formSchema.compiler";

const base = {
  version: 1 as const,
  sections: [{
    id: "payment",
    title: "Đề nghị thanh toán",
    columns: 2 as const,
    fields: [
      { key: "payment.amount", label: "Số tiền", type: "MONEY", required: true, validation: { min: 0, scale: 0, rounding: "HALF_UP" } },
      { key: "payment.exchange_rate", label: "Tỷ giá", type: "NUMBER", required: true, validation: { min: 0, scale: 6 } },
      { key: "payment.amount_vnd", label: "Quy đổi", type: "COMPUTED", read_only: true, formula: { op: "MULTIPLY", args: [{ field: "payment.amount" }, { field: "payment.exchange_rate" }] } },
      { key: "payment.total", label: "Tổng", type: "COMPUTED", read_only: true, formula: { op: "ADD", args: [{ field: "payment.amount_vnd" }, { value: 0 }] } },
      { key: "payment.lines", label: "Chi tiết", type: "ARRAY", min_rows: 1, max_rows: 20, children: [
        { key: "payment.lines[].description", label: "Diễn giải", type: "TEXT", required: true },
      ] },
    ],
  }],
};

test("Form compiler produces deterministic field catalog and dependency order", () => {
  const first = compileFormSchema(base);
  const second = compileFormSchema(JSON.parse(JSON.stringify(base)));
  assert.equal(first.compiledHash, second.compiledHash);
  const compiled = first.compiledSchema as { computed_order: string[]; field_catalog: Array<{ key: string }> };
  assert.deepEqual(compiled.computed_order, ["payment.amount_vnd", "payment.total"]);
  assert.deepEqual(compiled.field_catalog.map((item) => item.key), [
    "payment.amount", "payment.exchange_rate", "payment.amount_vnd", "payment.total", "payment.lines", "payment.lines[].description",
  ]);
});

test("Form compiler rejects cycles and unknown dependencies", () => {
  const cyclic = structuredClone(base);
  cyclic.sections[0].fields = [
    { key: "payment.a", label: "A", type: "COMPUTED", read_only: true, formula: { op: "ADD", args: [{ field: "payment.b" }] } },
    { key: "payment.b", label: "B", type: "COMPUTED", read_only: true, formula: { op: "ADD", args: [{ field: "payment.a" }] } },
  ] as typeof cyclic.sections[0]["fields"];
  assert.throws(() => compileFormSchema(cyclic), (error: unknown) => {
    const details = (error as { details?: { errors?: Array<{ code: string }> } }).details;
    return details?.errors?.some((item) => item.code === "COMPUTED_CYCLE") === true;
  });

  const unknown = structuredClone(base);
  const computed = unknown.sections[0].fields.find((item) => item.key === "payment.total")!;
  computed.formula = { op: "ADD", args: [{ field: "payment.missing" }] };
  assert.throws(() => compileFormSchema(unknown), (error: unknown) => {
    const details = (error as { details?: { errors?: Array<{ code: string }> } }).details;
    return details?.errors?.some((item) => item.code === "UNKNOWN_FIELD_DEPENDENCY") === true;
  });
});

test("Form compiler enforces one-level Array keys and typed field requirements", () => {
  const invalid = structuredClone(base);
  const array = invalid.sections[0].fields.find((item) => item.type === "ARRAY")!;
  array.children = [{ key: "wrong.description", label: "Wrong", type: "TEXT", required: true }];
  invalid.sections[0].fields.push({ key: "payment.vendor", label: "Vendor", type: "REFERENCE", required: true } as typeof invalid.sections[0]["fields"][number]);
  assert.throws(() => compileFormSchema(invalid), (error: unknown) => {
    const codes = (error as { details?: { errors?: Array<{ code: string }> } }).details?.errors?.map((item) => item.code) ?? [];
    return codes.includes("ARRAY_CHILD_KEY_INVALID") && codes.includes("REFERENCE_SOURCE_REQUIRED");
  });
});

test("Form compiler blocks Template-first fields until Admin review", () => {
  const unreviewed = structuredClone(base);
  Object.assign(unreviewed.sections[0].fields[0], { review_status: "NEEDS_REVIEW" as const });
  assert.throws(() => compileFormSchema(unreviewed), (error: unknown) => {
    const codes = (error as { details?: { errors?: Array<{ code: string }> } }).details?.errors?.map((item) => item.code) ?? [];
    return codes.includes("FIELD_REVIEW_REQUIRED");
  });

  const reviewed = structuredClone(base);
  Object.assign(reviewed.sections[0].fields[0], { review_status: "REVIEWED" as const });
  assert.doesNotThrow(() => compileFormSchema(reviewed));
});

test("Form compiler preserves reference source and semantic type in the stable field catalog", () => {
  const referenced = structuredClone(base);
  referenced.sections[0].fields.push({ key: "payment.vendor", label: "Vendor", type: "REFERENCE", required: true, read_only: false, sensitive: false, width: "FULL", reference_source: "ERP_VENDOR", semantic_type: "ERP_VENDOR_CODE" } as never);
  const compiled = compileFormSchema(referenced).compiledSchema as { field_catalog: Array<{ key: string; reference_source?: string; semantic_type?: string }> };
  const field = compiled.field_catalog.find((item) => item.key === "payment.vendor");
  assert.deepEqual(field, { key: "payment.vendor", type: "REFERENCE", sensitive: false, read_only: false, reference_source: "ERP_VENDOR", semantic_type: "ERP_VENDOR_CODE" });
});
