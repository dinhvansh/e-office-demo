import { spawn } from "node:child_process";
import { lstat, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, request, type IncomingMessage } from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DeliveryError } from "../outbox/deliveryError";

const MAX_INPUT_BYTES = 16 * 1024 * 1024;
export const MAX_OUTPUT_BYTES = 50 * 1024 * 1024;
const unavailable = () => new DeliveryError("DOCX converter unavailable", true);
const invalid = () => new DeliveryError("Invalid conversion payload", false);

function checkInput(docx: Buffer) {
  if (docx.length > MAX_INPUT_BYTES || !docx.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]))) throw invalid();
}
function checkOutput(pdf: Buffer) {
  if (pdf.length > MAX_OUTPUT_BYTES || !pdf.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw invalid();
  return pdf;
}

export async function localConversion(docx: Buffer, binary: string, timeoutMs = 120000) {
  checkInput(docx);
  const temp = await mkdtemp(path.join(os.tmpdir(), "eoffice-docx-"));
  try {
    const source = path.join(temp, "source.docx");
    await writeFile(source, docx, { flag: "wx", mode: 0o600 });
    await new Promise<void>((resolve, reject) => {
      const group = process.platform !== "win32";
      const child = spawn(binary, [
        "--headless", "--nologo", "--nodefault", "--nolockcheck", "--norestore",
        "-env:UserInstallation=" + pathToFileURL(path.join(temp, "profile")).href,
        "--convert-to", "pdf", "--outdir", temp, source,
      ], {
        cwd: temp, detached: group, windowsHide: true, stdio: "ignore",
        env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: temp, TMPDIR: temp,
          TEMP: temp, TMP: temp, LANG: "C.UTF-8", SAL_USE_VCLPLUGIN: "svp" },
      });
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        try {
          if (group && child.pid) process.kill(-child.pid, "SIGKILL");
          else child.kill("SIGKILL");
        } catch { child.kill("SIGKILL"); }
      }, timeoutMs);
      child.once("error", () => { clearTimeout(timer); reject(unavailable()); });
      child.once("close", code => {
        clearTimeout(timer);
        if (timedOut) reject(new DeliveryError("DOCX conversion timed out", true));
        else if (code !== 0) reject(unavailable());
        else resolve();
      });
    });
    const output = path.join(temp, "source.pdf");
    const stat = await lstat(output).catch(() => { throw invalid(); });
    if (!stat.isFile() || stat.size > MAX_OUTPUT_BYTES) throw invalid();
    return checkOutput(await readFile(output));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function collect(stream: IncomingMessage, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) throw invalid();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function conversionServer(convert: (source: Buffer) => Promise<Buffer>) {
  let busy = false;
  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/convert") { res.writeHead(404).end(); return; }
    const length = Number(req.headers["content-length"]);
    if (!Number.isSafeInteger(length) || length < 4 || length > MAX_INPUT_BYTES) { res.writeHead(413).end(); return; }
    if (busy) { res.writeHead(503).end(); return; }
    busy = true;
    try {
      const docx = await collect(req, MAX_INPUT_BYTES);
      checkInput(docx);
      const pdf = checkOutput(await convert(docx));
      res.writeHead(200, { "Content-Length": pdf.length, "Content-Type": "application/pdf" }).end(pdf);
    } catch (error) {
      res.writeHead(error instanceof DeliveryError && !error.retryable ? 422 : 503).end();
    } finally { busy = false; }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.maxConnections = 8;
  return server;
}

export async function isolatedConversion(docx: Buffer, socketPath: string, timeoutMs = 135000) {
  checkInput(docx);
  return new Promise<Buffer>((resolve, reject) => {
    const req = request({ socketPath, path: "/convert", method: "POST", agent: false,
      headers: { "Content-Length": docx.length } }, async res => {
      try {
        if (res.statusCode !== 200) {
          res.resume();
          throw res.statusCode === 422 || res.statusCode === 413 ? invalid() : unavailable();
        }
        resolve(checkOutput(await collect(res, MAX_OUTPUT_BYTES)));
      } catch (error) {
        reject(error instanceof DeliveryError ? error : unavailable());
      } finally { clearTimeout(timer); }
    });
    const timer = setTimeout(() => { req.destroy(); reject(unavailable()); }, timeoutMs);
    req.once("error", () => { clearTimeout(timer); reject(unavailable()); });
    req.end(docx);
  });
}
