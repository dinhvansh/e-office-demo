import { Prisma } from "@prisma/client";
import { ApiError } from "../../core/errors/api-error";
import { canonicalObject, type CanonicalJson } from "./canonicalJson";

type Field = {
  key: string;
  label: string;
  type: string;
  required?: boolean;
  read_only?: boolean;
  options?: Array<{ value: string }>;
  reference_source?: string;
  validation?: { min?: number; max?: number; min_length?: number; max_length?: number; pattern?: string; scale?: number; rounding?: string };
  formula?: Formula;
  min_rows?: number;
  max_rows?: number;
  children?: Field[];
};
type Formula = { value: string | number | boolean | null } | { field: string } | { op: string; args: Formula[] };
type CompiledSchema = { schema: string; definition: { sections: Array<{ fields: Field[] }> }; computed_order: string[] };
type ValidationIssue = { field_key: string; code: string; message: string; row_index?: number };

function compiledSchema(value: unknown): CompiledSchema {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw ApiError.conflict("Compiled Form Schema is missing", "FORM_SCHEMA_NOT_COMPILED");
  const schema = value as Partial<CompiledSchema>;
  if (schema.schema !== "dynamic-form/v1" || !schema.definition?.sections || !Array.isArray(schema.computed_order)) {
    throw ApiError.conflict("Compiled Form Schema is incompatible", "FORM_SCHEMA_INCOMPATIBLE");
  }
  return schema as CompiledSchema;
}

function segments(key: string) {
  return key.replace(/\[\]/g, "").split(".");
}

function getValue(root: unknown, key: string): unknown {
  const parts = segments(key);
  const read = (current: unknown, index: number): unknown => {
    if (index >= parts.length) return current;
    if (Array.isArray(current)) return current.map((item) => read(item, index)).flat();
    if (!current || typeof current !== "object") return undefined;
    return read((current as Record<string, unknown>)[parts[index]], index + 1);
  };
  return read(root, 0);
}

function setValue(root: Record<string, unknown>, key: string, value: unknown) {
  const parts = segments(key);
  let current = root;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const part = parts[index];
    const next = current[part];
    if (!next || typeof next !== "object" || Array.isArray(next)) current[part] = {};
    current = current[part] as Record<string, unknown>;
  }
  current[parts[parts.length - 1]] = value;
}

function acceptsUserInput(field: Field) {
  return field.read_only !== true && !["COMPUTED", "SYSTEM"].includes(field.type);
}

function projectUserInput(schema: CompiledSchema, value: unknown) {
  const source = canonicalObject(value, "user_input") as Record<string, unknown>;
  const projected: Record<string, unknown> = {};
  for (const field of allFields(schema)) {
    if (!acceptsUserInput(field)) continue;
    const fieldValue = getValue(source, field.key);
    if (fieldValue === undefined) continue;
    if (field.type !== "ARRAY" || !Array.isArray(fieldValue)) {
      setValue(projected, field.key, fieldValue);
      continue;
    }
    const rows = fieldValue.map((row) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return row;
      const projectedRow: Record<string, unknown> = {};
      for (const child of field.children ?? []) {
        if (!acceptsUserInput(child)) continue;
        const relativeKey = child.key.replace(`${field.key}[].`, "");
        const childValue = getValue(row, relativeKey);
        if (childValue !== undefined) setValue(projectedRow, relativeKey, childValue);
      }
      return projectedRow;
    });
    setValue(projected, field.key, rows);
  }
  return projected;
}

function decimal(value: unknown, code = "COMPUTED_VALUE_INVALID") {
  if (value instanceof Prisma.Decimal) return value;
  if (typeof value !== "number" && typeof value !== "string") throw ApiError.badRequest("Computed numeric value is invalid", code);
  try { return new Prisma.Decimal(value); } catch { throw ApiError.badRequest("Computed numeric value is invalid", code); }
}

function decimalResult(value: Prisma.Decimal, scale?: number, rounding?: string): number {
  const mode = rounding === "HALF_EVEN" ? Prisma.Decimal.ROUND_HALF_EVEN
    : rounding === "DOWN" ? Prisma.Decimal.ROUND_DOWN
      : rounding === "UP" ? Prisma.Decimal.ROUND_UP
        : Prisma.Decimal.ROUND_HALF_UP;
  const rounded = scale === undefined ? value : value.toDecimalPlaces(scale, mode);
  const result = rounded.toNumber();
  if (!Number.isFinite(result)) throw ApiError.badRequest("Computed result is outside the supported range", "COMPUTED_RESULT_OUT_OF_RANGE");
  return result;
}

function truthy(value: unknown) { return value === true; }

function evaluateFormula(node: Formula, snapshot: Record<string, unknown>): unknown {
  if ("value" in node) return node.value;
  if ("field" in node) return getValue(snapshot, node.field);
  const values = node.args.map((arg) => evaluateFormula(arg, snapshot));
  const flattened = values.flat(Infinity).filter((value) => value !== undefined && value !== null);
  switch (node.op) {
    case "ADD": return values.reduce<Prisma.Decimal>((total, value) => total.add(decimal(value)), new Prisma.Decimal(0));
    case "SUBTRACT": return values.slice(1).reduce<Prisma.Decimal>((total, value) => total.sub(decimal(value)), decimal(values[0]));
    case "MULTIPLY": return values.reduce<Prisma.Decimal>((total, value) => total.mul(decimal(value)), new Prisma.Decimal(1));
    case "DIVIDE": return values.slice(1).reduce<Prisma.Decimal>((total, value) => { const divisor = decimal(value); if (divisor.isZero()) throw ApiError.badRequest("Division by zero", "COMPUTED_DIVISION_BY_ZERO"); return total.div(divisor); }, decimal(values[0]));
    case "SUM": return flattened.reduce<Prisma.Decimal>((total, value) => total.add(decimal(value)), new Prisma.Decimal(0));
    case "MIN": return Prisma.Decimal.min(...flattened.map((value) => decimal(value)));
    case "MAX": return Prisma.Decimal.max(...flattened.map((value) => decimal(value)));
    case "COUNT": return flattened.length;
    case "ROUND": return decimal(values[0]).toDecimalPlaces(Number(values[1] ?? 0), Prisma.Decimal.ROUND_HALF_UP);
    case "IF": return truthy(values[0]) ? values[1] : values[2];
    case "AND": return values.every(truthy);
    case "OR": return values.some(truthy);
    case "DATE_DIFF": {
      const left = new Date(String(values[0])); const right = new Date(String(values[1]));
      if (Number.isNaN(left.getTime()) || Number.isNaN(right.getTime())) throw ApiError.badRequest("DATE_DIFF requires valid dates", "COMPUTED_DATE_INVALID");
      return Math.trunc((left.getTime() - right.getTime()) / 86_400_000);
    }
    default: throw ApiError.badRequest("Unsupported computed operation", "COMPUTED_OPERATION_INVALID");
  }
}

function allFields(schema: CompiledSchema) {
  return schema.definition.sections.flatMap((section) => section.fields);
}

function validateScalar(field: Field, value: unknown, issues: ValidationIssue[], rowIndex?: number) {
  if (value === undefined || value === null || value === "") {
    if (field.required) issues.push({ field_key: field.key, code: "REQUIRED", message: `${field.label} is required`, row_index: rowIndex });
    return;
  }
  const issue = (code: string, message: string) => issues.push({ field_key: field.key, code, message, row_index: rowIndex });
  if (["TEXT", "LONG_TEXT", "CHOICE", "USER", "DEPARTMENT", "POSITION", "REFERENCE", "SYSTEM"].includes(field.type) && typeof value !== "string" && typeof value !== "number") issue("TYPE", `${field.label} has an invalid type`);
  if (["NUMBER", "MONEY"].includes(field.type) && (typeof value !== "number" || !Number.isFinite(value))) issue("TYPE", `${field.label} must be a finite number`);
  if (field.type === "BOOLEAN" && typeof value !== "boolean") issue("TYPE", `${field.label} must be true or false`);
  if (field.type === "MULTI_CHOICE" && !Array.isArray(value)) issue("TYPE", `${field.label} must be an array`);
  if (field.type === "DATE" || field.type === "DATETIME") {
    const date = new Date(String(value));
    // Date.parse normalizes 30 February to March, which can silently change a trip.
    if (Number.isNaN(date.getTime()) || (field.type === "DATE" && /^\d{4}-\d{2}-\d{2}$/.test(String(value)) && date.toISOString().slice(0, 10) !== value)) {
      issue("TYPE", `${field.label} must be a valid date`);
    }
  }
  if (typeof value === "string") {
    if (field.validation?.min_length !== undefined && value.length < field.validation.min_length) issue("MIN_LENGTH", `${field.label} is too short`);
    if (field.validation?.max_length !== undefined && value.length > field.validation.max_length) issue("MAX_LENGTH", `${field.label} is too long`);
    if (field.validation?.pattern) {
      try { if (!new RegExp(field.validation.pattern, "u").test(value)) issue("PATTERN", `${field.label} has an invalid format`); }
      catch { issue("PATTERN_CONFIG", `${field.label} has an invalid validation pattern`); }
    }
  }
  if (typeof value === "number") {
    if (field.validation?.min !== undefined && decimal(value).lt(field.validation.min)) issue("MIN", `${field.label} is below the minimum`);
    if (field.validation?.max !== undefined && decimal(value).gt(field.validation.max)) issue("MAX", `${field.label} exceeds the maximum`);
  }
  const allowed = new Set(field.options?.map((option) => option.value) ?? []);
  if (field.type === "CHOICE" && allowed.size && !allowed.has(String(value))) issue("OPTION", `${field.label} contains an unsupported option`);
  if (field.type === "MULTI_CHOICE" && Array.isArray(value) && allowed.size && value.some((item) => !allowed.has(String(item)))) issue("OPTION", `${field.label} contains an unsupported option`);
}

export function attachmentIssues(schema: unknown, attachments: Array<{ field_key: string | null }>): ValidationIssue[] {
  const files = allFields(compiledSchema(schema)).filter(field => field.type === "FILE");
  // The existing general uploader has no field key. A single file slot is unambiguous.
  const keys = new Set(attachments.map(item => item.field_key));
  return files.filter(field => field.required && !keys.has(field.key) && !(files.length === 1 && keys.has(null)))
    .map(field => ({ field_key: field.key, code: "ATTACHMENT_REQUIRED", message: `Upload a file for ${field.label}` }));
}

export function evaluateForm(input: { compiledSchema: unknown; userInput: unknown }) {
  const schema = compiledSchema(input.compiledSchema);
  const userInput = projectUserInput(schema, input.userInput);
  const computed: Record<string, unknown> = {};
  const snapshot: Record<string, unknown> = structuredClone(userInput);
  const fields = allFields(schema);
  const byKey = new Map(fields.map((field) => [field.key, field]));
  const issues: ValidationIssue[] = [];
  for (const key of schema.computed_order) {
    const field = byKey.get(key);
    if (!field?.formula) throw ApiError.conflict(`Compiled computed field is incomplete: ${key}`, "COMPUTED_SCHEMA_INVALID");
    try {
      const raw = evaluateFormula(field.formula, snapshot);
      const value = raw instanceof Prisma.Decimal ? decimalResult(raw, field.validation?.scale, field.validation?.rounding) : raw;
      validateScalar(field, value, issues);
      setValue(computed, key, value);
      setValue(snapshot, key, value);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      setValue(computed, key, null);
      setValue(snapshot, key, null);
      issues.push({ field_key: key, code: error.code, message: error.message });
    }
  }

  for (const field of fields) {
    if (["COMPUTED", "SYSTEM"].includes(field.type)) continue;
    const value = getValue(userInput, field.key);
    if (field.type === "ARRAY") {
      if (!Array.isArray(value)) { if (field.required) issues.push({ field_key: field.key, code: "REQUIRED", message: `${field.label} is required` }); continue; }
      if (field.min_rows !== undefined && value.length < field.min_rows) issues.push({ field_key: field.key, code: "MIN_ROWS", message: `${field.label} has too few rows` });
      if (field.max_rows !== undefined && value.length > field.max_rows) issues.push({ field_key: field.key, code: "MAX_ROWS", message: `${field.label} has too many rows` });
      for (const [rowIndex, row] of value.entries()) for (const child of field.children ?? []) validateScalar(child, getValue(row, child.key.replace(`${field.key}[].`, "")), issues, rowIndex);
    } else validateScalar(field, value, issues);
  }
  return { userInput, computed: computed as CanonicalJson, valid: issues.length === 0, issues };
}
