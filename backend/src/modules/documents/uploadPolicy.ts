import { isUtf8 } from "node:buffer";
import { createConnection } from "node:net";
import { once } from "node:events";
import { ApiError } from "../../core/errors/api-error";
import { env } from "../../config/env";
import { inspectOfficePackage } from "../dynamicForms/docxSecurity";

const media = new Map(Object.entries({
  pdf: "application/pdf", txt: "text/plain", jpg: "image/jpeg", jpeg: "image/jpeg",
  png: "image/png", gif: "image/gif", doc: "application/msword", xls: "application/vnd.ms-excel",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}));
const invalid = () => ApiError.badRequest("Invalid or unsupported upload", "UPLOAD_INVALID");
const unavailable = () => ApiError.internal("File inspection unavailable", "SCAN_UNAVAILABLE");

// clamd INSTREAM. Only an operator-configured loopback port is eligible.
async function scan(bytes: Buffer, port: number) {
  const socket = createConnection({ host: "127.0.0.1", port });
  const deadline = setTimeout(() => socket.destroy(new Error("timeout")), 10000);
  try {
    await once(socket, "connect");

    socket.write("zINSTREAM\0");
    for (let offset = 0; offset < bytes.length; offset += 65536) {
      const chunk = bytes.subarray(offset, offset + 65536);
      const length = Buffer.alloc(4);
      length.writeUInt32BE(chunk.length);
      socket.write(length);
      if (!socket.write(chunk)) await once(socket, "drain");
    }
    socket.write(Buffer.alloc(4));
    let reply = "";
    for await (const chunk of socket) {
      reply += chunk.toString("utf8");
      if (reply.length > 1024) throw unavailable();
      if (reply.includes("\0")) break;
    }
    if (reply.endsWith(" FOUND\0")) throw invalid();
    if (reply !== "stream: OK\0") throw unavailable();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw unavailable();
  } finally {
    clearTimeout(deadline);
    socket.destroy();
  }
}

export async function inspectUpload(name: string, encoded: string, attachment = false) {
  const limit = (attachment ? 10 : 18) * 1024 * 1024;
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const mime = media.get(ext);
  if (!mime || !name.includes(".") || name.startsWith(".") || name !== name.trim() ||
    /[\\/:*?"<>|\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(name) ||
    Buffer.byteLength(name) > 200 || (attachment && ext === "txt") ||
    !encoded || encoded.length > Math.ceil(limit / 3) * 4) throw invalid();
  const bytes = Buffer.from(encoded, "base64");
  if (!bytes.length || bytes.length > limit || bytes.toString("base64") !== encoded) throw invalid();
  const starts = (hex: string) => bytes.subarray(0, hex.length / 2).equals(Buffer.from(hex, "hex"));
  const valid = ext === "pdf" ? starts("255044462d") && /%%EOF\s*$/.test(bytes.subarray(-1024).toString("latin1"))
    : ext === "txt" ? isUtf8(bytes) && !bytes.includes(0)
    : ext === "png" ? starts("89504e470d0a1a0a")
    : ext === "gif" ? starts("474946383761") || starts("474946383961")
    : ext === "jpg" || ext === "jpeg" ? starts("ffd8ff")
    : ext === "doc" || ext === "xls" ? starts("d0cf11e0a1b11ae1")
    : starts("504b0304");
  if (!valid) throw invalid();
  if (env.UPLOAD_CLAMD_PORT) await scan(bytes, env.UPLOAD_CLAMD_PORT);
  if (ext === "docx" || ext === "xlsx") await inspectOfficePackage(bytes, ext);
  return mime;
}

export async function inspectAttachments(files: Array<{ file_name: string; file_base64: string; file_type?: string }>) {
  if (files.length > 5) throw invalid();
  for (const file of files) file.file_type = await inspectUpload(file.file_name, file.file_base64, true);
}
