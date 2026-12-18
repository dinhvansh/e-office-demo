import { connection, replacements, updateKeys } from "./providerSecrets";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { ApiError } from "../../core/errors/api-error";
import { dynamicFormAuditService } from "../dynamicForms/dynamicFormAudit.service";
import { canonicalizeJson } from "../dynamicForms/canonicalJson";

export const environment = z.enum(["DEV", "TEST"]);
export const kinds = ["APP_BRIEF_TO_DRAFT", "APP_SCHEMA_SUGGEST", "WORKFLOW_PLAN_SUGGEST",
  "TEMPLATE_MAPPING_SUGGEST", "FORMULA_SUGGEST", "DOCUMENT_SUMMARY", "COMPILER_ERROR_EXPLAIN"] as const;
const reserved = ["Phác thảo trường từ mô tả", "Bổ sung trường cho biểu mẫu", "Thiết kế quy trình",
  "Liên kết trường DOCX", "Gợi ý công thức", "Tóm tắt văn bản", "Giải thích lỗi cấu hình"];
const normalize = (s: string) => s.trim().normalize("NFC").toLowerCase();
const safe = (max: number) => z.string().trim().min(1).max(max).refine(s =>
  !/mật khẩu|lương|password|secret|salary|api[_ -]?key|ignore previous|bỏ qua.*(?:lệnh|quy tắc)|bearer\s|sk-[a-z0-9]{12}/i.test(normalize(s)));
const version = z.number().int().min(0).max(2147483646);
export const skill = z.strictObject({
  id: z.string().uuid().toLowerCase(), version, enabled: z.boolean(), name: safe(64), kind: z.enum(kinds),
  instructions: safe(800), example: safe(400), threshold: z.string().regex(/^(?:[1-9]\d{0,14})?$/),
  approver: z.union([z.literal(""), safe(80)]),
  presets: z.array(z.enum(["invoice_number", "cost_center", "amount_vnd", "has_flight"])).max(4),
}).refine(s => new Set(s.presets).size === s.presets.length && (!s.presets.length || kinds.slice(0, 2).includes(s.kind))
  && (s.kind === "WORKFLOW_PLAN_SUGGEST" ? !!s.threshold && !!s.approver : !s.threshold && !s.approver)
  && !reserved.some(name => normalize(name) === normalize(s.name)));
export const policy = z.strictObject({
  version, quota: z.number().int().min(0).max(10000), budgetCents: z.number().int().min(0).max(1000000),
  profiles: z.array(z.strictObject({
    id: z.string().regex(/^[A-Z][A-Z0-9_]{1,31}$/), protocol: z.enum(["chat", "messages"]),
    region: z.string().regex(/^[a-z0-9-]{2,32}$/), retention: z.literal("none"),
    connection: connection.optional(), purposes: z.array(z.enum(kinds)).min(1).max(7),
  })).max(8),
}).refine(p => new Set(p.profiles.map(x => x.id)).size === p.profiles.length &&
  p.profiles.every(x => new Set(x.purposes).size === x.purposes.length));
const library = z.strictObject({ skills: z.array(skill).max(40), policy });
export type Library = z.infer<typeof library>;
export type Session = { tenantId: number; userId: number };
type Tx = Prisma.TransactionClient;
const empty: Library = { skills: [], policy: { version: 0, quota: 100, budgetCents: 0, profiles: [] } };
export const denied = () => ApiError.forbidden("AI access denied", "AI_DENIED");
export const stale = () => ApiError.conflict("Reload changed configuration", "AI_STALE");
export const invalid = () => ApiError.badRequest("Invalid AI configuration", "AI_INVALID");

export async function authorizeAdmin(tx: Tx, { tenantId, userId }: Session) {
  const [user] = await tx.$queryRaw<{ role: string | null }[]>`SELECT u.role FROM tenants t JOIN users u ON t.id=u.tenant_id
    WHERE t.id=${tenantId} AND u.id=${userId} AND t.status='active' AND u.status='active' FOR SHARE OF t,u`;
  if (!user) throw denied();
  if (user.role?.toLowerCase() === "super_admin") return;
  const grants = await tx.$queryRaw<{ name: string; action: string | null }[]>`SELECT r.name,p.action FROM user_roles ur
    JOIN roles r ON r.id=ur.role_id JOIN role_permissions rp ON rp.role_id=r.id JOIN permissions p ON p.id=rp.permission_id
    WHERE ur.user_id=${userId} AND r.tenant_id=${tenantId} AND p.resource='settings' FOR SHARE OF ur,r,rp,p`;
  const [admin] = await tx.$queryRaw<{ id: number }[]>`SELECT r.id FROM user_roles ur JOIN roles r ON r.id=ur.role_id
    WHERE r.tenant_id=${tenantId} AND ur.user_id=${userId} AND r.name='Admin' FOR SHARE OF ur,r`;
  if ((!admin && user.role?.toLowerCase() !== "admin") ||
      !["read", "update"].every(a => grants.some(g => g.action === a))) throw denied();
}

export async function lockedSetting(tx: Tx, tenantId: number, key: string, initial: Prisma.InputJsonValue, write: boolean) {
  if (write) await tx.tenant_settings.createMany({ data: [{ tenant_id: tenantId, setting_key: key, setting_value: initial }], skipDuplicates: true });
  const [row] = await tx.$queryRaw<{ setting_value: unknown }[]>`SELECT setting_value FROM tenant_settings
    WHERE tenant_id=${tenantId} AND setting_key=${key} ${write ? Prisma.sql`FOR UPDATE` : Prisma.sql`FOR SHARE`}`;
  return row ? row.setting_value : initial;
}
export async function readLibrary(tx: Tx, tenantId: number, env: string, write = false) {
  if (!environment.safeParse(env).success) throw denied();
  const result = library.safeParse(await lockedSetting(tx, tenantId, "ai.library." + env, empty, write));
  if (!result.success) throw ApiError.internal("Invalid stored library");
  return result.data;
}
export async function changeLibrary(tx: Tx, session: Session, env: string, id: string, body: unknown) {
  const { tenantId, userId } = session;
  const state = await readLibrary(tx, tenantId, env, true);
  const beforeHash = canonicalizeJson(state).hash;
  if (id === "policy") {
    const input = z.strictObject({ policy, credentials: replacements }).safeParse(body);
    const parsed = policy.safeParse(input.success ? input.data.policy : body);
    if (!parsed.success) throw invalid();
    if (parsed.data.version !== state.policy.version) throw stale();
    await updateKeys(tx, { tenantId, env }, userId, state.policy.profiles, parsed.data.profiles,
      input.success ? input.data.credentials : []);
    state.policy = { ...parsed.data, version: parsed.data.version + 1 };
  } else {
    const parsed = skill.safeParse(body);
    if (!parsed.success || parsed.data.id !== id) throw invalid();
    const next = parsed.data;
    const old = state.skills.find(s => s.id === id);
    if (next.version !== (old?.version ?? 0)) throw stale();
    if (state.skills.some(s => s.id !== id && normalize(s.name) === normalize(next.name))) throw stale();
    if (!old && state.skills.length >= 40) throw invalid();
    next.version++;
    if (old) Object.assign(old, next);
    else state.skills.push(next);
  }
  await tx.tenant_settings.update({ where: { tenant_id_setting_key: { tenant_id: tenantId, setting_key: "ai.library." + env } },
    data: { setting_value: state, updated_by: userId } });
  await dynamicFormAuditService.record(tx, { tenantId, actorId: userId, aggregateId: id, aggregateType: "ai_configuration",
    event: "ai_configuration_updated", beforeHash, afterHash: canonicalizeJson(state).hash, metadata: { environment: env, version: state.policy.version } });
  return state;
}
