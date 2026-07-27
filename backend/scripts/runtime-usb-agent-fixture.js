const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const { prisma } = require("../dist/config/prisma");
const { storageService } = require("../dist/core/storage/storage.service");
const { readStoredFile } = require("../dist/core/storage/fileStorage");
const { PDFDocument } = require("pdf-lib");

const fixturePath = "/tmp/flowdocker-usb-agent-fixture.json";
const sourcePath = "/tmp/flowdocker-usb-agent-source.pdf";
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
async function create() {
  const row = await prisma.sign_request_fields.findFirst({ where: { type: "signature", assigned_signer_id: { not: null } }, include: { sign_request: { include: { document: true } }, assigned_signer: true } });
  if (!row?.assigned_signer || !row.sign_request?.document) throw new Error("No active signature field fixture available");
  const sourceKey = row.sign_request.document.signed_file_path || row.sign_request.document.file_path;
  const bytes = await readStoredFile(storageService, sourceKey); if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw new Error("Fixture source is not PDF");
  const sourceSha256 = hash(bytes); const activation = crypto.randomBytes(32).toString("base64url"); const now = new Date(); const page = row.page; const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true }); const pageSize = pdf.getPages()[page - 1]?.getSize(); if (!pageSize) throw new Error("Fixture field page unavailable");
  const manifest = { appearance: { signer_name: row.assigned_signer.name || "Runtime Test Signer", display_text: "FlowDocker runtime PAdES" }, coordinate_system: "normalized_top_left_v1", document_id: row.document_id, field: { height_pct: row.height || 10, id: row.id, page_height_pt: pageSize.height, page_number: page, page_rotation: pdf.getPages()[page - 1].getRotation().angle, page_width_pt: pageSize.width, pdf_height_pt: (row.height || 10) * pageSize.height / 100, pdf_width_pt: (row.width || 30) * pageSize.width / 100, pdf_x_pt: (row.x || 10) * pageSize.width / 100, pdf_y_pt: pageSize.height - ((row.y || 10) * pageSize.height / 100) - ((row.height || 10) * pageSize.height / 100), type: row.type, width_pct: row.width || 30, x_pct: row.x || 10, y_pct: row.y || 10 }, sign_request_id: row.sign_request_id, signer_id: row.assigned_signer.id, source_sha256: sourceSha256, tenant_id: row.sign_request.tenant_id };
  const session = await prisma.usb_token_signing_sessions.create({ data: { tenant_id: row.sign_request.tenant_id, document_id: row.document_id, sign_request_id: row.sign_request_id, signer_id: row.assigned_signer.id, field_id: row.id, initiated_by: row.assigned_signer.user_id || 1, status: "issued", source_storage_key: sourceKey, source_sha256: sourceSha256, source_size_bytes: bytes.length, appearance_manifest: manifest, appearance_manifest_sha256: hash(JSON.stringify(manifest)), activation_token_hash: hash(activation), expires_at: new Date(now.getTime() + 10 * 60 * 1000) } });
  await fs.writeFile(sourcePath, bytes); await fs.writeFile(fixturePath, JSON.stringify({ sessionId: session.id, activation, sourceSha256, sourceSize: bytes.length, page, x: manifest.field.x_pct, y: manifest.field.y_pct, width: manifest.field.width_pct, height: manifest.field.height_pct, pageWidth: pageSize.width, pageHeight: pageSize.height, rotation: manifest.field.page_rotation, signerId: row.assigned_signer.id, documentId: row.document_id }));
}
async function cleanup() { const fixture = JSON.parse(await fs.readFile(fixturePath, "utf8")); const session = await prisma.usb_token_signing_sessions.findUnique({ where: { id: fixture.sessionId } }); if (session?.result_storage_key) await storageService.delete(session.result_storage_key).catch(() => undefined); await prisma.usb_token_signing_sessions.delete({ where: { id: fixture.sessionId } }).catch(() => undefined); await fs.rm(fixturePath, { force: true }); await fs.rm(sourcePath, { force: true }); }
(async () => { try { if (process.argv[2] === "cleanup") await cleanup(); else await create(); } finally { await prisma.$disconnect(); } })().catch((error) => { console.error(error.message); process.exit(1); });
