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

test("invalid block and step thresholds fail at compile time", () => {
  for (const minimum_required of [-1, 0, 0.5, 2]) {
    for (const level of ["block", "step"]) {
      const baseBlocks = structuredClone(blocks);
      Object.assign(level === "block" ? baseBlocks[0] : baseBlocks[0].steps[0], { completion_mode: "MINIMUM_N", minimum_required });
      assert.throws(() => compileFormWorkflowPlan({ definition, fieldCatalog: fields, baseBlocks }), { code: "FORM_WORKFLOW_PLAN_INVALID" });
    }
  }
});

test("date and money ranges include both endpoints and flatten one branch", () => {
  for (const [type, values] of [["DATE", ["2026-01-31", "2026-02-01", "2026-02-28", "2026-03-01"]], ["MONEY", [9, 10, 20, 21]]] as const) {
    const row = { kind: "ROW", left: { field: "value" }, operator: "BETWEEN", right: { kind: "CONSTANT", value: values.slice(1, 3) } };
    const route = { kind: "CONDITION", id: "range", condition: { kind: "GROUP", connector: "AND", items: [row] },
      if_yes: [{ kind: "BLOCK", source_block_id: 2 }], if_no: [{ kind: "BLOCK", source_block_id: 3 }] };
    const plan = compileFormWorkflowPlan({ definition: { version: 1, actions: [definition.actions[0], route] }, fieldCatalog: [{ key: "value", type }], baseBlocks: blocks });
    const { actions } = plan.compiledPlan as unknown as { actions: CompiledPlanAction[] };
    values.forEach((value, i) => assert.deepEqual(resolvePlanActions(actions, { user_input: { value } }).blockIds, [1, i === 1 || i === 2 ? 2 : 3]));
  }
});

test("malformed assignment restrictions cannot become unrestricted lists", () => {
  for (const bad of [{ allowed_department_ids: [-1] }, { allowed_role_codes: [" "] }, { allowed_department_ids: "1" }]) {
    const policy = { allowed_assignment_types: ["USER"], minimum_assignees: 1, maximum_assignees: 2, ...bad };
    const action = { kind: "BLOCK", source_block_id: 1, assignment_mode: "SELECT_BEFORE_SUBMIT", assignment_policy: { steps: { 10: policy } } };
    assert.throws(() => compileFormWorkflowPlan({ definition: { version: 1, actions: [action] }, fieldCatalog: fields, baseBlocks: blocks }), { code: "FORM_WORKFLOW_PLAN_INVALID" });
  }
});

test("pre-submit targets must be unique and match the selected type", async () => {
  const { validateAssignmentTargets } = await import("../src/modules/dynamicForms/preSubmitAssignment.service");
  const group = { assignment_type: "DEPARTMENT", department_id: 1 } as const;
  assert.throws(() => validateAssignmentTargets([group, group]));
  assert.throws(() => validateAssignmentTargets([{ ...group, user_id: 3 }]));
  assert.throws(() => validateAssignmentTargets([{ assignment_type: "USER" }]));
  assert.doesNotThrow(() => validateAssignmentTargets([group, { assignment_type: "POSITION", position_id: 1 }]));
});
