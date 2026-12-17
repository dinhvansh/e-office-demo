import { z } from "zod";
import { ApiError } from "../../core/errors/api-error";
import { canonicalizeJson } from "./canonicalJson";

export const FORM_SCHEMA_COMPILER_VERSION = "form-schema-v1";

const fieldKey = z.string().min(1).max(160).regex(/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*|\[\]\.[a-z][a-z0-9_]*)*$/);
const fieldType = z.enum([
  "TEXT", "LONG_TEXT", "NUMBER", "MONEY", "DATE", "DATETIME", "BOOLEAN", "CHOICE", "MULTI_CHOICE",
  "USER", "DEPARTMENT", "POSITION", "REFERENCE", "FILE", "ARRAY", "COMPUTED", "SYSTEM",
]);
const scalarType = fieldType.exclude(["ARRAY"]);

const formula: z.ZodType<unknown> = z.lazy(() => z.union([
  z.object({ value: z.union([z.string(), z.number().finite(), z.boolean(), z.null()]) }).strict(),
  z.object({ field: fieldKey }).strict(),
  z.object({
    op: z.enum(["ADD", "SUBTRACT", "MULTIPLY", "DIVIDE", "SUM", "MIN", "MAX", "COUNT", "ROUND", "IF", "AND", "OR", "DATE_DIFF"]),
    args: z.array(formula).min(1).max(50),
  }).strict(),
]));

const validation = z.object({
  min: z.number().finite().optional(),
  max: z.number().finite().optional(),
  min_length: z.number().int().nonnegative().optional(),
  max_length: z.number().int().positive().optional(),
  pattern: z.string().max(200).optional(),
  scale: z.number().int().min(0).max(12).optional(),
  rounding: z.enum(["HALF_UP", "HALF_EVEN", "DOWN", "UP"]).optional(),
}).strict().optional();

const choice = z.object({ value: z.string().min(1).max(200), label: z.string().min(1).max(200) }).strict();
const childField = z.object({
  key: fieldKey,
  label: z.string().min(1).max(200),
  type: scalarType,
  required: z.boolean().default(false),
  read_only: z.boolean().default(false),
  sensitive: z.boolean().default(false),
  semantic_type: z.string().max(100).optional(),
  reference_source: z.string().max(100).optional(),
  options: z.array(choice).max(500).optional(),
  validation,
  formula: formula.optional(),
  review_status: z.enum(["NEEDS_REVIEW", "REVIEWED"]).optional(),
}).strict();

const field = childField.extend({
  type: fieldType,
  width: z.enum(["FULL", "HALF", "THIRD"]).default("FULL"),
  help_text: z.string().max(500).optional(),
  default_value: z.unknown().optional(),
  min_rows: z.number().int().min(0).max(500).optional(),
  max_rows: z.number().int().min(1).max(500).optional(),
  children: z.array(childField).max(100).optional(),
}).strict();

const definitionSchema = z.object({
  version: z.literal(1),
  sections: z.array(z.object({
    id: z.string().min(1).max(80).regex(/^[a-z][a-z0-9_]*$/),
    title: z.string().min(1).max(200),
    description: z.string().max(500).optional(),
    columns: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
    fields: z.array(field).max(200),
  }).strict()).min(1).max(50),
}).strict();

type ParsedDefinition = z.infer<typeof definitionSchema>;

function dependencyKeys(node: unknown, output = new Set<string>()): Set<string> {
  if (!node || typeof node !== "object") return output;
  if (Array.isArray(node)) {
    for (const item of node) dependencyKeys(item, output);
    return output;
  }
  const record = node as Record<string, unknown>;
  if (typeof record.field === "string") output.add(record.field);
  for (const value of Object.values(record)) dependencyKeys(value, output);
  return output;
}

function findCycle(graph: Map<string, string[]>): string[] | null {
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const stack: string[] = [];
  const visit = (key: string): string[] | null => {
    if (visiting.has(key)) return [...stack.slice(stack.indexOf(key)), key];
    if (visited.has(key)) return null;
    visiting.add(key);
    stack.push(key);
    for (const dependency of graph.get(key) ?? []) {
      if (!graph.has(dependency)) continue;
      const cycle = visit(dependency);
      if (cycle) return cycle;
    }
    stack.pop();
    visiting.delete(key);
    visited.add(key);
    return null;
  };
  for (const key of graph.keys()) {
    const cycle = visit(key);
    if (cycle) return cycle;
  }
  return null;
}

function computationOrder(graph: Map<string, string[]>): string[] {
  const visited = new Set<string>();
  const output: string[] = [];
  const visit = (key: string) => {
    if (visited.has(key)) return;
    visited.add(key);
    for (const dependency of graph.get(key) ?? []) if (graph.has(dependency)) visit(dependency);
    output.push(key);
  };
  for (const key of graph.keys()) visit(key);
  return output;
}

function validateDefinition(definition: ParsedDefinition) {
  const sectionIds = new Set<string>();
  const catalog = new Map<string, { type: string; sensitive: boolean; read_only: boolean; reference_source?: string; semantic_type?: string; result_type?: "NUMBER" }>();
  const computedGraph = new Map<string, string[]>();
  const errors: Array<{ path: string; code: string; message: string }> = [];

  for (const [sectionIndex, section] of definition.sections.entries()) {
    if (sectionIds.has(section.id)) errors.push({ path: `sections.${sectionIndex}.id`, code: "DUPLICATE_SECTION_ID", message: `Duplicate section id: ${section.id}` });
    sectionIds.add(section.id);
    for (const [fieldIndex, item] of section.fields.entries()) {
      const path = `sections.${sectionIndex}.fields.${fieldIndex}`;
      if (item.review_status === "NEEDS_REVIEW") errors.push({ path: `${path}.review_status`, code: "FIELD_REVIEW_REQUIRED", message: `${item.key} must be reviewed before compile` });
      if (catalog.has(item.key)) errors.push({ path: `${path}.key`, code: "DUPLICATE_FIELD_KEY", message: `Duplicate field key: ${item.key}` });
      if ((item.key.match(/\[\]/g) ?? []).length > 1) errors.push({ path: `${path}.key`, code: "NESTED_ARRAY_NOT_SUPPORTED", message: "Only one Array level is supported" });
      catalog.set(item.key, { type: item.type, sensitive: item.sensitive, read_only: item.read_only, ...(item.reference_source ? { reference_source: item.reference_source } : {}), ...(item.semantic_type ? { semantic_type: item.semantic_type } : {}) });
      if (item.validation?.min !== undefined && item.validation?.max !== undefined && item.validation.min > item.validation.max) {
        errors.push({ path: `${path}.validation`, code: "INVALID_MIN_MAX", message: "min cannot exceed max" });
      }
      if (item.validation?.min_length !== undefined && item.validation?.max_length !== undefined && item.validation.min_length > item.validation.max_length) {
        errors.push({ path: `${path}.validation`, code: "INVALID_LENGTH_RANGE", message: "min_length cannot exceed max_length" });
      }
      if (item.validation?.pattern && (/\(\?/.test(item.validation.pattern) || /\\[1-9]/.test(item.validation.pattern) || /\([^)]*[+*{][^)]*\)[+*{]/.test(item.validation.pattern))) {
        errors.push({ path: `${path}.validation.pattern`, code: "UNSAFE_PATTERN", message: "Regex lookaround, backreference and nested quantifiers are not supported" });
      }
      if (["CHOICE", "MULTI_CHOICE"].includes(item.type) && (!item.options || item.options.length === 0)) {
        errors.push({ path: `${path}.options`, code: "CHOICE_OPTIONS_REQUIRED", message: "Choice fields require options" });
      }
      if (item.type === "REFERENCE" && !item.reference_source) {
        errors.push({ path: `${path}.reference_source`, code: "REFERENCE_SOURCE_REQUIRED", message: "Reference fields require a source" });
      }
      if (item.type === "ARRAY") {
        if (!item.children?.length) errors.push({ path: `${path}.children`, code: "ARRAY_CHILDREN_REQUIRED", message: "Array fields require children" });
        if (item.min_rows !== undefined && item.max_rows !== undefined && item.min_rows > item.max_rows) {
          errors.push({ path, code: "INVALID_ROW_RANGE", message: "min_rows cannot exceed max_rows" });
        }
        for (const [childIndex, child] of (item.children ?? []).entries()) {
          if (child.review_status === "NEEDS_REVIEW") errors.push({ path: `${path}.children.${childIndex}.review_status`, code: "FIELD_REVIEW_REQUIRED", message: `${child.key} must be reviewed before compile` });
          const expectedPrefix = `${item.key}[].`;
          if (!child.key.startsWith(expectedPrefix)) {
            errors.push({ path: `${path}.children.${childIndex}.key`, code: "ARRAY_CHILD_KEY_INVALID", message: `Array child key must start with ${expectedPrefix}` });
          }
          if ((child.key.match(/\[\]/g) ?? []).length !== 1) errors.push({ path: `${path}.children.${childIndex}.key`, code: "NESTED_ARRAY_NOT_SUPPORTED", message: "Only one Array level is supported" });
          if (catalog.has(child.key)) errors.push({ path: `${path}.children.${childIndex}.key`, code: "DUPLICATE_FIELD_KEY", message: `Duplicate field key: ${child.key}` });
          if (child.type === "REFERENCE" && !child.reference_source) errors.push({ path: `${path}.children.${childIndex}.reference_source`, code: "REFERENCE_SOURCE_REQUIRED", message: "Reference fields require a source" });
          catalog.set(child.key, { type: child.type, sensitive: child.sensitive, read_only: child.read_only, ...(child.reference_source ? { reference_source: child.reference_source } : {}), ...(child.semantic_type ? { semantic_type: child.semantic_type } : {}) });
        }
      } else if (item.children?.length) {
        errors.push({ path: `${path}.children`, code: "CHILDREN_NOT_ALLOWED", message: "Only Array fields can have children" });
      }
      if (item.type === "COMPUTED") {
        if (!item.formula) errors.push({ path: `${path}.formula`, code: "COMPUTED_FORMULA_REQUIRED", message: "Computed fields require a formula" });
        // Only operators with a guaranteed numeric result may drive amount thresholds.
        // Untyped IF, field aliases and older catalogs remain ineligible.
        const op = (item.formula as { op?: string } | undefined)?.op;
        if (op && ["ADD", "SUBTRACT", "MULTIPLY", "DIVIDE", "SUM", "MIN", "MAX", "COUNT", "ROUND", "DATE_DIFF"].includes(op)) {
          catalog.get(item.key)!.result_type = "NUMBER";
        }
        computedGraph.set(item.key, [...dependencyKeys(item.formula)]);
      } else if (item.formula) {
        errors.push({ path: `${path}.formula`, code: "FORMULA_NOT_ALLOWED", message: "Only Computed fields can have formulas" });
      }
    }
  }

  for (const [key, dependencies] of computedGraph) {
    for (const dependency of dependencies) {
      if (!catalog.has(dependency)) errors.push({ path: `field.${key}.formula`, code: "UNKNOWN_FIELD_DEPENDENCY", message: `Unknown dependency: ${dependency}` });
    }
  }
  const numericTypes = new Set(["NUMBER", "MONEY", "COMPUTED"]);
  const validateFormula = (node: unknown, path: string) => {
    if (!node || typeof node !== "object" || !("op" in node)) return;
    const operation = node as { op: string; args: unknown[] };
    const arity: Record<string, [number, number]> = {
      ADD: [2, 50], SUBTRACT: [2, 50], MULTIPLY: [2, 50], DIVIDE: [2, 50], SUM: [1, 50], MIN: [1, 50], MAX: [1, 50], COUNT: [1, 50], ROUND: [1, 2], IF: [3, 3], AND: [2, 50], OR: [2, 50], DATE_DIFF: [2, 2],
    };
    const [minimum, maximum] = arity[operation.op] ?? [1, 0];
    if (operation.args.length < minimum || operation.args.length > maximum) errors.push({ path, code: "COMPUTED_ARITY_INVALID", message: `${operation.op} requires ${minimum === maximum ? minimum : `${minimum}-${maximum}`} arguments` });
    const numericOperation = ["ADD", "SUBTRACT", "MULTIPLY", "DIVIDE", "SUM", "MIN", "MAX", "ROUND"].includes(operation.op);
    for (const [index, argument] of operation.args.entries()) {
      if (numericOperation && argument && typeof argument === "object" && "field" in argument) {
        const dependency = catalog.get(String((argument as { field: unknown }).field));
        if (dependency && !numericTypes.has(dependency.type)) errors.push({ path: `${path}.args.${index}`, code: "COMPUTED_TYPE_MISMATCH", message: `${operation.op} requires numeric fields` });
      }
      validateFormula(argument, `${path}.args.${index}`);
    }
  };
  for (const section of definition.sections) for (const item of section.fields) if (item.formula) validateFormula(item.formula, `field.${item.key}.formula`);
  const cycle = findCycle(computedGraph);
  if (cycle) errors.push({ path: "computed", code: "COMPUTED_CYCLE", message: `Circular dependency: ${cycle.join(" -> ")}` });
  if (errors.length) throw ApiError.badRequest("Form Schema compilation failed", "FORM_SCHEMA_INVALID", { errors });

  return { catalog, computedGraph };
}

export function compileFormSchema(input: unknown) {
  const parsed = definitionSchema.safeParse(input);
  if (!parsed.success) {
    throw ApiError.badRequest("Form Schema is invalid", "FORM_SCHEMA_INVALID", {
      errors: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code, message: issue.message })),
    });
  }
  const { catalog, computedGraph } = validateDefinition(parsed.data);
  const normalized = canonicalizeJson(parsed.data);
  const compiledValue = {
    schema: "dynamic-form/v1",
    compiler_version: FORM_SCHEMA_COMPILER_VERSION,
    definition_hash: normalized.hash,
    definition: parsed.data,
    field_catalog: [...catalog.entries()].map(([key, value]) => ({ key, ...value })),
    computed_order: computationOrder(computedGraph),
  };
  const compiled = canonicalizeJson(compiledValue);
  const dependencies = canonicalizeJson({
    fields: [...catalog.keys()].sort(),
    computed: [...computedGraph.entries()].map(([key, values]) => ({ key, dependencies: [...values].sort() })),
  });
  return {
    normalizedDefinition: normalized.value,
    definitionHash: normalized.hash,
    compiledSchema: compiled.value,
    compiledHash: compiled.hash,
    dependencyManifest: dependencies.value,
    dependencyHash: dependencies.hash,
  };
}
