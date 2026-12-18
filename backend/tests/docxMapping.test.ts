import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import test from "node:test";
import PizZip from "pizzip";
import payment from "../examples/golden-paths/payment_request.json";
import travel from "../examples/golden-paths/travel_expense.json";
import { inspectDocx, validatePinnedDocx, validatePlaceholderBindings } from "../src/modules/dynamicForms/docxSecurity";
import { mergeDocx, templateData } from "../src/modules/dynamicForms/documentGeneration.worker";
import { documentTypeReleaseService } from "../src/modules/dynamicForms/documentTypeRelease.service";
import { dynamicFormFoundationRepository } from "../src/modules/dynamicForms/dynamicFormFoundation.repository";
import { evaluateForm } from "../src/modules/dynamicForms/formRuntime.engine";
import { compileFormSchema } from "../src/modules/dynamicForms/formSchema.compiler";

const { templateDocx } = createRequire(__filename)(resolve("examples/golden-paths/docx.cjs"));
const { compiledSchema } = compileFormSchema(payment.form);
const catalog = (compiledSchema as { field_catalog: { key: string; type: string }[] }).field_catalog;

function sourceWith(change: (xml: string) => string, header = ""): Buffer {
  const zip = new PizZip(templateDocx(payment));
  const xml = zip.file("word/document.xml")!.asText();
  zip.file("word/document.xml", change(xml));
  if (header) {
    zip.file("[Content_Types].xml", zip.file("[Content_Types].xml")!.asText().replace("</Types>",
      '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>'));
    zip.file("word/_rels/document.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/></Relationships>');
    zip.file("word/document.xml", zip.file("word/document.xml")!.asText().replace("<w:sectPr>",
      '<w:sectPr><w:headerReference xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" w:type="default" r:id="rId1"/>'));
    zip.file("word/header1.xml", '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>' + header + '</w:t></w:r></w:p></w:hdr>');
  }
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}

test("payment DOCX renders Word-split keys, repeated rows, totals, escaped text and the creator header", async () => {
  const source = sourceWith(xml => xml.replace("{{payment.vendor}}", "{{payment.</w:t></w:r><w:r><w:t>vendor}}"), "{{creator.full_name}}");
  const { placeholderManifest } = await inspectDocx(source);
  assert.deepEqual(placeholderManifest.source_parts, ["word/document.xml", "word/header1.xml"]);
  validatePlaceholderBindings(placeholderManifest, catalog);
  const sample = structuredClone(payment.sample);
  sample.payment.lines[0].description = "Vật tư & thiết bị <A>";
  const evaluation = evaluateForm({ compiledSchema, userInput: sample });
  assert.deepEqual(evaluation.issues, []);
  const rendered = mergeDocx(source, templateData({ user_input: evaluation.userInput, computed: evaluation.computed,
    system_context: { creator: { full_name: "Nguyễn Ánh" } } }));
  const zip = new PizZip(rendered);
  const body = zip.file("word/document.xml")!.asText();
  assert.match(body, /DEMO_A/);
  assert.match(body, /Vật tư &amp; thiết bị &lt;A&gt;/);
  assert.match(body, /Vận chuyển/);
  assert.match(body, /15000000/);
  assert.match(zip.file("word/header1.xml")!.asText(), /Nguyễn Ánh/);
  assert.deepEqual((await inspectDocx(rendered)).placeholderManifest.placeholders, []);
});

test("a row can read a root scalar while a row-only field cannot escape its section", async () => {
  const source = sourceWith(xml => xml.replace("{{description}}", "{{title}} - {{description}}"));
  const { placeholderManifest } = await inspectDocx(source);
  assert.ok(placeholderManifest.placeholders.some(p => p.key === "title" && p.section_key === "payment.lines"));
  const extended = [...catalog, { key: "title", type: "TEXT" }];
  validatePlaceholderBindings(placeholderManifest, extended);
  const rendered = mergeDocx(source, { ...payment.sample, title: "ROOT_TITLE" });
  assert.match(new PizZip(rendered).file("word/document.xml")!.asText(), /ROOT_TITLE/);
  const outside = await inspectDocx(sourceWith(xml => xml.replace("{{payment.vendor}}", "{{description}}")));
  assert.throws(() => validatePlaceholderBindings(outside.placeholderManifest, extended), { code: "DOCX_BINDING_INVALID" });
});

test("DOCX rejects an anchor across paragraphs and a loop that crosses parts", async () => {
  await assert.rejects(inspectDocx(sourceWith(xml => xml.replace("{{payment.vendor}}",
    "{{payment.</w:t></w:r></w:p><w:p><w:r><w:t>vendor}}"))), { code: "DOCX_PLACEHOLDER_MALFORMED" });
  await assert.rejects(inspectDocx(sourceWith(xml => xml.replace("{{/payment.lines}}", ""), "{{/payment.lines}}")),
    { code: "DOCX_SECTION_UNBALANCED" });
});

test("DOCX rejects a table or a child outside a row instead of silently printing a blank or object", async () => {
  for (const key of ["payment.lines", "payment.lines.amount"]) {
    const { placeholderManifest } = await inspectDocx(sourceWith(xml => xml.replace("{{payment.vendor}}", "{{" + key + "}}")));
    assert.throws(() => validatePlaceholderBindings(placeholderManifest, catalog), { code: "DOCX_BINDING_INVALID" });
  }
});

test("release checks actual pinned form against inspected DOCX even after a successful earlier bind", async t => {
  const source = sourceWith(xml => xml);
  const { placeholderManifest } = await inspectDocx(source);
  const template = { id: 7, source_sha256: createHash("sha256").update(source).digest("hex"),
    binding_config_json: { mode: "FIELD_KEY" }, generation_config_json: {}, placeholder_manifest_json: placeholderManifest };
  const release = { id: 2, document_type_id: 4, tenant_id: 1, status: "DRAFT", lock_version: 1, version_no: 1,
    creation_mode: "FORM_ONLY", template_version: template, base_workflow: { id: 3, is_active: true, blocks: [
      { block_order: 1, completion_mode: "ALL", minimum_required: null, steps: [] },
    ] }, form_schema_version: { id: 5, compiled_schema_json: compiledSchema, definition_hash: "a".repeat(64) } };
  t.mock.method(dynamicFormFoundationRepository, "findRelease", async () => release);
  const check = () => documentTypeReleaseService.validateDraft(1, 4, 2, 1);
  assert.equal((await check()).valid, true);
  release.form_schema_version.compiled_schema_json = compileFormSchema(travel.form).compiledSchema;
  await assert.rejects(check(), { code: "DOCX_BINDING_INVALID" });
  assert.throws(() => validatePinnedDocx({ ...template, binding_config_json: null }, compiledSchema), { code: "FORM_TEMPLATE_NOT_BOUND" });
  for (const invalid of [null, [], { syntax: "unknown" }, { ...placeholderManifest, placeholders: [null] },
    { ...placeholderManifest, placeholders: [{ key: "payment.lines", kind: "INVALID" }] },
    { ...placeholderManifest, section_keys: [] }]) {
    assert.throws(() => validatePinnedDocx({ ...template, placeholder_manifest_json: invalid }, compiledSchema), { code: "DOCX_BINDING_INVALID" });
  }
  assert.doesNotThrow(() => validatePinnedDocx({ ...template, placeholder_manifest_json: {}, binding_config_json: null, generation_config_json: null }, compiledSchema));
});
