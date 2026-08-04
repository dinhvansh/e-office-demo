import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/config/prisma";
import { workflowRuntimeService } from "../src/modules/workflows/workflowRuntime.service";
import { workflowTaskHandlers } from "../src/modules/workflows/workflowTaskHandlers";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";

test("V2 runtime submits sequential snapshots and completes idempotently", { skip: !enabled }, async () => {
  const prefix = `runtime-v2-${process.pid}-${Date.now()}`;
  const tenant = await prisma.tenants.create({ data: { name: prefix, domain: `${prefix}.test`, status: "active" } });
  const owner = await prisma.users.create({ data: { tenant_id: tenant.id, email: `${prefix}-owner@test.local`, password_hash: "test-only", status: "active" } });
  const approver = await prisma.users.create({ data: { tenant_id: tenant.id, email: `${prefix}-approver@test.local`, password_hash: "test-only", status: "active" } });
  const document = await prisma.documents.create({ data: { tenant_id: tenant.id, owner_id: owner.id, file_path: `${prefix}.pdf`, original_file_name: `${prefix}.pdf`, title: prefix, status: "draft" } });
  const signRequest = await prisma.sign_requests.create({ data: { tenant_id: tenant.id, document_id: document.id, status: "draft" } });
  await prisma.documents.update({ where: { id: document.id }, data: { sign_request_id: signRequest.id } });
  const workflow = await prisma.workflows.create({ data: { tenant_id: tenant.id, name: prefix, approval_mode: "sequential", is_active: true, created_by: owner.id } });
  const steps = await prisma.workflow_steps.createMany({ data: [
    { workflow_id: workflow.id, step_order: 1, step_name: "Approve", approver_type: "user", approver_id: approver.id, assignee_type: "specific_user", assignee_user_id: approver.id, participant_role: "approver", step_type: "APPROVAL", due_in_days: 2 },
    { workflow_id: workflow.id, step_order: 2, step_name: "Sign", approver_type: "user", approver_id: owner.id, assignee_type: "specific_user", assignee_user_id: owner.id, participant_role: "signer", signature_method: "electronic", step_type: "INTERNAL_ELECTRONIC_SIGN", due_in_days: 2 },
  ] });
  assert.equal(steps.count, 2);
  try {
    const instance = await workflowRuntimeService.submit({ tenantId: tenant.id, documentId: document.id, workflowId: workflow.id, userId: owner.id });
    assert.equal(instance.runtime_status, "ACTIVE");
    assert.equal(await prisma.workflow_instance_steps.count({ where: { workflow_instance_id: instance.id } }), 2);
    const task = await prisma.workflow_tasks.findFirstOrThrow({ where: { workflow_instance_id: instance.id, status: "ACTIVE" } });
    const approval = await prisma.document_approvals.findFirstOrThrow({ where: { workflow_task_id: task.id } });
    await workflowRuntimeService.completeApproval({ approvalId: approval.id, tenantId: tenant.id, userId: approver.id });
    const next = await prisma.workflow_tasks.findFirstOrThrow({ where: { workflow_instance_id: instance.id, status: "ACTIVE" } });
    const runtimeSigner = await prisma.signers.findFirstOrThrow({ where: { workflow_task_id: next.id } });
    assert.equal(runtimeSigner.user_id, owner.id);
    assert.equal(runtimeSigner.status, "pending");
    await workflowTaskHandlers.internalElectronicSign.bindSignRequest(next.id, tenant.id, signRequest.id);
    const rebound = await workflowTaskHandlers.internalElectronicSign.bindSignRequest(next.id, tenant.id, signRequest.id);
    assert.equal(rebound.sign_request_id, signRequest.id);
    await workflowRuntimeService.completeTask(next.id, tenant.id, "sign-1");
    await workflowRuntimeService.completeTask(next.id, tenant.id, "sign-1");
    const completed = await prisma.workflow_instances.findUniqueOrThrow({ where: { id: instance.id } });
    assert.equal(completed.runtime_status, "COMPLETED");
    const events = await prisma.outbox_events.findMany({ where: { aggregate_id: String(instance.id) }, select: { event_type: true, deduplication_key: true } });
    assert.deepEqual(events.map((event) => event.event_type).sort(), ["workflow.started", "workflow.task.completed", "workflow.task.completed"].sort());
  } finally {
    await prisma.outbox_events.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.usb_token_signing_sessions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.signers.deleteMany({ where: { sign_request: { tenant_id: tenant.id } } });
    await prisma.sign_requests.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_approvals.deleteMany({ where: { document_id: document.id } });
    await prisma.workflow_tasks.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_instance_participants.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_instance_steps.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_instances.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_steps.deleteMany({ where: { workflow_id: workflow.id } });
    await prisma.workflows.delete({ where: { id: workflow.id } });
    await prisma.documents.delete({ where: { id: document.id } });
    await prisma.users.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.tenants.delete({ where: { id: tenant.id } });
  }
});
