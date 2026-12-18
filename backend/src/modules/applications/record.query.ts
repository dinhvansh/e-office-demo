import { createHmac, timingSafeEqual } from "node:crypto";
import { ApiError } from "../../core/errors/api-error";
import { canonicalizeJson } from "../dynamicForms/canonicalJson";
import { requireAction } from "./policy";
import type { Entity, Field } from "./manifest";
import { numericTypes, parseField } from "./record.validation";

export type Scope = { tenantId: number; appId: string; environment: string; userId: number; role: string; releaseId: string };
export type ListOptions = {
  limit?: number; cursor?: string; sort?: string; direction?: "asc" | "desc";
  filter?: string; value?: string; includeInactive?: boolean;
};

export function recordScope(ctx: Scope, entity: Entity, write = false, includeInactive = false) {
  requireAction(ctx.role, "records");
  if (includeInactive && !entity.master) throw ApiError.badRequest("Unsupported record state", "APP_QUERY_INVALID");
  if (entity.master && (write || includeInactive)) requireAction(ctx.role, "steward");
  return { tenant_id: ctx.tenantId, app_id: ctx.appId, environment: ctx.environment, entity_key: entity.key,
    ...(entity.master ? { state: includeInactive ? { in: ["ACTIVE", "INACTIVE"] } : "ACTIVE" } :
      { owner_id: ctx.userId, state: "DRAFT" }) };
}

export function indexedField(entity: Entity, key: string, numericOnly = false) {
  const field = entity.fields.find(f => f.key === key);
  if (!field?.indexed || field.sensitive || (numericOnly && !numericTypes.has(field.type))) {
    throw ApiError.badRequest("Unavailable query field", "APP_QUERY_FIELD_UNAVAILABLE");
  }
  return field;
}

export function projection(field: Field, value: unknown) {
  if (numericTypes.has(field.type)) return { decimal_value: String(value) };
  if (field.type === "DATE" || field.type === "DATETIME") return { date_value: new Date(String(value)) };
  if (field.type === "BOOLEAN") return { boolean_value: value as boolean };
  return { text_value: String(value) };
}

function filterValue(field: Field, raw: string) {
  let value: unknown = raw;
  if (field.type === "INTEGER" && /^-?(?:0|[1-9]\d*)$/.test(raw)) value = Number(raw);
  if (field.type === "BOOLEAN" && (raw === "true" || raw === "false")) value = raw === "true";
  return parseField(field.type === "COMPUTED" ? { ...field, type: "DECIMAL" } : field, value);
}

export function planList(ctx: Scope, entity: Entity, options: ListOptions) {
  const { filter, value, sort, limit = 25, direction = "asc", includeInactive = false } = options;
  const scope = recordScope(ctx, entity, false, includeInactive);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !["asc", "desc"].includes(direction) ||
      (filter === undefined) !== (value === undefined) || (value !== undefined && typeof value !== "string")) {
    throw ApiError.badRequest("Invalid query options", "APP_QUERY_INVALID");
  }
  const order = sort === undefined ? null : indexedField(entity, sort);
  const field = filter === undefined ? null : indexedField(entity, filter);
  const match = field ? filterValue(field, value!) : null;
  const digest = canonicalizeJson({
    scope, subject: ctx.userId, role: ctx.role, release: ctx.releaseId, direction,
    sort: sort ?? null, filter: filter ?? null, match,
  }).hash;
  return { scope, order, field, match, digest, direction, limit };
}

// Carry only an authenticated tie-breaker. Re-read the anchor inside the current policy scope.
export function cursorFor(secret: string, digest: string, id: string, version: number) {
  const anchor = id + "." + version;
  const tag = createHmac("sha256", secret).update("app-record-v1:" + digest + ":" + anchor).digest("base64url");
  return anchor + "." + tag;
}

export function readCursor(secret: string, digest: string, cursor: string) {
  const reject = () => ApiError.badRequest("Invalid record cursor", "APP_CURSOR_INVALID");
  if (typeof cursor !== "string" || cursor.length > 92) throw reject();
  const match = /^([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\.([1-9]\d{0,9})\.([A-Za-z0-9_-]{43})$/.exec(cursor);
  if (!match || Number(match[2]) > 2147483647) throw reject();
  const [, id, version] = match;
  const expected = cursorFor(secret, digest, id, Number(version));
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(cursor))) throw reject();
  return { id, version: Number(version) };
}
