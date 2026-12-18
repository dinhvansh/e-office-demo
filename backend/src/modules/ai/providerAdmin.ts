import { z } from "zod";
import { prisma } from "../../config/prisma";
import { authorizeAdmin, denied, invalid, type Session } from "./library";
import { canConnect, gemini, type Tx } from "./providerSecrets";

const request = z.strictObject({ origin: z.string().max(255), protocol: z.enum(["chat", "messages"]),
  key: z.string().regex(/^[!-~]{8,1024}$/) });
// Compatible gateways can include both data and a second, verbose model catalogue.
const maxCatalogueBytes = 2 * 1024 * 1024;
const response = z.object({ data: z.array(z.object({ id: z.string() })).max(2000) });
export async function discover(session: Session, body: unknown) {
  const input = request.safeParse(body);
  if (!input.success) throw invalid();
  const { origin, key, protocol } = input.data;
  await prisma.$transaction(tx => authorizeAdmin(tx, session));
  if (!canConnect(origin) ||
      ([gemini, "https://api.openai.com"].includes(origin) && protocol !== "chat") ||
      (origin === "https://api.anthropic.com" && protocol !== "messages")) throw denied();
  const headers: Record<string, string> = protocol === "chat" ? { authorization: "Bearer " + key }
    : { "x-api-key": key, "anthropic-version": "2023-06-01" };
  try {
    const res = await fetch(origin + (origin === gemini ? "/v1beta/openai/models" : "/v1/models"), { headers, redirect: "error", signal: AbortSignal.timeout(10000) });
    if (!res.ok || !res.body) { await res.body?.cancel(); throw invalid(); }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const item = await reader.read();
        if (item.done) break;
        total += item.value.length;
        if (total > maxCatalogueBytes) throw invalid();
        chunks.push(item.value);
      }
    } finally { await reader.cancel(); }
    const ids = response.parse(JSON.parse(Buffer.concat(chunks).toString("utf8"))).data.map(m => m.id)
      .filter(id => /^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,127}$/.test(id) && !id.includes(key));
    return [...new Set(ids)].sort();
  } catch { throw invalid(); }
}

export async function recentCalls(tx: Tx, tenantId: number, env: string) {
  const rows = await tx.dynamic_form_audit_events.findMany({ where: { tenant_id: tenantId, aggregate_type: "ai_call",
    event: { in: ["ai_completed", "ai_failed"] }, metadata_json: { path: ["environment"], equals: env } },
    orderBy: { created_at: "desc" }, take: 30, select: { id: true, created_at: true, event: true, metadata_json: true } });
  return rows.map(row => {
    const m = row.metadata_json as { profile: string; input?: number; output?: number; costMicros?: number };
    return { id: row.id, date: row.created_at, event: row.event, profile: m.profile,
      tokens: (m.input ?? 0) + (m.output ?? 0), micros: m.costMicros ?? 0 };
  });
}
