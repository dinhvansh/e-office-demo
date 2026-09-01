import assert from "node:assert/strict";
import test from "node:test";
import { compileFormWorkflowPlan, evaluateCompiledCondition, type CompiledPlanAction } from "../src/modules/dynamicForms/formWorkflowPlan.compiler";
import { resolvePlanActions } from "../src/modules/dynamicForms/formWorkflowPlan.service";

const fields = [
  { key: "payment.total", type: "MONEY" }, { key: "payment.scope", type: "CHOICE" },
  { key: "payment.urgent", type: "BOOLEAN" }, { key: "payment.lines", type: "ARRAY" },
  { key: "payment.lines[].amount", type: "MONEY" }, { key: "payment.lines[].description", type: "TEXT" },
];
const blocks = [1, 2, 3, 4].map((id) => ({ id, completion_mode: "ALL", minimum_required: null, steps: [{ id: id * 10, completion_mode: "ALL", minimum_required: null, assignments: [{}] }] }));
const definition = {
  version: 1,
  actions: [
    { kind: "BLOCK", source_block_id: 1 },
    { kind: "CONDITION", id: "high_or_overseas", condition: { kind: "GROUP", connector: "OR", items: [
      { kind: "ROW", left: { field: "payment.total" }, operator: "GTE", right: { kind: "CONSTANT", value: 100_000_000 } },
      { kind: "GROUP", connector: "AND", items: [
        { kind: "ROW", left: { field: "payment.scope" }, operator: "EQ", right: { kind: "CONSTANT", value: "OVERSEAS" } },
        { kind: "ROW", left: { field: "payment.urgent" }, operator: "IS_TRUE" },
      ] },
    ] }, if_yes: [{ kind: "BLOCK", source_block_id: 2 }], if_no: [
      { kind: "CONDITION", id: "large_line", condition: { kind: "GROUP", connector: "AND", items: [
        { kind: "ROW", left: { field: "payment.lines" }, operator: "ANY_ROW_MATCHES", row_condition: { kind: "GROUP", connector: "AND", items: [
          { kind: "ROW", left: { field: "amount" }, operator: "GT", right: { kind: "CONSTANT", value: 50_000_000 } },
        ] } },
      ] }, if_yes: [{ kind: "BLOCK", source_block_id: 3 }], if_no: [{ kind: "BLOCK", source_block_id: 4 }] },
    ] },
  ],
};

test("Plan compiler deterministically validates nested AND/OR, ELSE-IF and repeating-row predicates", () => {
  const first = compileFormWorkflowPlan({ definition, fieldCatalog: fields, baseBlocks: blocks });
  const second = compileFormWorkflowPlan({ definition: structuredClone(definition), fieldCatalog: fields, baseBlocks: blocks });
  assert.equal(first.planHash, second.planHash);
  assert.deepEqual((first.dependencyManifest as { field_keys: string[] }).field_keys, ["payment.lines", "payment.lines[].amount", "payment.scope", "payment.total", "payment.urgent"]);
  assert.deepEqual((first.dependencyManifest as { source_block_ids: number[] }).source_block_ids, [1, 2, 3, 4]);
});

test("Plan resolver selects exactly one branch and flattens to linear block order", () => {
  const compiled = compileFormWorkflowPlan({ definition, fieldCatalog: fields, baseBlocks: blocks }).compiledPlan as unknown as { actions: CompiledPlanAction[] };
  const high = resolvePlanActions(compiled.actions, { user_input: { payment: { total: 120_000_000, scope: "LOCAL", urgent: false, lines: [] } }, computed: {}, references: {}, system_context: {} });
  assert.deepEqual(high.blockIds, [1, 2]);
  assert.deepEqual(high.results.map((item) => item.selected_branch), ["IF_YES"]);
  const line = resolvePlanActions(compiled.actions, { user_input: { payment: { total: 10, scope: "LOCAL", urgent: false, lines: [{ amount: 70_000_000 }] } }, computed: {}, references: {}, system_context: {} });
  assert.deepEqual(line.blockIds, [1, 3]);
  assert.deepEqual(line.results.map((item) => item.selected_branch), ["IF_NO", "IF_YES"]);
  const ordinary = resolvePlanActions(compiled.actions, { user_input: { payment: { total: 10, scope: "LOCAL", urgent: false, lines: [{ amount: 20 }] } }, computed: {}, references: {}, system_context: {} });
  assert.deepEqual(ordinary.blockIds, [1, 4]);
});

test("Condition evaluator reads computed values from the canonical four-zone snapshot", () => {
  const group = { kind: "GROUP", connector: "AND", items: [{ kind: "ROW", left: { field: "payment.total" }, operator: "GTE", right: { kind: "CONSTANT", value: 100 } }] } as any;
  assert.equal(evaluateCompiledCondition(group, { user_input: { payment: {} }, computed: { payment: { total: 100 } }, references: {}, system_context: {} }).result, true);
});

test("Plan compiler rejects unknown fields, invalid typed operators and impossible paths", () => {
  const unknown = structuredClone(definition) as any; unknown.actions[1].condition.items[0].left.field = "payment.missing";
  assert.throws(() => compileFormWorkflowPlan({ definition: unknown, fieldCatalog: fields, baseBlocks: blocks }), (error: unknown) => (error as { code?: string }).code === "FORM_WORKFLOW_PLAN_INVALID");
  const invalidOperator = structuredClone(definition) as any; invalidOperator.actions[1].condition.items[0].operator = "CONTAINS";
  assert.throws(() => compileFormWorkflowPlan({ definition: invalidOperator, fieldCatalog: fields, baseBlocks: blocks }));
  const duplicate = { version: 1, actions: [{ kind: "BLOCK", source_block_id: 1 }, { kind: "BLOCK", source_block_id: 1 }] };
  assert.throws(() => compileFormWorkflowPlan({ definition: duplicate, fieldCatalog: fields, baseBlocks: blocks }));
});

test("Phase 3 does not introduce Condition or branch state into Runtime models", async () => {
  const { readFile } = await import("node:fs/promises");
  const schema = await readFile("prisma/schema.prisma", "utf8");
  const runtimeModels = ["workflow_blocks", "workflow_instances", "workflow_instance_blocks", "workflow_instance_steps"];
  const runtime = runtimeModels.map((name) => schema.match(new RegExp(`model ${name} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? "").join("\n");
  assert.doesNotMatch(runtime, /block_type|condition_branch|parent_condition|runtime_condition|selected_branch/);
});
