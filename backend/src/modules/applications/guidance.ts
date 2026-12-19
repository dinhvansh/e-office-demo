import { z } from "zod";
import type { Field } from "./manifest";

export const identifier = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/).refine(k => !["constructor", "prototype"].includes(k));
export const caption = z.string().trim().min(1).max(160).regex(/^[^<>{}\p{Cc}]+$/u)
  .refine(v => !/https?:|@|bearer\s|api[_ -]?key|password|mật khẩu|agt_|sk-/i.test(v));
const clause = z.strictObject({ field: identifier, op: z.enum(["eq", "ne", "gt", "gte", "lt", "lte"]),
  value: z.union([z.number().finite().safe(), z.boolean(), caption]) });
export const guide = z.strictObject({
  entity: identifier,
  steps: z.array(z.strictObject({ kind: z.enum(["APPROVAL", "NOTIFY", "EMAIL", "HTTPS"]), target: caption,
    when: z.array(clause).max(6).default([]), match: z.enum(["ALL", "ANY"]).default("ALL"), otherwise: caption.optional() })).max(16).default([]),
  mappings: z.array(z.strictObject({ anchor: identifier, field: identifier })).max(60).default([]),
  checklist: z.array(caption).max(12).default([]),
  roles: z.array(caption).max(8).default([]),
});
export type Guide = z.infer<typeof guide>;
export function validGuide(g: Guide, fields: Map<string, Field>) {
  const visible = (key: string) => {
    const f = fields.get(key);
    return f && !f.sensitive && !["ARRAY", "REFERENCE", "MULTI_CHOICE"].includes(f.type) ? f : undefined;
  };
  if (new Set(g.mappings.map(m => m.anchor)).size !== g.mappings.length || g.mappings.some(m => !visible(m.field))) return false;
  return g.steps.every(step => (!step.otherwise || step.when.length) && step.when.every(test => {
    const f = visible(test.field);
    if (!f) return false;
    if (["INTEGER", "DECIMAL", "MONEY", "COMPUTED"].includes(f.type)) return typeof test.value === "number";
    if (!["eq", "ne"].includes(test.op)) return false;
    if (f.type === "BOOLEAN") return typeof test.value === "boolean";
    return typeof test.value === "string" && (!f.choices || f.choices.includes(test.value));
  }));
}
