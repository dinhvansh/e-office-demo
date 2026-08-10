import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { prisma } from "../src/config/prisma";
import { getPublicSigningCompletionView } from "../src/modules/public/publicSigningCompletion.view";

const originalFindFirst = prisma.workflow_tasks.findFirst;
const originalFindMany = prisma.workflow_tasks.findMany;

afterEach(() => {
  (prisma.workflow_tasks as unknown as { findFirst: unknown }).findFirst = originalFindFirst;
  (prisma.workflow_tasks as unknown as { findMany: unknown }).findMany = originalFindMany;
});

test("a completed external signer sees the active next Runtime V2 actor without a download", async () => {
  (prisma.workflow_tasks as unknown as { findFirst: unknown }).findFirst = async () => ({
    workflow_instance_id: 3,
    workflow_instance: { runtime_status: "ACTIVE" },
  });
  (prisma.workflow_tasks as unknown as { findMany: unknown }).findMany = async () => [{
    id: 10,
    workflow_instance_step: { step_order: 3, name: "Phê duyệt cuối", step_type: "APPROVAL" },
    participant: { role_label: "Quản lý", external_name: null, user: { full_name: "Nguyen Van Manager", email: "manager@example.test" } },
  }];

  const view = await getPublicSigningCompletionView({
    workflowTaskId: 9,
    tenantId: 1,
    signRequestStatus: "in_progress",
    documentStatus: "pending_approval",
    signedFilePath: null,
  });

  assert.deepEqual(view, {
    workflow_complete: false,
    artifact_ready: false,
    artifact_status: "waiting_workflow",
    next_step: {
      order: 3,
      name: "Phê duyệt cuối",
      step_type: "APPROVAL",
      actors: [{ name: "Nguyen Van Manager", role: "Quản lý" }],
    },
  });
});

test("download is exposed only after runtime completion and artifact persistence", async () => {
  (prisma.workflow_tasks as unknown as { findFirst: unknown }).findFirst = async () => ({
    workflow_instance_id: 3,
    workflow_instance: { runtime_status: "COMPLETED" },
  });
  const view = await getPublicSigningCompletionView({
    workflowTaskId: 9,
    tenantId: 1,
    signRequestStatus: "completed",
    documentStatus: "completed",
    signedFilePath: "tenant/1/final.pdf",
  });
  assert.equal(view.workflow_complete, true);
  assert.equal(view.artifact_ready, true);
  assert.equal(view.artifact_status, "ready");
  assert.equal(view.next_step, null);
});
