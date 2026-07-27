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
  const row = await prisma.sign_request_fields.findFirst({
    where: { type: "signature", assigned_signer_id: { not: null }, assigned_signer: { is_internal: true } },
    include: { sign_request: { include: { document: true, signers: true } }, assigned_signer: true },
  });
  if (!row?.assigned_signer || !row.sign_request?.document) throw new Error("No pending internal signature field fixture available");
  const sourceKey = row.sign_request.document.signed_file_path || row.sign_request.document.file_path;
  const bytes = await readStoredFile(storageService, sourceKey);
  if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw new Error("Fixture source is not PDF");
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pageSize = pdf.getPages()[row.page - 1]?.getSize();
  if (!pageSize) throw new Error("Fixture field page unavailable");

  const x = row.x ?? 0.1;
  const y = row.y ?? 0.1;
  const width = row.width ?? 0.3;
  const height = row.height ?? 0.1;
  const sourceSha256 = hash(bytes);
  const activation = crypto.randomBytes(32).toString("base64url");
  const now = new Date();
  const manifest = {
    appearance: { signer_name: row.assigned_signer.name || "Runtime Test Signer", display_text: "FlowDocker runtime PAdES" },
    coordinate_system: "normalized_top_left_v1",
    document_id: row.document_id,
    field: {
      height_pct: height, id: row.id, page_height_pt: pageSize.height, page_number: row.page,
      page_rotation: pdf.getPages()[row.page - 1].getRotation().angle, page_width_pt: pageSize.width,
      pdf_height_pt: height * pageSize.height, pdf_width_pt: width * pageSize.width,
      pdf_x_pt: x * pageSize.width, pdf_y_pt: pageSize.height - (y * pageSize.height) - (height * pageSize.height),
      type: row.type, width_pct: width, x_pct: x, y_pct: y,
    },
    sign_request_id: row.sign_request_id, signer_id: row.assigned_signer.id,
    source_sha256: sourceSha256, tenant_id: row.sign_request.tenant_id,
  };
  const snapshot = {
    document: {
      status: row.sign_request.document.status, signed_file_path: row.sign_request.document.signed_file_path,
      hash: row.sign_request.document.hash, artifact_metadata: row.sign_request.document.artifact_metadata,
      version: row.sign_request.document.version,
    },
    signRequestStatus: row.sign_request.status,
    signers: row.sign_request.signers.map((signer) => ({
      id: signer.id, status: signer.status, signed_at: signer.signed_at, signing_method: signer.signing_method,
      signature_type: signer.signature_type, ip_address: signer.ip_address, user_agent: signer.user_agent,
    })),
  };
  await prisma.$transaction(async (tx) => {
    await tx.signers.update({ where: { id: row.assigned_signer.id }, data: { status: "pending", signed_at: null } });
    await tx.sign_requests.update({ where: { id: row.sign_request_id }, data: { status: "in_progress" } });
    await tx.documents.update({ where: { id: row.document_id }, data: { status: "in_progress" } });
  });
  const session = await prisma.usb_token_signing_sessions.create({
    data: {
      tenant_id: row.sign_request.tenant_id, document_id: row.document_id, sign_request_id: row.sign_request_id,
      signer_id: row.assigned_signer.id, field_id: row.id, initiated_by: row.assigned_signer.user_id || 1,
      status: "issued", source_storage_key: sourceKey, source_sha256: sourceSha256, source_size_bytes: bytes.length,
      appearance_manifest: manifest, appearance_manifest_sha256: hash(JSON.stringify(manifest)),
      activation_token_hash: hash(activation), expires_at: new Date(now.getTime() + 10 * 60 * 1000),
    },
  });
  await prisma.signers.update({ where: { id: row.assigned_signer.id }, data: { signing_method: "usb_token" } });
  const fixture = {
    sessionId: session.id, activation, sourceSha256, sourceSize: bytes.length, page: row.page,
    x, y, width, height, pageWidth: pageSize.width, pageHeight: pageSize.height,
    rotation: manifest.field.page_rotation, signerId: row.assigned_signer.id, userId: row.assigned_signer.user_id || 1,
    signRequestId: row.sign_request_id, documentId: row.document_id, tenantId: row.sign_request.tenant_id,
    createdAt: now.toISOString(), snapshot,
  };
  await fs.writeFile(sourcePath, bytes);
  await fs.writeFile(fixturePath, JSON.stringify(fixture));
}

async function cleanup() {
  const fixture = JSON.parse(await fs.readFile(fixturePath, "utf8"));
  const session = await prisma.usb_token_signing_sessions.findUnique({
    where: { id: fixture.sessionId },
    include: { result_version: true },
  });
  if (session?.result_storage_key) await storageService.delete(session.result_storage_key).catch(() => undefined);
  if (session?.result_version?.file_path) await storageService.delete(session.result_version.file_path).catch(() => undefined);
  await prisma.$transaction(async (tx) => {
    await tx.outbox_events.deleteMany({
      where: { aggregate_type: "sign_request", aggregate_id: String(fixture.signRequestId), created_at: { gte: new Date(fixture.createdAt) } },
    });
    await tx.audit_logs.deleteMany({
      where: { document_id: fixture.documentId, event: { startsWith: "usb_token." }, created_at: { gte: new Date(fixture.createdAt) } },
    });
    if (session?.result_version_id) {
      await tx.usb_token_signing_sessions.update({ where: { id: fixture.sessionId }, data: { result_version_id: null } });
      await tx.document_versions.delete({ where: { id: session.result_version_id } }).catch(() => undefined);
    }
    await tx.usb_token_signing_sessions.delete({ where: { id: fixture.sessionId } }).catch(() => undefined);
    for (const signer of fixture.snapshot.signers) {
      await tx.signers.update({
        where: { id: signer.id },
        data: {
          status: signer.status, signed_at: signer.signed_at, signing_method: signer.signing_method,
          signature_type: signer.signature_type, ip_address: signer.ip_address, user_agent: signer.user_agent,
        },
      });
    }
    await tx.sign_requests.update({ where: { id: fixture.signRequestId }, data: { status: fixture.snapshot.signRequestStatus } });
    await tx.documents.update({ where: { id: fixture.documentId }, data: fixture.snapshot.document });
  });
  await fs.rm(fixturePath, { force: true });
  await fs.rm(sourcePath, { force: true });
}

(async () => {
  try {
    if (process.argv[2] === "cleanup") await cleanup(); else await create();
  } finally {
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
