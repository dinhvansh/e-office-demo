import assert from "node:assert/strict";
import test from "node:test";
import PizZip from "pizzip";
import { DocumentGenerationPurpose } from "@prisma/client";
import { converterProfile, generationKey } from "../src/modules/dynamicForms/documentGeneration.service";
import { mergeDocx, templateData } from "../src/modules/dynamicForms/documentGeneration.worker";
import { documentGenerationCleanupService, validateGenerationCleanupKeys } from "../src/modules/dynamicForms/documentGenerationCleanup.service";
import fs from "node:fs";
import path from "node:path";

function templateXml(body: string) {
  const zip = new PizZip();
  zip.file("[Content_Types].xml", "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/></Types>");
  zip.file("_rels/.rels", "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/></Relationships>");
  zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`);
  return zip.generate({ type: "nodebuffer" });
}

test("Generation key and converter profile are deterministic and purpose-separated", () => {
  assert.equal(converterProfile().hash, converterProfile().hash);
  const common = { instanceId: 10, releaseId: 2, dataHash: "a".repeat(64), templateHash: "b".repeat(64), converterProfileHash: converterProfile().hash };
  const preview = generationKey({ ...common, purpose: DocumentGenerationPurpose.PREVIEW });
  const official = generationKey({ ...common, purpose: DocumentGenerationPurpose.OFFICIAL });
  assert.match(preview, /^[a-f0-9]{64}$/);
  assert.notEqual(preview, official);
});

test("Template data merges canonical zones without allowing system context to replace business fields", () => {
  const data = templateData({
    user_input: { payment: { vendor: "CÔNG TY ÁNH DƯƠNG", amount: 100 } },
    computed: { payment: { total: 100 } },
    references: { payment: { vendor_code: "V001" } },
    system_context: { creator: { full_name: "Nguyễn Văn A" }, system: { document_number: "DN-001" } },
  });
  assert.deepEqual(data, {
    payment: { vendor: "CÔNG TY ÁNH DƯƠNG", amount: 100, total: 100, vendor_code: "V001" },
    creator: { full_name: "Nguyễn Văn A" }, system: { document_number: "DN-001" }, document: {},
  });
});

test("DOCX merge renders Vietnamese scalars and repeating rows", () => {
  const source = templateXml([
    "<w:p><w:r><w:t>{{payment.vendor}}</w:t></w:r></w:p>",
    "<w:p><w:r><w:t>{{#payment.lines}}</w:t></w:r></w:p>",
    "<w:p><w:r><w:t>{{description}}: {{amount}}</w:t></w:r></w:p>",
    "<w:p><w:r><w:t>{{/payment.lines}}</w:t></w:r></w:p>",
  ].join(""));
  const rendered = mergeDocx(source, { payment: { vendor: "Nhà cung cấp Việt", lines: [{ description: "Chi phí nước", amount: 4_865_000 }, { description: "Chi phí điện", amount: 2_000_000 }] } });
  const xml = new PizZip(rendered).file("word/document.xml")!.asText();
  assert.match(xml, /Nhà cung cấp Việt/);
  assert.match(xml, /Chi phí nước/);
  assert.match(xml, /Chi phí điện/);
  assert.doesNotMatch(xml, /\{\{/);
});

test("DOCX merge classifies malformed templates as permanent delivery errors", () => {
  assert.throws(() => mergeDocx(templateXml("<w:p><w:r><w:t>{{#payment.lines}}</w:t></w:r></w:p>"), { payment: { lines: [] } }), (error: unknown) => {
    const candidate = error as { retryable?: boolean };
    return candidate.retryable === false;
  });
});

test("Generation cleanup accepts only attempt-scoped keys under the pinned tenant/run prefix", () => {
  const generationKey = "a".repeat(64);
  const safe = `storage/7/document-generation/${generationKey}/attempt-2/preview.pdf`;
  assert.deepEqual(validateGenerationCleanupKeys(7, generationKey, [safe, safe]), [safe]);
  assert.throws(() => validateGenerationCleanupKeys(7, generationKey, [`storage/8/document-generation/${generationKey}/attempt-2/preview.pdf`]));
  assert.throws(() => validateGenerationCleanupKeys(7, generationKey, [`storage/7/document-generation/${generationKey}/../official.pdf`]));
});

test("Generation cleanup events are deduplicated by run attempt and never infer arbitrary storage keys", () => {
  const event = documentGenerationCleanupService.cleanupEvent({ id: 21, tenant_id: 7, generation_key: "b".repeat(64), attempt_count: 3, source_docx_key: "storage/7/document-generation/source.docx", output_pdf_key: null }, "GENERATION_RETRYABLE_FAILED", ["storage/7/document-generation/" + "b".repeat(64) + "/attempt-3/source.docx"]);
  assert.equal(event?.event_type, "DOCUMENT_GENERATION_CLEANUP_REQUESTED");
  assert.match(event?.deduplication_key ?? "", /^document-generation-cleanup:21:3:GENERATION_RETRYABLE_FAILED:[a-f0-9]{16}$/);
  assert.deepEqual((event?.payload as { storage_keys: string[] }).storage_keys, ["storage/7/document-generation/" + "b".repeat(64) + "/attempt-3/source.docx"]);
});

test("Admin Template preview reuses canonical evaluation and verified watermarked PDF rendering without durable side effects", () => {
  const backendRoot = path.resolve(__dirname, "..", "..");
  const service = fs.readFileSync(path.join(backendRoot, "src/modules/dynamicForms/documentTemplate.service.ts"), "utf8");
  const routes = fs.readFileSync(path.join(backendRoot, "src/modules/dynamicForms/dynamicFormsAdmin.routes.ts"), "utf8");
  assert.match(service, /evaluateForm\(/);
  assert.match(service, /referenceDataService\.resolveForRelease\(/);
  assert.match(service, /canonicalFormSnapshot\(/);
  assert.match(service, /renderWatermarkedPreview\(/);
  assert.match(service, /TEMPLATE_SOURCE_VERIFY_FAILED/);
  assert.doesNotMatch(service.slice(service.indexOf("async preview("), service.indexOf("async generateFormDraft(")), /form_instances\.(?:create|update)|outbox_events\.(?:create|update)/);
  assert.match(routes, /post\("\/:id\/preview", requirePermission\("document_template", "read"\)/);
});

test("LibreOffice converts bound Vietnamese DOCX and only the preview carries a watermark", {
  skip: process.env.RUN_DOCX_CONVERSION !== "1",
}, async () => {
  const { execFileSync } = await import("node:child_process");
  const { createHash } = await import("node:crypto");
  const { inspectDocx, validatePlaceholderBindings } = await import("../src/modules/dynamicForms/docxSecurity");
  const { localConversion } = await import("../src/modules/dynamicForms/converter");
  const { renderWatermarkedPreview } = await import("../src/modules/dynamicForms/documentGeneration.worker");
  const source = templateXml("<w:p><w:r><w:t>{{payment.vendor}}</w:t></w:r></w:p>");
  const { placeholderManifest } = await inspectDocx(source);
  validatePlaceholderBindings(placeholderManifest, [{ key: "payment.vendor", type: "TEXT" }]);
  const snapshot = { user_input: { payment: { vendor: "Đề nghị thanh toán" } } };
  const plain = await localConversion(mergeDocx(source, templateData(snapshot)), "libreoffice");
  const preview = await renderWatermarkedPreview(source, snapshot);
  const extract = (input: Buffer) => execFileSync("pdftotext", ["-raw", "-", "-"], { input, encoding: "utf8" })
    .normalize("NFC").replace(/\s/g, "");
  const originalText = extract(plain);
  const previewText = extract(preview.bytes);
  for (const content of [originalText, previewText]) assert.match(content, /Đềnghịthanhtoán/);
  assert.doesNotMatch(originalText, /E-OFFICEPREVIEW/);
  assert.match(previewText, /E-OFFICEPREVIEW/);
  assert.equal(preview.pageCount, 1);
  assert.equal(preview.sha256, createHash("sha256").update(preview.bytes).digest("hex"));
});
