import assert from "node:assert/strict";
import test from "node:test";
import { workflowRuntimeService } from "../src/modules/workflows/workflowRuntime.service";

for (const usb of [true, false]) test(usb ? "final Runtime V2 USB task completes from the already persisted PAdES artifact"
  : "a progressive electronic PDF must be replaced after the last task", async () => {
  const events: Array<{ event_type: string; deduplication_key: string }> = [];
  const documentUpdates: Array<Record<string, unknown>> = [];
  const requestUpdates: Array<Record<string, unknown>> = [];
  const runtimeUpdates: Array<Record<string, unknown>> = [];
  const completedTask = { id: 15, status: "COMPLETED" };
  const task = {
    id: 15,
    tenant_id: 1,
    status: "ACTIVE",
    workflow_instance_id: 7,
    workflow_instance_step_id: 8,
    completion_key: null,
    workflow_instance_step: { id: 8, step_type: usb ? "USB_TOKEN_SIGN" : "INTERNAL_ELECTRONIC_SIGN", status: "ACTIVE", completion_mode: "ALL", minimum_required: null, eligible_count: 1, workflow_instance_block_id: 12 },
    workflow_instance: { id: 7, document_id: 9, runtime_status: "ACTIVE" },
  };
  const artifactMetadata = {
    origin: "usb_token_pades",
    preserve_exact_bytes: true,
    storage_key: "storage/tenants/1/documents/9/versions/usb-token-session.pdf",
  };

  const tx = {
    $queryRaw: async () => [{ id: 7 }],
    workflow_tasks: {
      findFirst: async () => task,
      findMany: async () => [{ id: 15, status: "COMPLETED", counts_toward_policy: true }],
      updateMany: async () => ({ count: 1 }),
      findUniqueOrThrow: async () => completedTask,
    },
    workflow_instance_steps: {
      updateMany: async () => ({ count: 1 }),
    },
    workflow_instance_blocks: {
      findFirstOrThrow: async () => ({ id: 12, completion_mode: "ALL", minimum_required: null, eligible_count: 1, steps: [{ id: 8, status: "COMPLETED", counts_toward_policy: true }] }),
      updateMany: async () => ({ count: 1 }),
      findFirst: async () => null,
    },
    workflow_instances: {
      updateMany: async (input: { data: Record<string, unknown> }) => {
        runtimeUpdates.push(input.data);
        return { count: 1 };
      },
    },
    documents: {
      findFirstOrThrow: async () => ({
        sign_request_id: 10,
        signed_file_path: usb ? artifactMetadata.storage_key : "progressive.pdf",
        hash: "signed-sha256",
        artifact_metadata: usb ? artifactMetadata : null,
      }),
      findFirst: async () => ({ status: "in_progress" }),
      update: async (input: { data: Record<string, unknown> }) => {
        documentUpdates.push(input.data);
        return {};
      },
      updateMany: async (input: { data: Record<string, unknown> }) => {
        documentUpdates.push(input.data);
        return { count: 1 };
      },
    },
    sign_requests: {
      findFirst: async () => ({ id: 10 }),
      update: async (input: { data: Record<string, unknown> }) => {
        requestUpdates.push(input.data);
        return {};
      },
      updateMany: async (input: { data: Record<string, unknown> }) => {
        requestUpdates.push(input.data);
        return { count: 1 };
      },
    },
    outbox_events: {
      create: async () => ({}),
      createMany: async ({ data }: { data: typeof events }) => {
        events.push(...data);
        return { count: data.length };
      },
    },
    audit_logs: {
      create: async () => ({}),
    },
  };

  const result = await workflowRuntimeService.completeTaskInTransaction(tx as never, 15, 1, usb ? "usb-session:session-1" : "signer:2");

  assert.equal(result, completedTask);
  assert.equal(runtimeUpdates[0].runtime_status, "COMPLETED");
  const jobs = events.filter(event => event.event_type === "SIGNED_ARTIFACT_REQUESTED");
  if (!usb) {
    assert.deepEqual(documentUpdates, [{ status: "generating_artifact" }]);
    assert.deepEqual(requestUpdates, [{ status: "generating_artifact" }]);
    assert.deepEqual(jobs.map(job => job.deduplication_key), ["signed-artifact:runtime:7"]);
    return;
  }
  assert.equal(jobs.length, 0);
  assert.deepEqual(documentUpdates[documentUpdates.length - 1], {
    status: "completed",
    signed_file_path: artifactMetadata.storage_key,
    hash: "signed-sha256",
    artifact_metadata: artifactMetadata,
  });
  assert.deepEqual(requestUpdates[requestUpdates.length - 1], { status: "completed" });
});
