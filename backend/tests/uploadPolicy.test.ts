import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import test from "node:test";
import PizZip from "pizzip";
import { env } from "../src/config/env";
import { inspectUpload, inspectAttachments } from "../src/modules/documents/uploadPolicy";
import { DocumentsController } from "../src/modules/documents/documents.controller";
import { documentsService } from "../src/modules/documents/documents.service";
import { prisma } from "../src/config/prisma";

const encode = (text: string) => Buffer.from(text).toString("base64");
const pdf = encode("%PDF-1.7\nfixture\n%%EOF\n");

test("client storage keys never reach document creation, including alongside valid bytes", async t => {
  const create = t.mock.method(documentsService, "createDocument", async () => { throw new Error("unexpected"); });
  for (const file_base64 of [undefined, pdf]) {
    await assert.rejects(new DocumentsController().create({ body: {
      file_name: "report.pdf", storage_path: "storage/foreign.pdf", file_base64,
    } } as never, {} as never), { name: "ZodError" });
  }
  assert.equal(create.mock.callCount(), 0);
});

test("intake rejects unsafe names, noncanonical bytes, mismatched types and oversized attachments", async () => {
  for (const name of ["../a.pdf", "a\\b.pdf", "a\r\n.pdf", "a.exe", "a\u202e.pdf", "a.png", "a.docx", ".pdf"]) {
    await assert.rejects(inspectUpload(name, pdf), { code: "UPLOAD_INVALID" });
  }
  for (const bad of ["", pdf + "!", encode("%PDF-1.4"), encode("text")]) {
    await assert.rejects(inspectUpload("report.pdf", bad), { code: "UPLOAD_INVALID" });
  }
  await assert.rejects(inspectUpload("report.pdf", "A".repeat(14_000_000), true), { code: "UPLOAD_INVALID" });
  const items = [{ file_name: "Báo cáo.PDF", file_base64: pdf, file_type: "text/html" }];
  await inspectAttachments(items);
  assert.equal(items[0].file_type, "application/pdf");
  assert.equal(await inspectUpload("readme.txt", encode("demo")), "text/plain");
});

test("Office packages must contain the matching main part and no macros", async () => {
  const zip = new PizZip();
  zip.file("[Content_Types].xml", "<Types/>");
  zip.file("xl/workbook.xml", "<workbook/>");
  const bytes = () => zip.generate({ type: "nodebuffer" }).toString("base64");
  assert.match(await inspectUpload("a.xlsx", bytes()), /spreadsheet/);
  await assert.rejects(inspectUpload("a.docx", bytes()), { code: "DOCX_DOCUMENT_XML_REQUIRED" });
  zip.file("xl/vbaProject.bin", "fixture");
  await assert.rejects(inspectUpload("a.xlsx", bytes()), { code: "DOCX_ACTIVE_CONTENT_REJECTED" });
});

test("attachment reads require the requested parent and tenant", async t => {
  const original = prisma.document_attachments.findFirst;
  const repo = prisma.document_attachments as unknown as { findFirst: unknown };
  let where: unknown;
  t.after(() => { repo.findFirst = original; });
  repo.findFirst = async (args: { where: unknown }) => { where = args.where; return null; };
  await assert.rejects(documentsService.getAttachmentFile(19, 12, 3, 4), { code: "ATTACHMENT_NOT_FOUND" });
  assert.deepEqual(where, { id: 19, document_id: 12, document: { tenant_id: 3 } });
});

test("scanner requires an explicit clean verdict and fails closed on unavailable service", async t => {
  const previous = env.UPLOAD_CLAMD_PORT;
  let reply = "stream: OK\0";
  const server = createServer(socket => {
    let data = Buffer.alloc(0);
    socket.on("data", chunk => {
      data = Buffer.concat([data, chunk]);
      if (data.length < 18 + Buffer.from(pdf, "base64").length) return;
      assert.equal(data.subarray(0, 10).toString(), "zINSTREAM\0");
      assert.deepEqual(data.subarray(14, -4), Buffer.from(pdf, "base64"));
      socket.end(reply);
    });
  });
  t.after(() => { env.UPLOAD_CLAMD_PORT = previous; if (server.listening) server.close(); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  env.UPLOAD_CLAMD_PORT = address.port;
  assert.equal(await inspectUpload("a.pdf", pdf), "application/pdf");
  reply = "stream: synthetic FOUND\0";
  await assert.rejects(inspectUpload("a.pdf", pdf), { code: "UPLOAD_INVALID" });
  reply = "unexpected\0";
  await assert.rejects(inspectUpload("a.pdf", pdf), { code: "SCAN_UNAVAILABLE" });
  server.close();
  await once(server, "close");
  await assert.rejects(inspectUpload("a.pdf", pdf), { code: "SCAN_UNAVAILABLE" });
});
