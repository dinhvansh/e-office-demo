import assert from "node:assert/strict";
import test from "node:test";
import { resolve } from "node:path";
import PizZip from "pizzip";
import { inspectDocx, validatePlaceholderBindings } from "../src/modules/dynamicForms/docxSecurity";
import { mergeDocx, templateData } from "../src/modules/dynamicForms/documentGeneration.worker";
import payment from "../examples/golden-paths/payment_request.json";
import travel from "../examples/golden-paths/travel_expense.json";
import purchase from "../examples/golden-paths/purchase_request.json";
import { compileFormSchema } from "../src/modules/dynamicForms/formSchema.compiler";
import { attachmentIssues, evaluateForm } from "../src/modules/dynamicForms/formRuntime.engine";
import { compileFormWorkflowPlan, type CompiledPlanAction } from "../src/modules/dynamicForms/formWorkflowPlan.compiler";
import { resolvePlanActions } from "../src/modules/dynamicForms/formWorkflowPlan.service";
import { compileIntegrationMapping, parseExternalReferences, renderIntegrationRequest, validateReleaseSources } from "../src/modules/dynamicForms/integrationMapping.compiler";

type Template = typeof payment | typeof travel | typeof purchase;
type Catalog = { field_catalog: { key: string; type: string }[] };

function compile(template: Template) {
  const { compiledSchema } = compileFormSchema(template.form);
  const baseBlocks = template.blocks.map((name, i) => ({
    id: i + 1, name, completion_mode: "ALL", minimum_required: null,
    steps: [{ id: i + 1, completion_mode: "ALL", minimum_required: null, assignments: [{}] }],
  }));
  const { field_catalog: fieldCatalog } = compiledSchema as Catalog;
  const plan = compileFormWorkflowPlan({ definition: template.plan, baseBlocks, fieldCatalog });
  const { actions } = plan.compiledPlan as unknown as { actions: CompiledPlanAction[] };
  const evaluate = (userInput: unknown) => evaluateForm({ compiledSchema, userInput });
  const submit = (userInput: unknown) => {
    const result = evaluate(userInput);
    assert.deepEqual(result.issues, []);
    const form = { user_input: result.userInput, computed: result.computed, references: {}, system_context: {} };
    return { form, route: resolvePlanActions(actions, form).blockIds };
  };
  return { compiledSchema, evaluate, submit, baseBlocks };
}

test("GP-01 routes by the server total with a strict VND threshold, even with forged totals", () => {
  const { submit, evaluate } = compile(payment);
  const input = (amount: number) => ({ payment: { ...payment.sample.payment, total: 1, lines: [{ description: "A", amount }] } });
  assert.deepEqual(submit(payment.sample).route, [1, 2]);
  assert.deepEqual(submit(input(100_000_000)).route, [1, 2]);
  const high = submit(input(100_000_001));
  assert.deepEqual(high.route, [1, 2, 3]);
  assert.deepEqual(high.form.computed, { payment: { total: 100_000_001 } });
  assert.ok(evaluate(input(-1)).issues.some(issue => issue.code === "MIN" && issue.row_index === 0));
  assert.ok(evaluate({ payment: { lines: [] } }).issues.some(issue => issue.code === "MIN_ROWS"));
  assert.ok(evaluate({ payment: { ...payment.sample.payment, vendor: "UNKNOWN" } }).issues.some(issue => issue.code === "OPTION"));
});

test("GP-01 untyped computed results cannot become numeric routing operands", () => {
  const { baseBlocks } = compile(payment);
  for (const formula of [{ value: "100" }, { op: "AND", args: [{ value: true }, { value: true }] }]) {
    const form = { version: 1, sections: [{ id: "p", title: "Test", fields: [{ key: "payment.total", type: "COMPUTED", label: "Total", formula }] }] };
    const { field_catalog: fieldCatalog } = compileFormSchema(form).compiledSchema as Catalog;
    assert.throws(() => compileFormWorkflowPlan({ definition: payment.plan, baseBlocks, fieldCatalog }), { code: "FORM_WORKFLOW_PLAN_INVALID" });
  }
});

test("GP-01 and GP-02 require staged evidence, including for a forged client file label", () => {
  for (const template of [payment, travel]) {
    const { compiledSchema } = compile(template);
    assert.equal(attachmentIssues(compiledSchema, [])[0].code, "ATTACHMENT_REQUIRED");
    assert.equal(attachmentIssues(compiledSchema, [{ field_key: "other" }]).length, 1);
    assert.deepEqual(attachmentIssues(compiledSchema, [{ field_key: null }]), []);
  }
  const multiple = compileFormSchema({ version: 1, sections: [{ id: "p", title: "Files", fields: ["invoice", "order"].map(key => ({ key, label: key, type: "FILE", required: true })) }] }).compiledSchema;
  assert.deepEqual(attachmentIssues(multiple, [{ field_key: null }, { field_key: "invoice" }]).map(item => item.field_key), ["order"]);
});

test("GP-02 one currency per trip, decimal expense sum, valid calendar and Finance review", () => {
  const { submit, evaluate } = compile(travel);
  const { trip } = travel.sample;
  const result = submit(travel.sample);
  assert.deepEqual(result.route, [1, 2]);
  assert.deepEqual(result.form.computed, { trip: { duration: 3, total: 45.1 } });
  assert.ok(evaluate({ trip: { ...trip, start: "2026-01-12" } }).issues.some(issue => issue.field_key === "trip.duration" && issue.code === "MIN"));
  for (const end of ["2026-02-30", "invalid"]) {
    assert.ok(evaluate({ trip: { ...trip, end } }).issues.some(issue => issue.field_key === "trip.end" && issue.code === "TYPE"));
  }
  assert.ok(evaluate({ trip: { ...trip, currency: "UNKNOWN" } }).issues.some(issue => issue.code === "OPTION"));
});

test("GP-03 validates quantities, routes by budget and emits only mapped sandbox purchase data", () => {
  const { submit, evaluate, compiledSchema } = compile(purchase);
  const input = (quantity: number, amount: number) => ({ purchase: { ...purchase.sample.purchase, lines: [{ item: "INK", quantity, amount }] } });
  for (const qty of [0, -1])
    assert.ok(evaluate(input(qty, 10)).issues.some(issue => issue.field_key === "purchase.lines[].quantity" && issue.code === "MIN"));
  assert.deepEqual(submit(input(1, 50_000_000)).route, [1, 2]);
  const { form, route } = submit(input(1, 50_000_001));
  assert.deepEqual(route, [1, 2, 3]);
  const { references } = compileIntegrationMapping(purchase.mapping);
  const { field_catalog } = compiledSchema as Catalog;
  validateReleaseSources(purchase.mapping.requestMapping, field_catalog, references);
  const request = renderIntegrationRequest(purchase.mapping.requestMapping.create, { form, system: {}, externalReferences: {} });
  assert.deepEqual(request, { vendor: "DEMO_B", budget: "DEMO_2026", items: [{ item: "INK", quantity: 1, amount: 50_000_001 }], total: 50_000_001 });
  assert.throws(() => parseExternalReferences({}, references), { code: "INTEGRATION_REQUIRED_REFERENCE_MISSING" });
  const [reference] = parseExternalReferences({ id: "DEMO-PO-7" }, references);
  assert.equal(reference.value, "DEMO-PO-7");
  assert.equal(reference.canonical_target, "external_document_id");
});

test("Every GP document passes DOCX inspection, binds to its own catalog and renders both rows", async () => {
  const { templateDocx } = require(resolve("examples/golden-paths/docx.cjs"));
  for (const template of [payment, travel, purchase]) {
    const { compiledSchema, submit } = compile(template);
    const docx = templateDocx(template);
    const { placeholderManifest } = await inspectDocx(docx);
    const { field_catalog } = compiledSchema as Catalog;
    validatePlaceholderBindings(placeholderManifest, field_catalog);
    const { form } = submit(template.sample);
    const merged = mergeDocx(docx, templateData(form));
    const xml = new PizZip(merged).file("word/document.xml")!.asText();
    assert.doesNotMatch(xml, /\{\{|\}\}/);
    assert.ok(xml.includes(template.name));
    const root = Object.values(template.sample)[0];
    for (const row of root.lines) assert.ok(xml.includes(String(row.amount)));
    assert.equal(xml.match(/Thành tiền/g)?.length, 2);
  }
});

test("LibreOffice produces a readable PDF with the correct title, rows and total for all three requests", {
  skip: process.env.RUN_DOCX_CONVERSION !== "1",
}, async () => {
  const { execFileSync } = await import("node:child_process");
  const { PDFDocument } = await import("pdf-lib");
  const { localConversion } = await import("../src/modules/dynamicForms/converter");
  const { templateDocx } = require(resolve("examples/golden-paths/docx.cjs"));
  const compact = (value: string) => value.normalize("NFC").replace(/\s/g, "");
  for (const [template, total] of [[payment, "15000000"], [travel, "45.1"], [purchase, "1400000"]] as const) {
    const { form } = compile(template).submit(template.sample);
    const rendered = mergeDocx(templateDocx(template), templateData(form));
    const pdf = await localConversion(rendered, "libreoffice");
    assert.equal((await PDFDocument.load(pdf)).getPageCount(), 1, template.code);
    const content = compact(execFileSync("pdftotext", ["-raw", "-", "-"], { input: pdf, encoding: "utf8" }));
    assert.ok(content.includes(compact(template.name)), template.code);
    assert.ok(content.includes("Tổngcộng" + total), template.code);
    for (const row of Object.values(template.sample)[0].lines) {
      assert.ok(content.includes("Thànhtiền" + row.amount), template.code);
    }
    assert.doesNotMatch(content, /\{\{|\}\}|E-OFFICEPREVIEW/);
  }
});
