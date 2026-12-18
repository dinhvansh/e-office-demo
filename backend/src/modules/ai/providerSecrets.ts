import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { ApiError } from "../../core/errors/api-error";
import type { Library } from "./library";

export const externalEnabled = () => process.env.AI_EXTERNAL_ENABLED === "true";
export function localTestOrigin() {
  return process.env.NODE_ENV === "test" && process.env.AI_LOCAL_TEST === "true" ? "http://127.0.0.1:5481" : undefined;
}
export const gemini = "https://generativelanguage.googleapis.com";
export function canConnect(origin: string) {
  const local = localTestOrigin();
  return externalEnabled() && destinations().includes(origin) && (!local || origin === local);
}
export function destinations() {
  const origins = new Set(["https://api.openai.com", "https://api.anthropic.com"]);
  const local = localTestOrigin();
  if (local) origins.add(local);
  for (const entry of (process.env.AI_PROVIDER_ORIGINS ?? "").split(",")) {
    const origin = entry.trim();
    if (origin && /^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/.test(origin) && URL.canParse(origin) && new URL(origin).origin === origin) origins.add(origin);
  }
  return [...origins];
}
export const connection = z.strictObject({
  origin: z.string().max(255).url(), model: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,127}$/),
  enabled: z.boolean(), inputMicros: z.number().int().min(1).max(1000000), outputMicros: z.number().int().min(1).max(1000000),
});
type Profile = Library["policy"]["profiles"][number];
export type Tx = Prisma.TransactionClient;
type Identity = { tenantId: number; env: string };
const keyName = (env: string) => "ai.credentials." + env;
const vault = z.array(z.strictObject({ id: z.string(), sealed: z.string() })).max(8);
const unavailable = () => ApiError.internal("Provider credential unavailable", "AI_KEY_UNAVAILABLE");
function master() {
  const dir = process.env.AI_KEY_DIRECTORY;
  if (!dir) throw unavailable();
  const file = join(dir, "provider.key");
  try {
    try { writeFileSync(file, randomBytes(32), { flag: "wx", mode: 0o600 }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    const value = readFileSync(file);
    if (value.length !== 32) throw unavailable();
    return value;
  } catch { throw unavailable(); }
}
function scope(identity: Identity, p: Profile) {
  return Buffer.from(JSON.stringify([identity.tenantId, identity.env, p.id, p.protocol, p.connection?.origin]));
}
export function seal(identity: Identity, profile: Profile, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", master(), iv);
  cipher.setAAD(scope(identity, profile));
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}
export function unlock(identity: Identity, profile: Profile, sealed: string) {
  try {
    const data = Buffer.from(sealed, "base64");
    const cipher = createDecipheriv("aes-256-gcm", master(), data.subarray(0, 12));
    cipher.setAAD(scope(identity, profile));
    cipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString("utf8");
  } catch { throw unavailable(); }
}
export async function readKeys(tx: Tx, tenantId: number, env: string) {
  const row = await tx.tenant_settings.findUnique({ where: { tenant_id_setting_key: { tenant_id: tenantId, setting_key: keyName(env) } } });
  const parsed = vault.safeParse(row?.setting_value ?? []);
  if (!parsed.success) throw unavailable();
  return parsed.data;
}
export const replacements = z.array(z.strictObject({ id: z.string().max(32),
  key: z.string().regex(/^[!-~]{8,1024}$/).nullable() })).max(8);
export async function updateKeys(tx: Tx, identity: Identity, userId: number, old: Profile[], profiles: Profile[],
  changes: z.infer<typeof replacements>) {
  const { tenantId, env } = identity;
  const previous = await readKeys(tx, tenantId, env);
  const invalid = () => ApiError.badRequest("Check endpoint, protocol, key and activation", "AI_PROFILE_INVALID");
  if (new Set(changes.map(c => c.id)).size !== changes.length || changes.some(c => !profiles.some(p => p.id === c.id && p.connection))) throw invalid();
  const next: z.infer<typeof vault> = [];
  for (const p of profiles) {
    const config = p.connection;
    if (!config) continue;
    if (!destinations().includes(config.origin) ||
        ([gemini, "https://api.openai.com"].includes(config.origin) && p.protocol !== "chat") ||
        (config.origin === "https://api.anthropic.com" && p.protocol !== "messages")) throw invalid();
    const change = changes.find(c => c.id === p.id);
    const same = old.some(o => o.id === p.id && o.protocol === p.protocol && o.connection?.origin === config.origin);
    const sealed = change ? (change.key ? seal(identity, p, change.key) : undefined)
      : same ? previous.find(k => k.id === p.id)?.sealed : undefined;
    if (config.enabled && (!sealed || !canConnect(config.origin) || (p.region === "local" && config.origin !== localTestOrigin()) ||
        !p.purposes.some(k => k === "APP_BRIEF_TO_DRAFT" || k === "APP_SCHEMA_SUGGEST"))) throw invalid();
    if (sealed) next.push({ id: p.id, sealed });
  }
  const where = { tenant_id: tenantId, setting_key: keyName(env) };
  const data = { setting_value: next, updated_by: userId };
  await tx.tenant_settings.upsert({ where: { tenant_id_setting_key: where }, create: { ...where, ...data }, update: data });
}
