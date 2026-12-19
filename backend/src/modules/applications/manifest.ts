import { guide, validGuide } from "./guidance";
import { z } from "zod";
import { ApiError } from "../../core/errors/api-error";
import { canonicalizeJson } from "../dynamicForms/canonicalJson";
import { compileFormSchema } from "../dynamicForms/formSchema.compiler";

const key = z.string().regex(/^[a-z][a-z0-9_]{0,79}$/).refine(value => value !== "constructor" && value !== "prototype");
const label = z.string().trim().min(1).max(200).regex(/^[\u0020-\u007e\u0080-\uffff]+$/);
const releaseRef = z.string().regex(/^release:[1-9][0-9]{0,9}$/).refine(value => Number(value.slice(8)) <= 2147483647);
const fieldType = z.enum(["TEXT", "LONG_TEXT", "INTEGER", "DECIMAL", "MONEY", "DATE", "DATETIME", "BOOLEAN",
  "CHOICE", "MULTI_CHOICE", "REFERENCE", "COMPUTED", "ARRAY"]);
const expression = z.object({
  op: z.enum(["ADD", "SUBTRACT", "MULTIPLY", "DIVIDE", "SUM"]),
  args: z.array(z.object({ field: z.string().max(160).regex(/^[a-z][a-z0-9_]*(?:\[\]\.[a-z][a-z0-9_]*)?$/) }).strict()).min(1).max(2),
}).strict();
const condition = z.object({ field: key, equals: z.union([label, z.number().int().safe(), z.boolean()]) }).strict();
const baseField = z.object({
  key, label, type: fieldType,
  required: z.boolean().optional(), sensitive: z.boolean().optional(),
  unique: z.boolean().optional(), indexed: z.boolean().optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(), choices: z.array(label).min(1).max(100).optional(),
  min: z.number().finite().optional(), max: z.number().finite().optional(),
  referenceEntity: key.optional(), formula: expression.optional(), visibleWhen: condition.optional(),
}).strict();
const fieldSchema = baseField.extend({
  children: z.array(baseField).min(1).max(30).optional(),
  minRows: z.number().int().min(0).max(100).optional(), maxRows: z.number().int().min(1).max(100).optional(),
}).strict();
const entitySchema = z.object({
  key, label: label.optional(), master: z.boolean().optional(), fields: z.array(fieldSchema).min(1).max(100),
}).strict();
const section = z.object({ title: label, fields: z.array(key).min(1).max(100) }).strict();
const view = z.object({
  key, label, entity: key, type: z.enum(["LIST", "DETAIL", "FORM", "REPORT", "KANBAN"]),
  fields: z.array(key).min(1).max(100), groupBy: key.optional(),
  aggregate: z.object({ op: z.enum(["COUNT", "SUM"]), field: key.optional() }).strict().optional(),
}).strict();
const manifestSchema = z.object({
  schemaVersion: z.literal("1.0"), code: z.string().regex(/^[A-Z][A-Z0-9_]{1,79}$/), name: label,
  policyRef: z.literal("owner"), entities: z.array(entitySchema).min(1).max(20),
  forms: z.array(z.object({ entity: key, sections: z.array(section).min(1).max(30) }).strict()).max(20),
  views: z.array(view).max(60).optional(),
  guides: z.array(guide).max(20).optional(),
  workflowRef: releaseRef.optional(), documentTemplateRef: releaseRef.optional(), integrationRef: releaseRef.optional(),
}).strict();

export type ApplicationManifest = z.infer<typeof manifestSchema>;
export type Entity = z.infer<typeof entitySchema>;
export type Field = z.infer<typeof fieldSchema>;
export type View = z.infer<typeof view>;
export type Dependency = { kind: "workflow" | "documentTemplate" | "integration"; ref: string };
export type ManifestChange = { path: string; kind: string; breaking: boolean };

function invalid(path: string, code: string): never {
  const message = "Invalid application metadata";
  throw ApiError.badRequest(message, "APPLICATION_MANIFEST_INVALID", { errors: [{ code, path, severity: "error", message }] });
}

function distinct(values: string[], path: string) {
  if (new Set(values).size !== values.length) invalid(path, "DUPLICATE_KEY");
}

const numeric = new Set(["INTEGER", "MONEY", "DECIMAL", "COMPUTED"]);
const indexable = new Set(["TEXT", "INTEGER", "DECIMAL", "MONEY", "COMPUTED", "CHOICE", "DATE", "DATETIME", "BOOLEAN", "REFERENCE"]);
const uniqueTypes = new Set(["TEXT", "INTEGER", "DECIMAL", "MONEY", "CHOICE", "DATE", "DATETIME", "REFERENCE"]);


function validateField(field: Field, path: string, entities: Set<string>, child = false) {
  const { type, required, sensitive, unique, indexed, referenceEntity, children, choices, currency, min, max } = field;
  if (sensitive && (required || field.minRows || unique || indexed || type === "COMPUTED")) invalid(path, "SENSITIVE_FIELD_RESTRICTED");
  if ((unique && !uniqueTypes.has(type)) || (indexed && !indexable.has(type))) invalid(path, "UNSUPPORTED_INDEX");
  if (child && (["ARRAY", "COMPUTED", "REFERENCE"].includes(type) || sensitive || unique || indexed || field.visibleWhen)) {
    invalid(path, "INVALID_ARRAY_CHILD");
  }
  if ((type === "MONEY") !== !!currency) invalid(path + ".currency", "CURRENCY_MISMATCH");
  if ((type === "REFERENCE") !== !!referenceEntity || (referenceEntity && !entities.has(referenceEntity))) {
    invalid(path + ".referenceEntity", "INVALID_REFERENCE_ENTITY");
  }
  if ((type === "COMPUTED") !== !!field.formula) invalid(path + ".formula", "FORMULA_MISMATCH");
  if ((type === "CHOICE" || type === "MULTI_CHOICE") !== !!choices) invalid(path + ".choices", "INVALID_CHOICES");
  if (choices) distinct(choices, path + ".choices");
  if ((min !== undefined || max !== undefined) && (!numeric.has(type) || min! > max!)) invalid(path, "INVALID_RANGE");
  if (type === "INTEGER" && [min, max].some(n => n !== undefined && !Number.isSafeInteger(n))) invalid(path, "INVALID_INTEGER_RANGE");
  if ((type === "ARRAY") !== !!children || (type !== "ARRAY" && (field.minRows !== undefined || field.maxRows !== undefined))) {
    invalid(path, "INVALID_ARRAY");
  }
  if (children) {
    distinct(children.map(row => row.key), path + ".children");
    if ((field.minRows ?? 0) > (field.maxRows ?? 100)) invalid(path, "INVALID_ROW_LIMIT");
    children.forEach((row, i) => validateField(row, path + ".children." + i, entities, true));
  }
}

function validateCondition(target: Field, fields: Map<string, Field>, path: string) {
  if (!target.visibleWhen) return;
  const { field, equals } = target.visibleWhen;
  const source = fields.get(field);
  if (!source || source.visibleWhen || source.sensitive || target.type === "COMPUTED") invalid(path, "INVALID_CONDITION_SOURCE");
  switch (source.type) {
    case "BOOLEAN": if (typeof equals === "boolean") return; break;
    case "INTEGER": if (typeof equals === "number") return; break;
    case "CHOICE": if (typeof equals === "string" && source.choices?.includes(equals)) return; break;
    case "TEXT": if (typeof equals === "string") return; break;
    case "DATE":
      if (typeof equals === "string" && /^\d{4}-\d{2}-\d{2}$/.test(equals) && Number.isFinite(Date.parse(equals)) &&
          new Date(equals).toISOString().slice(0, 10) === equals) return;
  }
  invalid(path, "INVALID_CONDITION_VALUE");
}

function validateFormula(target: Field, fields: Map<string, Field>, path: string) {
  const formula = target.formula;
  if (!formula) return;
  const sum = formula.op === "SUM";
  if (formula.args.length !== (sum ? 1 : 2)) invalid(path, "FORMULA_ARITY");
  for (const arg of formula.args) {
    const [parentKey, child] = arg.field.split("[].");
    const parent = fields.get(parentKey);
    const source = child ? parent?.children?.find(f => f.key === child) : parent;
    if (sum !== !!child || !source || !numeric.has(source.type) || parent?.sensitive || parent?.visibleWhen) {
      invalid(path, "INVALID_FORMULA_SOURCE");
    }
  }
}

function formField(field: Field, prefix = ""): Record<string, unknown> {
  return {
    key: prefix + field.key, label: field.label,
    type: field.type === "INTEGER" || field.type === "DECIMAL" ? "NUMBER" : field.type,
    required: field.required ?? false, sensitive: field.sensitive ?? false,
    ...(field.children && { children: field.children.map(child => formField(child, field.key + "[].")) }),
    ...(field.choices && { options: field.choices.map(value => ({ value, label: value })) }),
    ...(field.referenceEntity && { reference_source: field.referenceEntity }),
    ...(field.formula && { formula: field.formula }),
  };
}

function validateEntity(entity: Entity, index: number, entities: Set<string>) {
  const path = "entities." + index;
  const fields = new Map(entity.fields.map(field => [field.key, field]));
  if (fields.size !== entity.fields.length) invalid(path + ".fields", "DUPLICATE_KEY");
  if (entity.master) {
    const code = fields.get("code");
    if (!code || code.type !== "TEXT" || !code.required || !code.indexed || !code.unique || code.visibleWhen) {
      invalid(path, "MASTER_CODE_REQUIRED");
    }
  }
  entity.fields.forEach((field, i) => {
    const fieldPath = path + ".fields." + i;
    validateField(field, fieldPath, entities);
    validateCondition(field, fields, fieldPath + ".visibleWhen");
    validateFormula(field, fields, fieldPath + ".formula");
  });
  // Reuse the form compiler's field catalog, numeric input and formula DAG checks.
  try {
    compileFormSchema({ version: 1, sections: [{ id: entity.key, title: entity.label ?? entity.key,
      fields: entity.fields.map(field => formField(field)) }] });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    const first = (error.details as { errors?: { code: string }[] })?.errors?.[0];
    invalid(path + ".fields", first?.code ?? "INVALID_FIELD_CATALOG");
  }
  return fields;
}

function validateLayout(manifest: ApplicationManifest, catalog: Map<string, Map<string, Field>>) {
  function allowedColumns(entity: string, keys: string[], path: string) {
    const fields = catalog.get(entity);
    if (!fields) invalid(path + ".entity", "UNKNOWN_ENTITY");
    distinct(keys, path + ".fields");
    if (keys.some(id => !fields.has(id))) invalid(path + ".fields", "UNKNOWN_FIELD");
    return fields;
  }
  distinct(manifest.forms.map(form => form.entity), "forms");
  manifest.forms.forEach((form, index) => {
    const path = "forms." + index;
    const columns = form.sections.flatMap(s => s.fields);
    const fields = allowedColumns(form.entity, columns, path);
    if ([...fields.values()].some(f => (f.required || (f.minRows ?? 0) > 0) && f.type !== "COMPUTED" && !columns.includes(f.key))) {
      invalid(path, "REQUIRED_FIELD_OMITTED");
    }
  });
  const views = manifest.views ?? [];
  distinct(views.map(item => item.key), "views");
  views.forEach((item, index) => {
    const path = "views." + index;
    const fields = allowedColumns(item.entity, item.fields, path);
    if (item.fields.some(id => fields.get(id)?.sensitive)) invalid(path, "SENSITIVE_VIEW_FIELD");
    const group = item.groupBy && fields.get(item.groupBy);
    if (item.groupBy && (!group || group.sensitive || !group.indexed || !["REPORT", "KANBAN"].includes(item.type))) {
      invalid(path + ".groupBy", "INVALID_GROUP");
    }
    if (item.type === "KANBAN" && group?.type !== "CHOICE") invalid(path + ".groupBy", "KANBAN_CHOICE_REQUIRED");
    if (item.aggregate) {
      const aggregateField = item.aggregate.field && fields.get(item.aggregate.field);
      if (item.type !== "REPORT" || (item.aggregate.op === "COUNT" ? !!item.aggregate.field :
          !aggregateField || aggregateField.sensitive || !aggregateField.indexed || !numeric.has(aggregateField.type))) {
        invalid(path + ".aggregate", "INVALID_AGGREGATE");
      }
    }
  });
}

export function compileManifest(raw: unknown) {
  const parsed = manifestSchema.safeParse(canonicalizeJson(raw).value);
  if (!parsed.success) invalid(parsed.error.issues[0].path.join("."), "INVALID_STRUCTURE");
  const manifest = parsed.data;
  const keys = new Set(manifest.entities.map(entity => entity.key));
  if (keys.size !== manifest.entities.length) invalid("entities", "DUPLICATE_KEY");
  const masters = new Set(manifest.entities.filter(entity => entity.master).map(entity => entity.key));
  manifest.entities.forEach((entity, i) => {
    if (entity.master && entity.fields.some(f => f.referenceEntity && !masters.has(f.referenceEntity))) {
      invalid("entities." + i + ".fields", "MASTER_REFERENCE_PRIVATE");
    }
  });
  const catalog = new Map(manifest.entities.map((entity, i) => [entity.key, validateEntity(entity, i, keys)]));
  // A mandatory reference cycle would prevent the first record from being created.
  const pending = new Map(manifest.entities.map(entity => [entity.key, entity.fields
    .filter(field => field.type === "REFERENCE" && field.required && !field.visibleWhen)
    .map(field => field.referenceEntity!)]));
  while (pending.size) {
    const before = pending.size;
    for (const [key, targets] of pending) {
      if (targets.every(target => !pending.has(target))) pending.delete(key);
    }
    if (pending.size === before) invalid("entities", "REQUIRED_REFERENCE_CYCLE");
  }
  validateLayout(manifest, catalog);
  distinct((manifest.guides ?? []).map(g => g.entity), "guides");
  for (const g of manifest.guides ?? []) {
    const fields = catalog.get(g.entity);
    if (!fields || !validGuide(g, fields)) invalid("guides", "INVALID_GUIDANCE");
  }
  const dependencies: Dependency[] = [];
  for (const kind of ["workflow", "documentTemplate", "integration"] as const) {
    const ref = manifest[(kind + "Ref") as "workflowRef" | "documentTemplateRef" | "integrationRef"];
    if (ref) dependencies.push({ kind, ref });
  }
  if (new Set(dependencies.map(dep => dep.ref)).size > 1) invalid("dependencies", "MIXED_DOCUMENT_RELEASES");
  return { manifest, hash: canonicalizeJson(manifest).hash, dependencies };
}

export function importManifest(raw: unknown) {
  if (typeof raw !== "string") return compileManifest(raw);
  if (Buffer.byteLength(raw, "utf8") > 1_048_576) invalid("", "IMPORT_SIZE_LIMIT");
  let value: unknown;
  try { value = JSON.parse(raw); } catch { invalid("", "INVALID_JSON"); }
  return compileManifest(value);
}

export function exportManifest(raw: unknown): ApplicationManifest {
  return compileManifest(raw).manifest;
}


function same(left: unknown, right: unknown) {
  return left === right || (left !== undefined && right !== undefined &&
    canonicalizeJson(left).serialized === canonicalizeJson(right).serialized);
}

// Compare stable keys. A removed key plus a new key is never an implicit rename.
function compareFields(previous: Field[], next: Field[], prefix: string, changes: ManifestChange[]) {
  const old = new Map(previous.map(field => [field.key, field]));
  const current = new Map(next.map(field => [field.key, field]));
  if (previous.length === next.length && next.every(field => old.has(field.key)) &&
      previous.some((field, i) => next[i].key !== field.key)) {
    changes.push({ path: prefix, kind: "REORDER", breaking: false });
  }
  for (const [key, before] of old) {
    const path = prefix + "." + key;
    const after = current.get(key);
    if (!after) {
      changes.push({ path, kind: "REMOVE_FIELD", breaking: true });
      continue;
    }
    for (const prop of ["type", "label", "referenceEntity", "currency", "formula", "required", "sensitive", "unique",
      "indexed", "visibleWhen", "choices", "min", "max", "minRows", "maxRows"] as const) {
      if (same(before[prop], after[prop])) continue;
      let breaking = true;
      switch (prop) {
        case "label": breaking = false; break;
        case "required": breaking = !!after.required && !before.required; break;
        case "sensitive": case "indexed": case "unique": breaking = !!before[prop] !== !!after[prop]; break;
        case "choices": breaking = !!before.choices?.some(choice => !after.choices?.includes(choice)); break;
        case "min": breaking = after.min !== undefined && (before.min === undefined || after.min > before.min); break;
        case "max": breaking = after.max !== undefined && (before.max === undefined || after.max < before.max); break;
        case "minRows": breaking = (after.minRows ?? 0) > (before.minRows ?? 0); break;
        case "maxRows": breaking = (after.maxRows ?? 100) < (before.maxRows ?? 100); break;
      }
      changes.push({ path: path + "." + prop, kind: "CHANGE_FIELD", breaking });
    }
    if (before.children && after.children) compareFields(before.children, after.children, path + ".children", changes);
  }
  for (const [key, field] of current) {
    if (!old.has(key)) changes.push({ path: prefix + "." + key, kind: "ADD_FIELD", breaking: !!field.required || !!field.minRows });
  }
}

export function diffManifest(before: ApplicationManifest | null, after: ApplicationManifest) {
  const changes: ManifestChange[] = [];
  if (!before) return { compatible: true, changes: [{ path: "entities", kind: "INITIAL", breaking: false }] };
  for (const prop of ["code", "schemaVersion", "policyRef", "name", "forms", "views", "guides", "workflowRef", "documentTemplateRef", "integrationRef"] as const) {
    if (!same(before[prop], after[prop])) changes.push({ path: prop,
      kind: prop.endsWith("Ref") ? "DEPENDENCY" : "CHANGE", breaking: ["code", "schemaVersion", "policyRef"].includes(prop) });
  }
  const current = new Map(after.entities.map(entity => [entity.key, entity]));
  for (const entity of before.entities) {
    const path = "entities." + entity.key;
    const next = current.get(entity.key);
    if (!next) {
      changes.push({ path, kind: "REMOVE_ENTITY", breaking: true });
      continue;
    }
    if (entity.label !== next.label) changes.push({ path: path + ".label", kind: "CHANGE", breaking: false });
    if (entity.master !== next.master) changes.push({ path: path + ".master", kind: "CHANGE", breaking: !!entity.master !== !!next.master });
    compareFields(entity.fields, next.fields, path + ".fields", changes);
  }
  for (const entity of after.entities) {
    if (!before.entities.some(item => item.key === entity.key)) changes.push({ path: "entities." + entity.key, kind: "ADD_ENTITY", breaking: false });
  }
  if (!changes.length && !same(before.entities, after.entities)) changes.push({ path: "entities", kind: "REORDER", breaking: false });
  return { compatible: !changes.some(change => change.breaking), changes };
}

// Rollback is a new draft. Keep optional additions in the catalog so newer pinned
// records remain intelligible and an earlier key cannot be reused for a different type.
export function rollbackManifest(active: ApplicationManifest, previous: ApplicationManifest): ApplicationManifest {
  const draft = exportManifest(previous);
  for (const entity of draft.entities) {
    const newer = active.entities.find(candidate => candidate.key === entity.key);
    for (const field of newer?.fields ?? []) {
      if (!field.required && !field.minRows && !entity.fields.some(old => old.key === field.key)) {
        entity.fields.push(structuredClone(field));
      }
    }
  }
  const candidate = compileManifest(draft).manifest;
  if (!diffManifest(active, candidate).compatible) {
    throw ApiError.conflict("Rollback requires an explicit migration", "APPLICATION_ROLLBACK_INCOMPATIBLE");
  }
  return candidate;
}
