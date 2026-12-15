import { createHmac } from "node:crypto";
import type { Request, RequestHandler, Response } from "express";
import { ipKeyGenerator } from "express-rate-limit";
import type Redis from "ioredis";
import { env } from "../config/env";
import { redis } from "../config/redis";

// One cluster slot per group. A denial never consumes the other buckets.
const admit = `
local wait = 0
for i,key in ipairs(KEYS) do
  local used = tonumber(redis.call('GET', key) or '0')
  if used >= tonumber(ARGV[i]) then
    wait = math.max(wait, redis.call('PTTL', key), 1)
  end
end
if wait > 0 then return wait end
for _,key in ipairs(KEYS) do
  if redis.call('INCR',key) == 1 then redis.call('PEXPIRE',key,60000) end
end
return 0`;

type Bucket = [string, number];
const digest = (value: string) => createHmac("sha256", env.JWT_SECRET).update("quota:" + value).digest("hex");

export async function takeQuota(client: Pick<Redis, "eval">, group: string, buckets: Bucket[]) {
  const keys = buckets.map(([key]) => "eo:q1:{" + digest(group) + "}:" + digest(key));
  const result = await client.eval(admit, keys.length, ...keys, ...buckets.map(([, limit]) => limit));
  if (typeof result !== "number" || !Number.isSafeInteger(result) || result < 0) throw new Error("Invalid quota result");
  return result;
}

const client = redis.duplicate({ lazyConnect: true, connectTimeout: 1000, commandTimeout: 1500,
  maxRetriesPerRequest: 1, autoResendUnfulfilledCommands: false });
client.on("error", () => { /* Handled by the request boundary. */ });

async function charge(res: Response, group: string, buckets: Bucket[]) {
  try {
    const delay = await takeQuota(client, group, buckets);
    if (!delay) return true;
    res.setHeader("Retry-After", Math.ceil(delay / 1000));
    res.status(429).json({ success: false, error: { code: "QUOTA_EXCEEDED", message: "Try again later" } });
  } catch {
    res.status(503).json({ success: false, error: { code: "QUOTA_UNAVAILABLE", message: "Try again later" } });
  }
  return false;
}

export const sharedLoginQuota: RequestHandler = async (req, res, next) => {
  if (env.SHARED_QUOTAS_ENABLED !== "true") return next();
  const ip = ipKeyGenerator(req.ip || "unknown");
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (await charge(res, "login:" + ip, [["ip", 60], ["account:" + email, 10]])) next();
};

const admitted = new WeakSet<Request>();
export async function allowPrincipal(req: Request, res: Response, tenant: number, user: number, tokenId?: string) {
  if (env.SHARED_QUOTAS_ENABLED !== "true" || admitted.has(req)) return true;
  const buckets: Bucket[] = [["tenant", 1200], ["user:" + user, 240]];
  if (tokenId) buckets.push(["token:" + tokenId, 100]);
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) buckets.push(["write:" + user, 60]);
  if (!await charge(res, "tenant:" + tenant, buckets)) return false;
  admitted.add(req);
  return true;
}

export function closeQuotaClient() { client.disconnect(); }
