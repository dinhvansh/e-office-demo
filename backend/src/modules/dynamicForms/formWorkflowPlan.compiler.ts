import { validateCompletionPolicy, workflowCompletionModes } from "../workflows/workflowCompletionPolicy";
import { Prisma } from "@prisma/client";
import { ApiError } from "../../core/errors/api-error";
import { canonicalizeJson, type CanonicalJson } from "./canonicalJson";

const COMPILER_VERSION = "form-workflow-plan-v1";
const MAX_CONDITION_DEPTH = 5;
const MAX_ROWS = 100;
const MAX_PATHS = 64;

type Field = { key: string; type: string; sensitive?: boolean; result_type?: string };
type Operand = { kind: "FIELD"; field: string } | { kind: "CONSTANT"; value: unknown };
type Row = { kind: "ROW"; left: { field: string }; operator: string; right?: Operand; row_condition?: Group };
type Group = { kind: "GROUP"; connector: "AND" | "OR"; items: Array<Row | Group> };
type BlockAction = { kind: "BLOCK"; source_block_id: number; assignment_mode?: "LOCKED" | "SELECT_BEFORE_SUBMIT"; assignment_policy?: unknown };
type ConditionAction = { kind: "CONDITION"; id: string; condition: Group; if_yes: Action[]; if_no: Action[] };
type Action = BlockAction | ConditionAction;
type Definition = { version: 1; actions: Action[] };
type BaseBlock = { id: number; completion_mode: string; minimum_required: number | null; steps: Array<{ id: number; completion_mode: string; minimum_required: number | null; assignments: unknown[] }> };

const OPERATORS: Record<string, Set<string>> = {
  TEXT: new Set(["EQ", "NE", "CONTAINS", "STARTS_WITH", "ENDS_WITH", "IS_EMPTY"]),
  LONG_TEXT: new Set(["EQ", "NE", "CONTAINS", "STARTS_WITH", "ENDS_WITH", "IS_EMPTY"]),
  NUMBER: new Set(["EQ", "NE", "GT", "GTE", "LT", "LTE", "BETWEEN"]),
  MONEY: new Set(["EQ", "NE", "GT", "GTE", "LT", "LTE", "BETWEEN"]),
  DATE: new Set(["EQ", "BEFORE", "AFTER", "BETWEEN"]),
  DATETIME: new Set(["EQ", "BEFORE", "AFTER", "BETWEEN"]),
  BOOLEAN: new Set(["IS_TRUE", "IS_FALSE"]),
  CHOICE: new Set(["EQ", "NE", "IN", "NOT_IN", "IS_EMPTY"]),
  MULTI_CHOICE: new Set(["CONTAINS", "IN", "NOT_IN", "IS_EMPTY"]),
  REFERENCE: new Set(["EQ", "NE", "IN", "NOT_IN", "IS_EMPTY"]),
  USER: new Set(["EQ", "IN", "IS_EMPTY"]), DEPARTMENT: new Set(["EQ", "IN", "IS_EMPTY"]), POSITION: new Set(["EQ", "IN", "IS_EMPTY"]),
  ARRAY: new Set(["ANY_ROW_MATCHES", "ALL_ROWS_MATCH", "COUNT"]),
};

function object(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function fail(message: string, details?: unknown): never { throw ApiError.badRequest(message, "FORM_WORKFLOW_PLAN_INVALID", details); }

function assignmentPolicy(value: unknown, block: BaseBlock) {
  if (!object(value) || !object(value.steps)) fail("SELECT_BEFORE_SUBMIT requires a step policy map");
  const normalized: Record<string, unknown> = {};
  for (const [stepId, raw] of Object.entries(value.steps)) {
    const step = block.steps.find((item) => item.id === Number(stepId));
    if (!step || !object(raw)) fail(`Assignment policy references an unknown Step: ${stepId}`);
    const types = Array.isArray(raw.allowed_assignment_types) ? [...new Set(raw.allowed_assignment_types.map(String))] : [];
    if (!types.length || types.some((type) => !["USER", "DEPARTMENT", "POSITION"].includes(type))) fail("Assignment policy has unsupported assignment types");
    const minimum = Number(raw.minimum_assignees); const maximum = Number(raw.maximum_assignees);
    if (!Number.isInteger(minimum) || !Number.isInteger(maximum) || minimum < 1 || maximum < minimum || maximum > 50) fail("Assignment policy min/max is invalid");
    const ids = (source: unknown) => {
      if (source === undefined) return [];
      if (!Array.isArray(source) || source.some(id => !Number.isSafeInteger(id) || id < 1)) fail("Invalid department restriction");
      return [...new Set(source)];
    };
    const roles = raw.allowed_role_codes === undefined ? [] : raw.allowed_role_codes;
    if (!Array.isArray(roles) || roles.some(code => typeof code !== "string" || !code.trim())) fail("Invalid role restriction");
    normalized[String(step.id)] = {
      allowed_assignment_types: types, allowed_department_ids: ids(raw.allowed_department_ids),
      allowed_role_codes: [...new Set(roles.map(code => code.trim().toUpperCase()))],
      allow_self: raw.allow_self === true, minimum_assignees: minimum, maximum_assignees: maximum,
    };
  }
  if (Object.keys(normalized).length === 0) fail("SELECT_BEFORE_SUBMIT requires at least one Step policy");
  return { steps: normalized };
}

function compatible(left: string, right: string) {
  if (left === right) return true;
  return [left, right].every((type) => ["NUMBER", "MONEY"].includes(type)) || [left, right].every((type) => ["DATE", "DATETIME"].includes(type));
}

function validateConstant(type: string, operator: string, value: unknown) {
  const between = operator === "BETWEEN";
  if (between && (!Array.isArray(value) || value.length !== 2)) fail("BETWEEN requires exactly two constant values");
  const values = between || ["IN", "NOT_IN"].includes(operator) ? (Array.isArray(value) ? value : [value]) : [value];
  for (const item of values) {
    if (["NUMBER", "MONEY"].includes(type) && (typeof item !== "number" || !Number.isFinite(item))) fail(`${type} comparison requires finite numbers`);
    if (["DATE", "DATETIME"].includes(type) && (typeof item !== "string" || Number.isNaN(Date.parse(item)))) fail(`${type} comparison requires ISO-compatible dates`);
    if (type === "BOOLEAN" && typeof item !== "boolean") fail("Boolean comparison requires a Boolean constant");
    if (["TEXT", "LONG_TEXT", "CHOICE", "REFERENCE", "USER", "DEPARTMENT", "POSITION"].includes(type) && !["string", "number"].includes(typeof item)) fail(`${type} comparison requires a scalar constant`);
  }
}

export function compileFormWorkflowPlan(input: { definition: unknown; fieldCatalog: Field[]; baseBlocks: BaseBlock[] }) {
  if (!object(input.definition) || input.definition.version !== 1 || !Array.isArray(input.definition.actions)) fail("Plan must use form-workflow-plan/v1 actions");
  const definition = input.definition as unknown as Definition;
  const fields = new Map(input.fieldCatalog.map((field) => [
    field.key, field.type === "COMPUTED" && field.result_type === "NUMBER" ? { ...field, type: "NUMBER" } : field,
  ]));
  const blocks = new Map(input.baseBlocks.map((block) => [block.id, block]));
  const dependencies = new Set<string>(); const conditionIds = new Set<string>(); let rows = 0;

  const condition = (node: unknown, depth: number, arrayScope?: string): Group => {
    if (depth > MAX_CONDITION_DEPTH || !object(node) || node.kind !== "GROUP" || !["AND", "OR"].includes(String(node.connector)) || !Array.isArray(node.items) || node.items.length === 0) fail("Condition group is invalid or too deeply nested");
    return { kind: "GROUP", connector: node.connector as "AND" | "OR", items: node.items.map((item) => {
      if (object(item) && item.kind === "GROUP") return condition(item, depth + 1, arrayScope);
      if (!object(item) || item.kind !== "ROW" || !object(item.left) || typeof item.left.field !== "string" || typeof item.operator !== "string") fail("Condition row is invalid");
      rows += 1; if (rows > MAX_ROWS) fail("Plan has too many condition rows");
      const fieldKey = arrayScope && !item.left.field.includes(".") ? `${arrayScope}[].${item.left.field}` : item.left.field;
      const field = fields.get(fieldKey); if (!field) fail(`Unknown Condition field: ${fieldKey}`);
      dependencies.add(fieldKey);
      if (!OPERATORS[field.type]?.has(item.operator)) fail(`Operator ${item.operator} is not valid for ${field.type}`);
      if (["IS_EMPTY", "IS_TRUE", "IS_FALSE"].includes(item.operator)) return { kind: "ROW", left: { field: fieldKey }, operator: item.operator };
      if (field.type === "ARRAY" && ["ANY_ROW_MATCHES", "ALL_ROWS_MATCH"].includes(item.operator)) {
        if (!item.row_condition) fail(`${item.operator} requires row_condition`);
        return { kind: "ROW", left: { field: fieldKey }, operator: item.operator, row_condition: condition(item.row_condition, depth + 1, fieldKey) };
      }
      if (!object(item.right) || !["FIELD", "CONSTANT"].includes(String(item.right.kind))) fail(`${item.operator} requires a right operand`);
      const right = item.right as unknown as Operand;
      if (right.kind === "FIELD") {
        if (item.operator === "BETWEEN") fail("BETWEEN requires two constant bounds");
        const rightField = fields.get(right.field); if (!rightField || !compatible(field.type, rightField.type)) fail("Condition field operands have incompatible types");
        dependencies.add(right.field);
      } else validateConstant(field.type === "ARRAY" ? "NUMBER" : field.type, item.operator, right.value);
      return { kind: "ROW", left: { field: fieldKey }, operator: item.operator, right };
    }) };
  };

  const actions = (source: unknown, depth = 0): Action[] => {
    if (!Array.isArray(source) || depth > MAX_CONDITION_DEPTH) fail("Plan action tree is invalid or too deeply nested");
    return source.map((raw) => {
      if (!object(raw)) fail("Plan action must be an object");
      if (raw.kind === "BLOCK") {
        const blockId = Number(raw.source_block_id); const block = blocks.get(blockId); if (!block) fail(`Unknown base Workflow block: ${blockId}`);
        const assignmentMode = raw.assignment_mode === undefined ? "LOCKED" : raw.assignment_mode;
        if (!["LOCKED", "SELECT_BEFORE_SUBMIT"].includes(String(assignmentMode))) fail("Unsupported assignment mode");
        const policy = assignmentMode === "SELECT_BEFORE_SUBMIT" ? assignmentPolicy(raw.assignment_policy, block) : undefined;
        return { kind: "BLOCK", source_block_id: blockId, assignment_mode: assignmentMode as BlockAction["assignment_mode"], ...(policy ? { assignment_policy: policy } : {}) };
      }
      if (raw.kind === "CONDITION") {
        if (typeof raw.id !== "string" || !/^[a-z][a-z0-9_-]{0,63}$/.test(raw.id) || conditionIds.has(raw.id)) fail("Condition ID must be unique and stable");
        conditionIds.add(raw.id);
        return { kind: "CONDITION", id: raw.id, condition: condition(raw.condition, 1), if_yes: actions(raw.if_yes, depth + 1), if_no: actions(raw.if_no, depth + 1) };
      }
      fail("Unsupported Form Workflow Plan action");
    });
  };

  const compiledActions = actions(definition.actions);
  const paths = (source: Action[]): number[][] => source.reduce<number[][]>((prefixes, action) => {
    if (action.kind === "BLOCK") return prefixes.map((prefix) => [...prefix, action.source_block_id]);
    const yes = paths(action.if_yes); const no = paths(action.if_no);
    const expanded = prefixes.flatMap((prefix) => [...yes, ...no].map((branch) => [...prefix, ...branch]));
    if (expanded.length > MAX_PATHS) fail("Plan has too many possible resolution paths");
    return expanded;
  }, [[]]);
  const possiblePaths = paths(compiledActions);
  if (!possiblePaths.length || possiblePaths.some((path) => path.length === 0 || new Set(path).size !== path.length)) fail("Every resolution path must contain unique Workflow blocks");
  function validatePolicy(target: Pick<BaseBlock, "id" | "completion_mode" | "minimum_required">, count: number) {
    const mode = workflowCompletionModes.find(value => value === target.completion_mode);
    if (!mode) fail("Unknown completion mode");
    try { validateCompletionPolicy(mode, target.minimum_required, count); }
    catch { fail(`Invalid completion policy for workflow element ${target.id}`); }
  }
  for (const blockId of new Set(possiblePaths.flat())) {
    const block = blocks.get(blockId)!;
    validatePolicy(block, block.steps.length);
    for (const step of block.steps) validatePolicy(step, step.assignments.length);
  }
  const compiled = canonicalizeJson({ schema: "form-workflow-plan/v1", compiler_version: COMPILER_VERSION, actions: compiledActions });
  const manifest = canonicalizeJson({ field_keys: [...dependencies].sort(), source_block_ids: [...new Set(possiblePaths.flat())].sort((a, b) => a - b), condition_ids: [...conditionIds].sort() });
  return { compiledPlan: compiled.value, dependencyManifest: manifest.value, planHash: compiled.hash, compilerVersion: COMPILER_VERSION };
}

function getValue(source: unknown, key: string) { return key.split(".").reduce<unknown>((value, part) => object(value) ? value[part] : undefined, source); }
function decimal(value: unknown) { try { return new Prisma.Decimal(value as Prisma.Decimal.Value); } catch { throw ApiError.badRequest("Condition value is not numeric", "FORM_WORKFLOW_CONDITION_ERROR"); } }
function merge(left: unknown, right: unknown): unknown { if (!object(left) || !object(right)) return right ?? left; const output: Record<string, unknown> = { ...left }; for (const [key, value] of Object.entries(right)) output[key] = key in output ? merge(output[key], value) : value; return output; }

export function evaluateCompiledCondition(group: Group, snapshot: unknown) {
  const zones = object(snapshot) ? snapshot : {};
  let evaluationRoot: unknown = "user_input" in zones ? merge(zones.user_input ?? {}, zones.computed ?? {}) : snapshot;
  if ("user_input" in zones) {
    evaluationRoot = merge(evaluationRoot, zones.references ?? {});
    const context = object(zones.system_context) ? zones.system_context : {};
    evaluationRoot = merge(evaluationRoot, { system: context.system ?? {}, creator: context.creator ?? {}, document: context.document ?? {} });
  }
  const evidence: Array<Record<string, CanonicalJson>> = [];
  const evaluateGroup = (node: Group, scope: unknown = evaluationRoot): boolean => {
    const values = node.items.map((item) => {
      if (item.kind === "GROUP") return evaluateGroup(item, scope);
      const lookupKey = scope === evaluationRoot ? item.left.field.replace(/\[\]/g, "") : item.left.field.includes("[].") ? item.left.field.split("[].").slice(1).join("[].") : item.left.field;
      const left = getValue(scope, lookupKey);
      const right = item.right?.kind === "FIELD" ? getValue(evaluationRoot, item.right.field) : item.right?.kind === "CONSTANT" ? item.right.value : undefined;
      let result: boolean;
      switch (item.operator) {
        case "IS_EMPTY": result = left === undefined || left === null || left === "" || (Array.isArray(left) && left.length === 0); break;
        case "IS_TRUE": result = left === true; break; case "IS_FALSE": result = left === false; break;
        case "EQ": result = ["number", "bigint"].includes(typeof left) && ["number", "bigint"].includes(typeof right) ? decimal(left).eq(decimal(right)) : left === right; break;
        case "NE": result = left !== right; break; case "GT": result = decimal(left).gt(decimal(right)); break; case "GTE": result = decimal(left).gte(decimal(right)); break; case "LT": result = decimal(left).lt(decimal(right)); break; case "LTE": result = decimal(left).lte(decimal(right)); break;
        case "BETWEEN": {
          if (!Array.isArray(right) || right.length !== 2) throw ApiError.badRequest("Invalid condition bounds", "FORM_WORKFLOW_CONDITION_ERROR");
          // Compiled date bounds are ISO strings. Numeric bounds are finite numbers.
          if (typeof right[0] === "string") {
            const time = Date.parse(String(left));
            result = time >= Date.parse(right[0]) && time <= Date.parse(right[1]);
          } else {
            result = decimal(left).gte(decimal(right[0])) && decimal(left).lte(decimal(right[1]));
          }
          break;
        }
        case "CONTAINS": result = typeof left === "string" ? left.includes(String(right)) : Array.isArray(left) && left.includes(right); break;
        case "STARTS_WITH": result = typeof left === "string" && left.startsWith(String(right)); break; case "ENDS_WITH": result = typeof left === "string" && left.endsWith(String(right)); break;
        case "IN": result = Array.isArray(right) && right.includes(left); break; case "NOT_IN": result = Array.isArray(right) && !right.includes(left); break;
        case "BEFORE": result = new Date(String(left)).getTime() < new Date(String(right)).getTime(); break; case "AFTER": result = new Date(String(left)).getTime() > new Date(String(right)).getTime(); break;
        case "COUNT": result = Array.isArray(left) && decimal(left.length).eq(decimal(right)); break;
        case "ANY_ROW_MATCHES": result = Array.isArray(left) && !!item.row_condition && left.some((row) => evaluateGroup(item.row_condition!, row)); break;
        case "ALL_ROWS_MATCH": result = Array.isArray(left) && !!item.row_condition && left.length > 0 && left.every((row) => evaluateGroup(item.row_condition!, row)); break;
        default: throw ApiError.badRequest("Unsupported compiled Condition operator", "FORM_WORKFLOW_CONDITION_ERROR");
      }
      evidence.push({ field: item.left.field, operator: item.operator, result });
      return result;
    });
    return node.connector === "AND" ? values.every(Boolean) : values.some(Boolean);
  };
  return { result: evaluateGroup(group), evidence };
}

export type CompiledPlanAction = Action;
