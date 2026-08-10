import assert from "node:assert/strict";
import test from "node:test";
import { workflowRuntimeService } from "../src/modules/workflows/workflowRuntime.service";

test("final Runtime V2 USB task completes from the already persisted PAdES artifact", async () => {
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
    workflow_instance_step: { id: 8, step_type: "USB_TOKEN_SIGN" },
    workflow_instance: { id: 7, document_id: 9 },
  };
  const artifactMetadata = {
    origin: "usb_token_pades",
    preserve_exact_bytes: true,
    storage_key: "storage/tenants/1/documents/9/versions/usb-token-session.pdf",
  };

  const tx = {
    workflow_tasks: {
      findFirst: async () => task,
      updateMany: async () => ({ count: 1 }),
      count: async () => 0,
      findUniqueOrThrow: async () => completedTask,
    },
    workflow_instance_steps: {
      update: async () => ({}),
      findFirst: async () => null,
    },
    workflow_instances: {
      update: async (input: { data: Record<string, unknown> }) => {
        runtimeUpdates.push(input.data);
        return {};
      },
    },
    documents: {
      findUniqueOrThrow: async () => ({
        sign_request_id: 10,
        signed_file_path: artifactMetadata.storage_key,
        hash: "signed-sha256",
        artifact_metadata: artifactMetadata,
      }),
      findUnique: async () => ({ status: "in_progress" }),
      update: async (input: { data: Record<string, unknown> }) => {
        documentUpdates.push(input.data);
        return {};
      },
    },
    sign_requests: {
      update: async (input: { data: Record<string, unknown> }) => {
        requestUpdates.push(input.data);
        return {};
      },
    },
    outbox_events: {
      create: async () => ({}),
      createMany: async () => ({ count: 1 }),
    },
  };

  const result = await workflowRuntimeService.completeTaskInTransaction(tx as never, 15, 1, "usb-session:session-1");

  assert.equal(result, completedTask);
  assert.equal(runtimeUpdates[0].runtime_status, "COMPLETED");
  assert.deepEqual(documentUpdates[documentUpdates.length - 1], {
    status: "completed",
    signed_file_path: artifactMetadata.storage_key,
    hash: "signed-sha256",
    artifact_metadata: artifactMetadata,
  });
  assert.deepEqual(requestUpdates[requestUpdates.length - 1], { status: "completed" });
});
