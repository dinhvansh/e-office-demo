import { isIP } from "node:net";
import type { Request } from "express";

export function normalizeClientIp(value?: string | null): string | undefined {
  if (!value) return undefined;
  const normalized = value.trim().replace(/^::ffff:/, "");
  return isIP(normalized) ? normalized : undefined;
}

export function getClientIp(req: Request): string {
  return normalizeClientIp(req.ip)
    || normalizeClientIp(req.socket.remoteAddress)
    || "unknown";
}
