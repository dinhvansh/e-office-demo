import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const backendRoot = path.resolve(__dirname, "..", "..");
const schema = fs.readFileSync(path.join(backendRoot, "prisma/schema.prisma"), "utf8");
const migration = fs.readFileSync(
  path.join(backendRoot, "prisma/migrations/20260804130000_workflow_runtime_v2_schema/migration.sql"),
  "utf8",
);

test("Workflow Runtime V2 schema exposes only the approved release step types", () => {
  const stepType = schema.match(/enum WorkflowStepType \{([\s\S]*?)\}/)?.[1] ?? "";
  assert.deepEqual(
    stepType.match(/[A-Z][A-Z_]+/g),
    ["APPROVAL", "INTERNAL_ELECTRONIC_SIGN", "USB_TOKEN_SIGN", "EXTERNAL_SIGN"],
  );
  assert.match(schema, /enum WorkflowCompletionMode \{\s+ALL\s+ANY\s+MINIMUM_N\s+\}/);
});

test("Workflow Runtime V2 migration is additive and contains the tenant isolation constraints", () => {
  assert.doesNotMatch(migration, /\bDROP\s+(?:TABLE|COLUMN|TYPE|INDEX)\b/i);
  for (const table of [
    "workflow_step_assignments",
    "workflow_instance_steps",
    "workflow_instance_participants",
    "workflow_tasks",
  ]) {
    assert.match(migration, new RegExp(`CREATE TABLE "${table}"`));
  }
  assert.match(migration, /workflow_instance_steps_workflow_instance_id_tenant_id_fkey/);
  assert.match(migration, /workflow_instance_participants_workflow_instance_step_id_t_fkey/);
  assert.match(migration, /workflow_tasks_workflow_instance_participant_id_tenant_id_fkey/);
  assert.match(migration, /workflow_step_assignments_shape_check/);
  assert.match(migration, /workflow_instance_participants_identity_check/);
});

test("workflow tasks remain orchestration-only and do not contain signing secrets or artifacts", () => {
  const taskModel = schema.match(/model workflow_tasks \{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.doesNotMatch(taskModel, /\b(?:otp|pin|certificate|pkcs|pades|signature_image|pdf|artifact|previous_task)\b/i);
  assert.match(taskModel, /completion_key\s+String\?/);
  assert.match(taskModel, /@@unique\(\[workflow_instance_step_id, workflow_instance_participant_id\]\)/);
});
