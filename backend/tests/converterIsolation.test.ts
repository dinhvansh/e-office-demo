import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { conversionServer, isolatedConversion, localConversion } from "../src/modules/dynamicForms/converter";

const source = Buffer.from([80, 75, 3, 4, 1]);
const pdf = Buffer.from("%PDF-1.7 fixture");
const address = () => process.platform === "win32" ? "\\\\.\\pipe\\eo-" + randomUUID() : join(tmpdir(), randomUUID() + ".sock");

test("private converter transport bounds input, rejects malformed output and recovers", async t => {
  const socket = address();
  let calls = 0;
  const server = conversionServer(async docx => {
    assert.deepEqual(docx, source);
    calls++;
    if (calls === 1) return Buffer.from("invalid");
    return pdf;
  });
  server.listen(socket);
  await once(server, "listening");
  t.after(() => { server.close(); });
  await assert.rejects(isolatedConversion(Buffer.from("bad"), socket), { retryable: false });
  await assert.rejects(isolatedConversion(Buffer.alloc(17 * 1024 * 1024), socket), { retryable: false });
  assert.equal(calls, 0);
  await assert.rejects(isolatedConversion(source, socket), { retryable: false });
  assert.deepEqual(await isolatedConversion(source, socket), pdf);
  await assert.rejects(isolatedConversion(source, address()), { retryable: true });
});

test("converter overload and timeout do not cause local fallback", async t => {
  const socket = address();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  const server = conversionServer(async () => { entered(); await pending; return pdf; });
  server.listen(socket);
  await once(server, "listening");
  t.after(() => { release(); server.close(); });
  const first = assert.rejects(isolatedConversion(source, socket, 500), { retryable: true });
  await started;
  await assert.rejects(isolatedConversion(source, socket), { retryable: true });
  await first;
  release();
});

test("Linux child receives no application secrets, timeout kills the conversion group", {
  skip: process.platform !== "linux",
}, async t => {
  const dir = await mkdtemp(join(tmpdir(), "eo-converter-test-"));
  t.after(async () => { await rm(dir, { recursive: true, force: true }); });
  const binary = join(dir, "convert");
  await writeFile(binary, "#!/bin/sh\n[ -z \"$JWT_SECRET$DATABASE_URL$REDIS_URL\" ] || exit 2\nprintf '%%PDF-1.7 fixture' > source.pdf\n", { mode: 0o700 });
  assert.deepEqual(await localConversion(source, binary), pdf);
  await writeFile(binary, "#!/bin/sh\nsleep 30\n");
  await assert.rejects(localConversion(source, binary, 200), { retryable: true, message: "DOCX conversion timed out" });
});
