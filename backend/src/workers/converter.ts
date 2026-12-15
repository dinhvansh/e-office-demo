import { lstat, unlink } from "node:fs/promises";
import { conversionServer, localConversion } from "../modules/dynamicForms/converter";

async function start() {
  const socket = "/app/converter/worker.sock";
  const previous = await lstat(socket).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
  if (previous) {
    if (!previous.isSocket()) throw new Error("Invalid converter socket");
    await unlink(socket);
  }
  process.umask(0o077);
  conversionServer(bytes => localConversion(bytes, "/usr/bin/libreoffice")).listen(socket);
}

start().catch(() => { console.error("Converter startup failed"); process.exitCode = 1; });
