import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireAction } from "../applications/policy";
import { canonicalizeJson } from "../dynamicForms/canonicalJson";
import type { SyntheticGateway } from "./syntheticGateway";

// Offline evaluation. Callers must supply an already authenticated application membership.
type Scope = Parameters<SyntheticGateway["propose"]>[0];
type Draft = Parameters<SyntheticGateway["propose"]>[1];
const purpose = z.enum(["APP_BRIEF_TO_DRAFT.v1", "APP_SCHEMA_SUGGEST.v1"]);
const text = (max: number) => z.string().trim().min(1).max(max)
  .refine(value => !/password|api[_ ]?key|secret|mật khẩu|lương|salary/i.test(value.normalize("NFC")));
const spec = z.object({
  name: text(64), instructions: text(800), example: text(400), purpose,
  scenario: z.enum(["PAYMENT", "PURCHASE", "TRAVEL"]), enabled: z.boolean(), builders: z.boolean(),
}).strict();
type Spec = z.infer<typeof spec>;
type Skill = Spec & { id: string; version: number; context: "synthetic-scenario"; tool: "suggest-fields";
  output: "add-fields.v1"; hash: string };
const reference = z.object({ id: z.string().uuid(), version: z.number().int().safe().positive() }).strict();

type Administrator = Pick<Scope, "actor" | "tenant" | "environment" | "allowed"> & {
  role: string; permissions: string[];
};
function partition(scope: Administrator | Scope) {
  if (!Number.isSafeInteger(scope.tenant) || scope.tenant < 1 || !Number.isSafeInteger(scope.actor) || scope.actor < 1 ||
    !["DEV", "TEST"].includes(scope.environment)) throw new Error("SKILL_SCOPE_DENIED");
  return JSON.stringify([scope.tenant, scope.environment]);
}

// Versions and permissions are process-local. No model-generated tool name, endpoint or authorization is accepted.
export class SkillRegistry {
  private readonly records = new Map<string, Map<string, Skill>>();
  constructor(private readonly gateway: SyntheticGateway) {}

  list(scope: Scope) {
    requireAction(scope.role, "edit");
    if (!scope.app?.trim() || scope.app.length > 128) throw new Error("SKILL_SCOPE_DENIED");
    const values = this.records.get(partition(scope));
    return structuredClone([...(values?.values() ?? [])].filter(skill => scope.allowed.includes(skill.purpose)
      && skill.enabled && skill.builders));
  }

  save(scope: Administrator, raw: unknown, previous?: unknown) {
    if (scope.role !== "super_admin" && !(scope.role === "admin" && Array.isArray(scope.permissions)
      && scope.permissions.includes("settings:read") && scope.permissions.includes("settings:update"))) {
      throw new Error("SKILL_ADMIN_REQUIRED");
    }
    const key = partition(scope);
    const value = spec.parse(raw);
    if (!scope.allowed.includes(value.purpose)) throw new Error("SKILL_SCOPE_DENIED");
    const collection = this.records.get(key) ?? new Map<string, Skill>();
    const ref = previous === undefined ? null : reference.parse(previous);
    const old = ref ? collection.get(ref.id) : undefined;
    if (ref && (!old || old.version !== ref.version || !scope.allowed.includes(old.purpose))) throw new Error("STALE_SKILL");
    if (!old && (collection.size >= 40 || (!this.records.has(key) && this.records.size >= 128))) throw new Error("SKILL_CAPACITY");
    if ([...collection.values()].some(item => item.id !== old?.id &&
      item.name.normalize("NFC").toLowerCase() === value.name.normalize("NFC").toLowerCase())) throw new Error("SKILL_DUPLICATE");
    const row = { ...value, id: old?.id ?? randomUUID(), version: (old?.version ?? 0) + 1,
      context: "synthetic-scenario", tool: "suggest-fields", output: "add-fields.v1" } as const;
    const skill = { ...row, hash: canonicalizeJson({ key, row }).hash };
    collection.set(row.id, skill);
    this.records.set(key, collection);
    return structuredClone(skill);
  }

  async propose(scope: Scope, draft: Draft, raw: unknown, signal?: AbortSignal) {
    const request = reference.extend({ operationId: z.string().uuid(), entity: z.string().max(80),
      draftVersion: z.number().int().safe().nonnegative(), draftHash: z.string().regex(/^[0-9a-f]{64}$/) }).strict().parse(raw);
    const lookup = () => {
      const skill = this.list(scope).find(s => s.id === request.id);
      if (!skill?.enabled || skill.version !== request.version) throw new Error("SKILL_UNAVAILABLE");
      return skill;
    };
    const skill = lookup();
    const result = await this.gateway.propose(scope, draft, { operationId: request.operationId,
      purpose: skill.purpose, scenario: skill.scenario, entity: request.entity,
      version: request.draftVersion, hash: request.draftHash }, signal, { hash: skill.hash, verify: () => {
      if (lookup().hash !== skill.hash) throw new Error("STALE_SKILL");
    } });
    if (lookup().hash !== skill.hash) throw new Error("STALE_SKILL");
    return { ...result, skill: { id: skill.id, version: skill.version, hash: skill.hash } };
  }
}
