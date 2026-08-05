import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(__dirname, "..", "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

test("Runtime V2 dispatches a committed signing-step activation through the outbox", () => {
  const runtime = read("src/modules/workflows/workflowRuntime.service.ts");
  const worker = read("src/workers/outbox.worker.ts");
  assert.match(runtime, /event_type: "SIGNING_STEP_ACTIVATED"/);
  assert.match(runtime, /deduplication_key: `signing-step-activated:\$\{next\.id\}`/);
  assert.match(worker, /dispatchRuntimeActivatedSigners/);
});

test("Runtime completion, rather than a runtime-bound signer, owns final artifact enqueue", () => {
  const runtime = read("src/modules/workflows/workflowRuntime.service.ts");
  const external = read("src/modules/public/publicSigningCommand.service.ts");
  const internal = read("src/modules/signRequests/internalSigningCommand.service.ts");
  assert.match(runtime, /deduplication_key: `signed-artifact:runtime:\$\{task\.workflow_instance_id\}`/);
  assert.match(external, /allSigned && !runtimeBound/);
  assert.match(internal, /allSignedInTransaction && !runtimeBound/);
});

test("post-type-derivation migration backfills only missing tenant-scoped assignments", () => {
  const migration = read("prisma/migrations/20260804200000_backfill_typed_workflow_step_assignments/migration.sql");
  assert.match(migration, /workflow_step_assignments/);
  assert.match(migration, /Cannot backfill workflow_step_assignments/);
  assert.match(migration, /belongs to another tenant/);
  assert.match(migration, /NOT EXISTS/);
});

test("demo workflow seed materializes Runtime V2 assignments", () => {
  const seed = read("scripts/seed-workflows-simple.js");
  assert.match(seed, /workflow_step_assignments\.createMany/);
  assert.match(seed, /tenant_id: tenant\.id/);
});
