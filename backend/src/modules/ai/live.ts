import { designRequest, designPrompt, type DesignContext } from "./designer";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { inApp, type open } from "../applications/application.service";
import { requireAction } from "../applications/policy";
import { dynamicFormAuditService } from "../dynamicForms/dynamicFormAudit.service";
import { authorizeAdmin, denied, invalid, lockedSetting, readLibrary, stale, type Session } from "./library";
import { canConnect, destinations, externalEnabled, localTestOrigin, readKeys, unlock, type Tx } from "./providerSecrets";
import { loopbackTransport, providerTransport, routeSuggestion } from "./providerRouter";

type Context = Parameters<typeof open>[0];
const designEnabled = (origin: string) => origin === localTestOrigin() || process.env.AI_BRIEF_ENABLED === "true";
const purpose = z.enum(["APP_BRIEF_TO_DRAFT", "APP_SCHEMA_SUGGEST"]);
export const liveInput = z.strictObject({
  operationId: z.string().uuid(), profile: z.string().regex(/^[A-Z][A-Z0-9_]{1,31}$/),
  version: z.number().int().nonnegative(), purpose, scenario: z.union([z.enum(["PAYMENT", "PURCHASE", "TRAVEL"]), designRequest]),
});
type Input = z.infer<typeof liveInput>;
type Target = { appId: string; environment: string };
type Scope = Session & { env: string; target?: Target };
const usageSchema = z.strictObject({ day: z.string(), count: z.number().int().nonnegative(), micros: z.number().int().nonnegative() });
export async function meter(tx: Tx, tenantId: number, env: string, write = false) {
  const day = new Date().toISOString().slice(0, 10);
  const initial = { day, count: 0, micros: 0 };
  const usage = usageSchema.parse(await lockedSetting(tx, tenantId, "ai.usage." + env, initial, write));
  return usage.day === day ? usage : initial;
}
async function saveMeter(tx: Tx, s: Scope, value: z.infer<typeof usageSchema>) {
  await tx.tenant_settings.update({ where: { tenant_id_setting_key: { tenant_id: s.tenantId, setting_key: "ai.usage." + s.env } },
    data: { setting_value: value, updated_by: s.userId } });
}
function authorized<T>(s: Scope, run: (tx: Tx, hash: string, ctx?: Context) => Promise<T>) {
  if (s.target) return inApp({ ...s, session: true }, s.target, false, async ctx => {
    requireAction(ctx.actor.role, "edit");
    const base = ctx.app.draft ?? ctx.app.active;
    if (!base || s.env !== ctx.app.scope.environment) throw denied();
    return run(ctx.tx, base.hash, ctx);
  });
  return prisma.$transaction(async tx => { await authorizeAdmin(tx, s); return run(tx, "probe"); });
}
export async function available({ tx, app, actor }: Context) {
  requireAction(actor.role, "edit");
  if (!externalEnabled()) return [];
  const { policy } = await readLibrary(tx, app.scope.tenantId, app.scope.environment);
  return policy.profiles.filter(p => p.connection?.enabled && canConnect(p.connection.origin))
    .map(p => ({ id: p.id, design: designEnabled(p.connection!.origin), purposes: p.purposes.filter(k => purpose.safeParse(k).success), version: policy.version }));
}

export async function runLive(s: Scope, input: Input) {
  if (!externalEnabled()) throw denied();
  const { tenantId, userId, env } = s;
  const audit = { tenantId, actorId: userId, aggregateType: "ai_call", aggregateId: input.operationId };
  const meta = { environment: env, appId: s.target?.appId ?? null, profile: input.profile, purpose: input.purpose, policyVersion: input.version };
  const brief = typeof input.scenario === "object" ? input.scenario : null;
  const start = await authorized(s, async (tx, hash, ctx) => {
    const { policy, skills } = await readLibrary(tx, tenantId, env);
    if (policy.version !== input.version) throw stale();
    const p = policy.profiles.find(x => x.id === input.profile && x.purposes.includes(input.purpose));
    if (!p?.connection?.enabled || !canConnect(p.connection.origin)) throw denied();
    let design: DesignContext | undefined;
    if (brief) {
      if (!ctx || !designEnabled(p.connection.origin)) throw denied();
      const base = ctx.app.draft ?? ctx.app.active;
      if (!base || brief.version !== (ctx.app.draft?.lock_version ?? 0) || brief.activeId !== (ctx.app.active?.id ?? null)) throw stale();
      const skill = skills.find(k => k.id === brief.skillId && k.version === brief.skillVersion && k.enabled && k.kind === input.purpose);
      if (brief.skillId && !skill) throw denied();
      design = { manifest: base.manifest, request: brief, presets: skill?.presets ?? [] };
      if (Buffer.byteLength(designPrompt(design), "utf8") > 8000) throw invalid();
    }
    const saved = (await readKeys(tx, tenantId, env)).find(k => k.id === p.id);
    if (!saved) throw invalid();
    const secret = unlock({ tenantId, env }, p, saved.sealed);
    const auth: Record<string, string> = p.protocol === "chat" ? { authorization: "Bearer " + secret }
      : { "x-api-key": secret, "anthropic-version": "2023-06-01" };
    const binding = { id: p.id, region: p.region, protocol: p.protocol, ...p.connection,
      transport: p.connection.origin === localTestOrigin() ? loopbackTransport(5481, auth) : providerTransport(p.connection.origin, new Set(destinations()), auth) };
    const usage = await meter(tx, tenantId, env, true);
    const max = 4096 * (binding.inputMicros + binding.outputMicros);
    if (usage.count >= policy.quota || usage.micros + max > policy.budgetCents * 10000) throw denied();
    if (await tx.dynamic_form_audit_events.findFirst({ where: { tenant_id: tenantId, aggregate_type: "ai_call",
      aggregate_id: input.operationId, event: "ai_reserved" } })) throw stale();
    await saveMeter(tx, s, { ...usage, count: usage.count + 1, micros: usage.micros + max });
    await dynamicFormAuditService.record(tx, { ...audit, event: "ai_reserved", metadata: { ...meta, max } });
    return { policy, binding, hash, design, day: usage.day, max };
  });
  let result: Awaited<ReturnType<typeof routeSuggestion>>;
  try {
    result = await routeSuggestion(start.policy, [start.binding], input.purpose, typeof input.scenario === "string" ? input.scenario : start.design!,
      async amount => amount === start.max, AbortSignal.timeout(brief ? 92000 : 32000));
  } catch {
    await dynamicFormAuditService.record(prisma, { ...audit, event: "ai_failed", metadata: meta });
    throw ApiError.badRequest("Provider unavailable or response rejected", "AI_REQUEST_FAILED");
  }
  return authorized(s, async (tx, hash, ctx) => {
    const { policy, skills } = await readLibrary(tx, tenantId, env);
    if (brief && (!ctx || !designEnabled(start.binding.origin) || brief.version !== (ctx.app.draft?.lock_version ?? 0)
        || brief.activeId !== (ctx.app.active?.id ?? null) || (brief.skillId && !skills.some(k => k.id === brief.skillId &&
          k.version === brief.skillVersion && k.enabled && k.kind === input.purpose)))) throw stale();
    if (!externalEnabled() || policy.version !== input.version || hash !== start.hash) throw stale();
    const usage = await meter(tx, tenantId, env, true);
    if (usage.day === start.day) await saveMeter(tx, s, { ...usage, micros: usage.micros - start.max + result.costMicros });
    await dynamicFormAuditService.record(tx, { ...audit, event: "ai_completed", metadata: { ...meta, hash, fields: result.fields, input: result.input, output: result.output, costMicros: result.costMicros, elapsedMs: result.elapsedMs,
      ...(brief ? { mode: brief.mode, entity: brief.entity, revision: brief.version, activeId: brief.activeId, task: brief.skillId ?? input.purpose, taskVersion: brief.skillVersion ?? 1, designHash: "designHash" in result ? result.designHash : null } : {}) } });
    return { ...result, operationId: input.operationId, external: true };
  });
}
