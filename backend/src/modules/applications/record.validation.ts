import { Prisma } from "@prisma/client";
import { ApiError } from "../../core/errors/api-error";
import { canonicalObject, type CanonicalJson } from "../dynamicForms/canonicalJson";
import type { ApplicationManifest, Entity, Field } from "./manifest";

export type Values = Record<string, CanonicalJson>;
export const numericTypes = new Set(["INTEGER", "DECIMAL", "MONEY", "COMPUTED"]);
// Multiplication can require twice the precision of a stored DECIMAL(38,12).
// A local constructor keeps PDF and signing arithmetic unaffected.
const Decimal = Prisma.Decimal.clone({ precision: 80, rounding: Prisma.Decimal.ROUND_HALF_EVEN });
const decimalText = /^-?(?:0|[1-9]\d{0,25})(?:\.\d{1,6})?$/;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
const instant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

function fail(key: string, reason = "TYPE"): never {
  throw ApiError.badRequest("Invalid record field", "APPLICATION_RECORD_INVALID", { field: key, reason });
}

export function resolveEntity(manifest: ApplicationManifest, key: string): Entity {
  const entity = manifest.entities.find(item => item.key === key);
  if (!entity) throw ApiError.notFound("Entity unavailable", "APPLICATION_ENTITY_NOT_FOUND");
  return entity;
}

function bounded(field: Field, value: Prisma.Decimal) {
  if (!value.isFinite() || value.abs().gte("1e26") ||
    (field.min !== undefined && value.lt(field.min)) || (field.max !== undefined && value.gt(field.max))) {
    fail(field.key, "RANGE");
  }
  return value.isZero() ? "0" : value.toFixed();
}

function cells(fields: Field[], source: Values, previous: Values = {}): Values {
  const byKey = new Map(fields.map(field => [field.key, field]));
  for (const key of Object.keys(source)) {
    const field = byKey.get(key);
    if (!field || field.sensitive || field.type === "COMPUTED") {
      throw ApiError.badRequest("Field is unavailable for assignment", "APPLICATION_FIELD_FORBIDDEN");
    }
  }
  const result: Values = {};
  // Evaluate controllers using their canonical values before checking dependent fields.
  for (const field of [...fields.filter(f => !f.visibleWhen), ...fields.filter(f => f.visibleWhen)]) {
    const { key, visibleWhen } = field;
    if (field.type === "COMPUTED" || field.sensitive) continue;
    if (visibleWhen && result[visibleWhen.field] !== visibleWhen.equals) {
      if (source[key] != null && source[key] !== "") fail(key, "HIDDEN");
      continue;
    }
    const value = Object.prototype.hasOwnProperty.call(source, key) ? source[key] : previous[key];
    if (value == null || value === "" || (typeof value === "string" && !value.trim())) {
      if (field.required || field.minRows) fail(key, "REQUIRED");
      continue;
    }
    result[key] = parseField(field, value);
  }
  return result;
}

export function parseField(field: Field, value: unknown): CanonicalJson {
  const key = field.key;
  switch (field.type) {
    case "TEXT": case "LONG_TEXT": {
      if (typeof value !== "string" || value.includes("\0")) fail(key);
      const text = value.trim().normalize("NFC");
      if (!text || text.length > (field.type === "TEXT" ? 1024 : 32000) ||
        ((field.indexed || field.unique) && Buffer.byteLength(text) > 512)) fail(key, "LENGTH");
      return text;
    }
    case "INTEGER":
      if (typeof value !== "number" || !Number.isSafeInteger(value)) fail(key);
      bounded(field, new Decimal(value));
      return value;
    case "MONEY": case "DECIMAL":
      if (typeof value !== "string" || !decimalText.test(value)) fail(key);
      return bounded(field, new Decimal(value));
    case "BOOLEAN":
      if (typeof value !== "boolean") fail(key);
      return value;
    case "CHOICE":
      if (typeof value !== "string" || !field.choices?.includes(value)) fail(key, "CHOICE");
      return value;
    case "MULTI_CHOICE":
      if (!Array.isArray(value) || (field.required && !value.length) || new Set(value).size !== value.length ||
          value.some(item => typeof item !== "string" || !field.choices?.includes(item))) fail(key, "CHOICE");
      return [...value].sort();
    case "REFERENCE":
      if (typeof value !== "string" || !uuid.test(value)) fail(key, "REFERENCE");
      return value.toLowerCase();
    case "DATE": case "DATETIME": {
      if (typeof value !== "string" || value.startsWith("0000") || !(field.type === "DATE" ? dateOnly : instant).test(value)) fail(key);
      const date = new Date(value);
      if (isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value.slice(0, 10)) fail(key, "DATE");
      return field.type === "DATE" ? value : date.toISOString();
    }
    case "ARRAY": {
      if (!Array.isArray(value) || value.length > (field.maxRows ?? 100) ||
        value.length < Math.max(field.minRows ?? 0, field.required ? 1 : 0)) fail(key, "ROWS");
      return value.map(row => cells(field.children ?? [], canonicalObject(row, "row")));
    }
    default: return fail(key);
  }
}

function compute(entity: Entity, input: Values): Values {
  const computed: Values = {};
  const fields = new Map(entity.fields.map(field => [field.key, field]));
  const pending = new Set<string>();
  function resolve(key: string): Prisma.Decimal | null {
    const field = fields.get(key);
    if (!field || field.sensitive) fail(key, "OPERAND");
    if (field.type !== "COMPUTED") return input[key] == null ? null : new Decimal(String(input[key]));
    if (Object.prototype.hasOwnProperty.call(computed, key)) return computed[key] == null ? null : new Decimal(String(computed[key]));
    if (pending.has(key) || !field.formula) fail(key, "FORMULA");
    pending.add(key);
    const { op, args } = field.formula;
    let result: Prisma.Decimal | null = null;
    if (op === "SUM") {
      const [table, child] = args[0].field.split("[].");
      const rows = (input[table] ?? []) as Values[];
      result = rows.reduce((total, row) => total.plus(String(row[child] ?? 0)), new Decimal(0));
    } else {
      const a = resolve(args[0].field);
      const b = resolve(args[1].field);
      if (a !== null && b !== null) {
        if (op === "DIVIDE" && b.isZero()) fail(key, "DIVISION_BY_ZERO");
        result = op === "ADD" ? a.plus(b) : op === "SUBTRACT" ? a.minus(b) :
          op === "MULTIPLY" ? a.times(b) : a.div(b);
      }
    }
    pending.delete(key);
    if (result === null && field.required) fail(key, "REQUIRED");
    computed[key] = result === null ? null : bounded(field, result.toDecimalPlaces(6));
    return computed[key] === null ? null : new Decimal(String(computed[key]));
  }
  for (const field of entity.fields) if (field.type === "COMPUTED" && !field.sensitive) resolve(field.key);
  return computed;
}

export function validateRecord(entity: Entity, values: unknown, previous: Values = {}) {
  const input = cells(entity.fields, canonicalObject(values, "values"), previous);
  canonicalObject(input, "merged values");
  const computed = compute(entity, input);
  return { input, computed };
}

export function previewRecord(manifest: ApplicationManifest, entityKey: string, values: unknown) {
  const { input, computed } = validateRecord(resolveEntity(manifest, entityKey), values);
  return { values: { ...input, ...computed } };
}
