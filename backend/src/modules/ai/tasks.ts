import { externalEnabled } from "./providerSecrets";
import { z } from "zod";
import { ApiError } from "../../core/errors/api-error";
import { canonicalizeJson } from "../dynamicForms/canonicalJson";
import { requireAction } from "../applications/policy";
import { compileManifest, diffManifest } from "../applications/manifest";
import { makeDraft } from "../applications/lifecycle";
import { binding, type open } from "../applications/application.service";
import { denied, invalid, kinds, readLibrary, stale } from "./library";

type Context = Parameters<typeof open>[0];
const catalogue = {
  supplier: { label: "Nhà cung cấp", type: "TEXT" }, budget: { label: "Ngân sách", type: "MONEY", currency: "VND" },
  destination: { label: "Điểm đến", type: "TEXT" }, has_flight: { label: "Đăng ký vé máy bay", type: "BOOLEAN" },
  payment_note: { label: "Nội dung thanh toán", type: "TEXT" }, invoice_number: { label: "Số hóa đơn", type: "TEXT" },
  cost_center: { label: "Mã trung tâm chi phí", type: "TEXT" }, amount_vnd: { label: "Số tiền", type: "MONEY", currency: "VND" },
} as const;
type Key = keyof typeof catalogue;
export const proposal = z.strictObject({
  design: z.record(z.string(), z.unknown()).optional(),
  generationId: z.string().uuid().optional(), operationId: z.string().uuid(), taskId: z.string().max(64), version: z.number().int().positive(),
  lock_version: z.number().int().nonnegative(), activeId: z.string().uuid().nullable(),
  entity: z.string().regex(/^[a-z][a-z0-9_]{0,79}$/), fields: z.array(z.string().regex(/^[a-z][a-z0-9_]{0,79}$/)).max(24),
});
export async function tasks({ tx, actor, app }: Context) {
  requireAction(actor.role, "edit");
  const state = await readLibrary(tx, app.scope.tenantId, app.scope.environment);
  return state.skills.filter(s => s.enabled).map(({ id, name, kind, version, threshold, approver, presets }) =>
    ({ id, name, kind, version, threshold, approver, presets }));
}

export async function checkProposal(ctx: Context, input: z.infer<typeof proposal>) {
  const { tx, actor, app } = ctx;
  requireAction(actor.role, "edit");
  const { tenantId, appId, environment } = app.scope;
  const state = await readLibrary(tx, tenantId, environment);
  const task = state.skills.find(s => s.id === input.taskId && s.enabled);
  const purpose = task?.kind ?? input.taskId;
  if ((!task && !kinds.slice(0, 2).some(k => k === input.taskId)) ||
      !kinds.slice(0, 2).some(k => k === purpose) || (task?.version ?? 1) !== input.version) throw denied();
  const base = app.draft ?? app.active;
  if (!base || (app.draft?.lock_version ?? 0) !== input.lock_version || (app.active?.id ?? null) !== input.activeId) throw stale();
  let attribution = { profile: "local", costCents: 0, tokens: 0 };
  const copy = input.design ? compileManifest(input.design).manifest : structuredClone(base.manifest);
  if (input.design && !input.generationId) throw invalid();
  if (!input.design && (!input.fields.length || input.fields.length > 8 || input.fields.some(k => !Object.prototype.hasOwnProperty.call(catalogue, k)))) throw invalid();
  if (input.generationId) {
    const event = await tx.dynamic_form_audit_events.findFirst({ where: { tenant_id: tenantId, actor_id: actor.userId,
      aggregate_type: "ai_call", aggregate_id: input.generationId, event: "ai_completed" } });
    const proof = event?.metadata_json as { environment: string; appId: string; purpose: string; policyVersion: number;
      mode?: string; entity?: string; revision?: number; activeId?: string | null; task?: string; taskVersion?: number; designHash?: string;
      hash: string; profile: string; fields: string[]; costMicros: number; input: number; output: number } | undefined;
    if (!externalEnabled() || !proof || proof.environment !== environment || proof.appId !== appId ||
        proof.purpose !== purpose || proof.policyVersion !== state.policy.version || proof.hash !== base.hash ||
        input.fields.some(key => !proof.fields.includes(key) && !task?.presets.some(k => k === key))) throw stale();
    if (input.design ? proof.mode !== "DESIGN" || proof.entity !== input.entity || proof.revision !== input.lock_version ||
      proof.activeId !== input.activeId || proof.task !== input.taskId || proof.taskVersion !== input.version ||
      proof.designHash !== canonicalizeJson(copy).hash || JSON.stringify(input.fields) !== JSON.stringify(proof.fields)
      : !!proof.mode) throw stale();
    attribution = { profile: proof.profile, costCents: proof.costMicros / 10000, tokens: proof.input + proof.output };
  }
  const entity = copy.entities.find(e => e.key === input.entity);
  const form = copy.forms.find(f => f.entity === input.entity);
  const allowed: string[] = ["supplier", "budget", "destination", "has_flight", "payment_note", ...(task?.presets ?? [])];
  if (!entity || !form?.sections[0] || new Set(input.fields).size !== input.fields.length) throw invalid();
  if (!input.design) for (const key of input.fields) {
    const field = catalogue[key as Key];
    if (!allowed.includes(key) || entity.fields.some(f => f.key === key ||
      f.label.trim().normalize("NFC").toLowerCase() === field.label.toLowerCase())) throw invalid();
    entity.fields.push({ ...field, key, required: false });
    form.sections[0].fields.push(key);
    for (const view of copy.views ?? []) if (view.type === "FORM" && view.entity === input.entity) view.fields.push(key);
  }
  const candidate = makeDraft(app, actor, input.lock_version, copy, await binding(tx, ctx.subject, copy));
  if (!diffManifest(base.manifest, candidate.manifest).compatible) throw invalid();
  const fingerprint = canonicalizeJson({ input, hash: base.hash, actor: actor.userId, appId, tenantId, environment }).hash;
  const now = new Date();
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  // Serialize the tenant/environment counter across applications and processes.
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(${tenantId}::int, ${environment === "DEV" ? 7101 : 7102}::int)`;
  const where = { tenant_id: tenantId, environment, kind: "ai_checked" };
  const previous = await tx.platform_app_events.findFirst({ where: { ...where, app_id: appId, actor_id: actor.userId,
    metadata: { path: ["operationId"], equals: input.operationId } } });
  if (previous) {
    if ((previous.metadata as { fingerprint: string }).fingerprint !== fingerprint) throw stale();
    return previous.metadata;
  }
  const used = await tx.platform_app_events.count({ where: { ...where, created_at: { gte: day } } });
  if (used >= state.policy.quota) throw ApiError.forbidden("Daily quota exhausted", "AI_QUOTA");
  const metadata = { operationId: input.operationId, fingerprint, taskId: input.taskId, version: input.version, purpose,
    inputHash: base.hash, outputHash: candidate.hash, entity: input.entity, fields: input.fields, lockVersion: input.lock_version, resultVersion: candidate.lock_version,
    ...attribution, policyVersion: state.policy.version, compatible: true };
  await tx.platform_app_events.create({ data: { ...where, actor_id: actor.userId, app_id: appId, metadata } });
  return metadata;
}
