import assert from "node:assert/strict";
import test from "node:test";
import PizZip from "pizzip";
import { inspectDocx, parsePlaceholderManifest, validatePlaceholderBindings } from "../src/modules/dynamicForms/docxSecurity";
import { buildTemplateFirstDefinition } from "../src/modules/dynamicForms/templateFirst";

function docx(documentXml: string, extras: Record<string, string> = {}) {
  const zip = new PizZip();
  zip.file("[Content_Types].xml", "<?xml version=\"1.0\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"/>");
  zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${documentXml}</w:body></w:document>`);
  for (const [name, content] of Object.entries(extras)) zip.file(name, content);
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}

function text(value: string) { return `<w:p><w:r><w:t>${value}</w:t></w:r></w:p>`; }
function errorCode(error: unknown) { return (error as { code?: string }).code; }

test("DOCX parser joins Word-split runs and preserves Vietnamese scalar, Array and Boolean sections", async () => {
  const source = docx([
    "<w:p><w:r><w:t>{{payment.</w:t></w:r><w:r><w:t>vendor_name}}</w:t></w:r></w:p>",
    text("Đề nghị thanh toán"),
    text("{{#payment.expense_lines}}{{description}}{{/payment.expense_lines}}"),
    text("{{#payment.has_advance}}{{payment.total_advance}}{{/payment.has_advance}}"),
    text("{{system.document_number}}"),
  ].join(""), { "word/header1.xml": `<?xml version="1.0"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${text("{{creator.full_name}}")}</w:hdr>` });
  const result = await inspectDocx(source);
  assert.deepEqual(result.placeholderManifest.scalar_keys, ["creator.full_name", "description", "payment.total_advance", "payment.vendor_name", "system.document_number"]);
  assert.deepEqual(result.placeholderManifest.section_keys, ["payment.expense_lines", "payment.has_advance"]);
  assert.deepEqual(result.placeholderManifest.source_parts, ["word/document.xml", "word/header1.xml"]);
});

test("DOCX parser rejects malformed, unbalanced and invalid placeholders", () => {
  assert.throws(() => parsePlaceholderManifest(docx(text("{{payment.amount"))), (error) => errorCode(error) === "DOCX_PLACEHOLDER_MALFORMED");
  assert.throws(() => parsePlaceholderManifest(docx(text("{{#payment.lines}}{{/payment.other}}"))), (error) => errorCode(error) === "DOCX_SECTION_UNBALANCED");
  assert.throws(() => parsePlaceholderManifest(docx(text("{{Payment Amount}}"))), (error) => errorCode(error) === "DOCX_PLACEHOLDER_INVALID");
});

test("DOCX security rejects traversal, active content and external relationships", async () => {
  const traversal = docx(text("safe"), { "../escape.xml": "x" });
  await assert.rejects(() => inspectDocx(traversal), (error) => ["DOCX_ZIP_INVALID", "DOCX_ZIP_PATH_INVALID"].includes(errorCode(error) ?? ""));

  const macro = docx(text("safe"), { "word/vbaProject.bin": "macro" });
  await assert.rejects(() => inspectDocx(macro), (error) => errorCode(error) === "DOCX_ACTIVE_CONTENT_REJECTED");

  const external = docx(text("safe"), { "word/_rels/document.xml.rels": "<Relationships><Relationship TargetMode=\"External\" Target=\"https://example.invalid/pixel.png\"/></Relationships>" });
  await assert.rejects(() => inspectDocx(external), (error) => errorCode(error) === "DOCX_EXTERNAL_RELATIONSHIP_REJECTED");
});

test("DOCX security rejects unsafe compression ratios", async () => {
  const bomb = docx(text("safe"), { "word/large.xml": "0".repeat(2 * 1024 * 1024) });
  await assert.rejects(() => inspectDocx(bomb), (error) => errorCode(error) === "DOCX_ZIP_BOMB_REJECTED");
});

test("Template binding accepts system, Array and Boolean fields and reports unknown dependencies", () => {
  const manifest = parsePlaceholderManifest(docx(text("{{system.document_number}}{{payment.vendor}}{{#payment.lines}}{{description}}{{/payment.lines}}{{#payment.has_advance}}{{/payment.has_advance}}")));
  assert.doesNotThrow(() => validatePlaceholderBindings(manifest, [
    { key: "payment.vendor", type: "REFERENCE" },
    { key: "payment.lines", type: "ARRAY" },
    { key: "payment.lines[].description", type: "TEXT" },
    { key: "payment.has_advance", type: "BOOLEAN" },
  ]));
  assert.throws(() => validatePlaceholderBindings(manifest, [{ key: "payment.lines", type: "TEXT" }]), (error: unknown) => {
    const candidate = error as { code?: string; details?: { unknown_scalars?: string[]; invalid_sections?: string[] } };
    return candidate.code === "DOCX_BINDING_INVALID"
      && candidate.details?.unknown_scalars?.includes("payment.vendor") === true
      && candidate.details?.invalid_sections?.includes("payment.lines") === true;
  });
});

test("Template-first creates review-blocked TEXT fields and structural Array/Boolean fields", () => {
  const manifest = parsePlaceholderManifest(docx(text([
    "{{payment.vendor_name}}",
    "{{#payment.expense_lines}}{{description}}{{amount}}{{/payment.expense_lines}}",
    "{{#payment.has_advance}}{{payment.total_advance}}{{/payment.has_advance}}",
    "{{system.document_number}}",
    "{{creator.full_name}}",
  ].join(""))));
  const generated = buildTemplateFirstDefinition(manifest);
  const fields = generated.sections[0].fields;
  assert.deepEqual(fields.map((field) => [field.key, field.type, field.review_status]), [
    ["payment.expense_lines", "ARRAY", "NEEDS_REVIEW"],
    ["payment.has_advance", "BOOLEAN", "NEEDS_REVIEW"],
    ["payment.total_advance", "TEXT", "NEEDS_REVIEW"],
    ["payment.vendor_name", "TEXT", "NEEDS_REVIEW"],
  ]);
  assert.deepEqual(fields[0].children?.map((field) => [field.key, field.type, field.review_status]), [
    ["payment.expense_lines[].amount", "TEXT", "NEEDS_REVIEW"],
    ["payment.expense_lines[].description", "TEXT", "NEEDS_REVIEW"],
  ]);
  assert.equal(fields.some((field) => field.key.startsWith("system.") || field.key.startsWith("creator.")), false);
});

test("Template-first supports a system-only template with an editable empty schema", () => {
  const manifest = parsePlaceholderManifest(docx(text("{{system.document_number}}{{creator.full_name}}")));
  const generated = buildTemplateFirstDefinition(manifest);
  assert.deepEqual(generated.sections[0].fields, []);
});
