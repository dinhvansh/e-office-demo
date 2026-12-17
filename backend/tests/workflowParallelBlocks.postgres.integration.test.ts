import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma, WorkflowCompletionMode, WorkflowStepType } from '@prisma/client';
import { prisma } from '../src/config/prisma';
import { workflowRuntimeService } from '../src/modules/workflows/workflowRuntime.service';
import { workflowsService } from '../src/modules/workflows/workflows.service';

const enabled = process.env.RUN_POSTGRES_INTEGRATION === '1';

async function assertStillWaiting<T>(operation: Promise<T>) {
  const state = await Promise.race([
    operation.then(() => 'settled', () => 'settled'),
    new Promise<'waiting'>((resolve) => setTimeout(() => resolve('waiting'), 100)),
  ]);
  assert.equal(state, 'waiting', 'runtime mutation must wait while the instance row is locked');
}

async function holdInstanceLock(instanceId: number, tenantId: number) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => { release = resolve; });
  const safetyTimer = setTimeout(() => release(), 10_000);
  let reportLocked!: () => void;
  const locked = new Promise<void>((resolve) => { reportLocked = resolve; });
  const transaction = prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`
      SELECT id
      FROM workflow_instances
      WHERE id = ${instanceId} AND tenant_id = ${tenantId}
      FOR UPDATE
    `);
    reportLocked();
    await released;
  }, { timeout: 15_000 }).finally(() => clearTimeout(safetyTimer));
  await locked;
  return { release, transaction };
}

async function createFixture(firstBlockMode: WorkflowCompletionMode = WorkflowCompletionMode.ANY) {
  const prefix = `parallel-block-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const tenant = await prisma.tenants.create({ data: { name: prefix, domain: `${prefix}.test`, status: 'active' } });
  const users = await Promise.all(['owner', 'one', 'two', 'three'].map((name) => prisma.users.create({
    data: { tenant_id: tenant.id, email: `${prefix}-${name}@test.local`, password_hash: 'test-only', status: 'active' },
  })));
  const [owner, one, two, three] = users;
  const document = await prisma.documents.create({
    data: { tenant_id: tenant.id, owner_id: owner.id, file_path: `${prefix}.pdf`, original_file_name: `${prefix}.pdf`, title: prefix, status: 'draft' },
  });
  const signRequest = await prisma.sign_requests.create({ data: { tenant_id: tenant.id, document_id: document.id, status: 'draft' } });
  await prisma.documents.update({ where: { id: document.id }, data: { sign_request_id: signRequest.id } });
  const workflow = await prisma.workflows.create({
    data: { tenant_id: tenant.id, name: prefix, is_active: true, is_template: true, created_by: owner.id },
  });
  const parallelBlock = await prisma.workflow_blocks.create({
    data: { tenant_id: tenant.id, workflow_id: workflow.id, block_order: 1, name: 'Parallel review', completion_mode: firstBlockMode },
  });
  const quorumBlock = await prisma.workflow_blocks.create({
    data: { tenant_id: tenant.id, workflow_id: workflow.id, block_order: 2, name: 'Quorum review', completion_mode: WorkflowCompletionMode.ALL },
  });
  const firstSteps = await Promise.all([one, two].map((user, index) => prisma.workflow_steps.create({
    data: {
      tenant_id: tenant.id,
      workflow_id: workflow.id,
      workflow_block_id: parallelBlock.id,
      step_order: index + 1,
      order_in_block: index + 1,
      step_name: `Parallel ${index + 1}`,
      step_type: WorkflowStepType.APPROVAL,
      completion_mode: WorkflowCompletionMode.ALL,
    },
  }).then(async (step) => {
    await prisma.workflow_step_assignments.create({
      data: { tenant_id: tenant.id, workflow_step_id: step.id, assignment_type: 'USER', user_id: user.id },
    });
    return step;
  })));
  const quorumStep = await prisma.workflow_steps.create({
    data: {
      tenant_id: tenant.id,
      workflow_id: workflow.id,
      workflow_block_id: quorumBlock.id,
      step_order: 3,
      order_in_block: 1,
      step_name: 'Two of three',
      step_type: WorkflowStepType.APPROVAL,
      completion_mode: WorkflowCompletionMode.MINIMUM_N,
      minimum_required: 2,
    },
  });
  await prisma.workflow_step_assignments.createMany({
    data: [one, two, three].map((user) => ({ tenant_id: tenant.id, workflow_step_id: quorumStep.id, assignment_type: 'USER' as const, user_id: user.id })),
  });
  return { tenant, users, owner, one, two, three, document, signRequest, workflow, firstSteps, quorumStep };
}

async function cleanup(fixture: Awaited<ReturnType<typeof createFixture>>) {
  await prisma.outbox_events.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.document_approvals.deleteMany({ where: { document_id: fixture.document.id } });
  await prisma.workflow_tasks.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.workflow_instance_participants.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.workflow_instance_steps.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.workflow_instance_blocks.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.workflow_instances.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.workflow_step_assignments.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.workflow_steps.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.workflow_blocks.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.workflows.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.documents.updateMany({
    where: { tenant_id: fixture.tenant.id, sign_request_id: { not: null } },
    data: { sign_request_id: null },
  });
  await prisma.sign_requests.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.audit_logs.deleteMany({ where: { document_id: fixture.document.id } });
  await prisma.documents.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.users.deleteMany({ where: { tenant_id: fixture.tenant.id } });
  await prisma.tenants.delete({ where: { id: fixture.tenant.id } });
}

test('parallel block ANY skips its loser and participant MINIMUM_N advances exactly once', { skip: !enabled }, async () => {
  const fixture = await createFixture();
  try {
    const instance = await workflowRuntimeService.submit({
      tenantId: fixture.tenant.id,
      documentId: fixture.document.id,
      workflowId: fixture.workflow.id,
      userId: fixture.owner.id,
    });
    const firstApprovals = await prisma.document_approvals.findMany({
      where: { workflow_instance_id: instance.id, workflow_step_id: { in: fixture.firstSteps.map((step) => step.id) } },
      orderBy: { id: 'asc' },
    });
    assert.equal(firstApprovals.length, 2);
    assert.equal(firstApprovals.filter((approval) => approval.action === 'pending').length, 2);

    await workflowRuntimeService.completeApproval({
      approvalId: firstApprovals[0].id,
      tenantId: fixture.tenant.id,
      userId: firstApprovals[0].approver_user_id!,
    });
    const firstTasks = await prisma.workflow_tasks.findMany({
      where: { workflow_instance_id: instance.id, workflow_instance_step: { source_workflow_step_id: { in: fixture.firstSteps.map((step) => step.id) } } },
      orderBy: { id: 'asc' },
    });
    assert.deepEqual(firstTasks.map((task) => task.status).sort(), ['COMPLETED', 'SKIPPED']);

    const quorumApprovals = await prisma.document_approvals.findMany({
      where: { workflow_instance_id: instance.id, workflow_step_id: fixture.quorumStep.id },
      orderBy: { id: 'asc' },
    });
    assert.equal(quorumApprovals.length, 3);
    assert.equal(quorumApprovals.filter((approval) => approval.action === 'pending').length, 3);
    for (const approval of quorumApprovals.slice(0, 2)) {
      await workflowRuntimeService.completeApproval({
        approvalId: approval.id,
        tenantId: fixture.tenant.id,
        userId: approval.approver_user_id!,
      });
    }

    const completed = await prisma.workflow_instances.findUniqueOrThrow({ where: { id: instance.id } });
    assert.equal(completed.runtime_status, 'COMPLETED');
    const quorumTasks = await prisma.workflow_tasks.findMany({
      where: { workflow_instance_id: instance.id, workflow_instance_step: { source_workflow_step_id: fixture.quorumStep.id } },
      orderBy: { id: 'asc' },
    });
    assert.deepEqual(quorumTasks.map((task) => task.status).sort(), ['COMPLETED', 'COMPLETED', 'SKIPPED']);
    const cleanupEvents = await prisma.outbox_events.findMany({
      where: { tenant_id: fixture.tenant.id, aggregate_id: String(instance.id), event_type: 'WORKFLOW_POLICY_CLEANUP_REQUESTED' },
    });
    assert.equal(cleanupEvents.length, 4);
    assert.equal(new Set(cleanupEvents.map((event) => event.deduplication_key)).size, 4);
  } finally {
    await cleanup(fixture);
  }
});

test('approve-first deterministically skips a queued reject behind the instance lock', { skip: !enabled }, async () => {
  const fixture = await createFixture();
  try {
    const instance = await workflowRuntimeService.submit({
      tenantId: fixture.tenant.id,
      documentId: fixture.document.id,
      workflowId: fixture.workflow.id,
      userId: fixture.owner.id,
    });
    const approvals = await prisma.document_approvals.findMany({
      where: { workflow_instance_id: instance.id, workflow_step_id: { in: fixture.firstSteps.map((step) => step.id) } },
      orderBy: { id: 'asc' },
    });
    const lock = await holdInstanceLock(instance.id, fixture.tenant.id);
    const approve = workflowRuntimeService.completeApproval({
      approvalId: approvals[0].id,
      tenantId: fixture.tenant.id,
      userId: approvals[0].approver_user_id!,
    });
    await assertStillWaiting(approve);
    const reject = workflowRuntimeService.rejectApproval({
      approvalId: approvals[1].id,
      tenantId: fixture.tenant.id,
      userId: approvals[1].approver_user_id!,
      comment: 'queued-reject',
    });
    lock.release();
    const [approveResult, rejectResult] = await Promise.allSettled([approve, reject]);
    await lock.transaction;

    assert.equal(approveResult.status, 'fulfilled');
    assert.equal(rejectResult.status, 'rejected');
    assert.equal((rejectResult as PromiseRejectedResult).reason.code, 'WORKFLOW_TASK_SKIPPED');
    const current = await prisma.workflow_instances.findUniqueOrThrow({ where: { id: instance.id } });
    assert.equal(current.runtime_status, 'ACTIVE');
    const firstTasks = await prisma.workflow_tasks.findMany({
      where: { workflow_instance_id: instance.id, workflow_instance_step: { source_workflow_step_id: { in: fixture.firstSteps.map((step) => step.id) } } },
      orderBy: { id: 'asc' },
    });
    assert.deepEqual(firstTasks.map((task) => task.status).sort(), ['COMPLETED', 'SKIPPED']);
    const businessEvents = await prisma.outbox_events.findMany({
      where: { tenant_id: fixture.tenant.id, event_type: { in: ['workflow.task.completed', 'workflow.task.rejected'] } },
    });
    assert.equal(businessEvents.length, 1);
    assert.equal(businessEvents[0].event_type, 'workflow.task.completed');
  } finally {
    await cleanup(fixture);
  }
});

test('reject-first deterministically makes a queued approve observe the terminal instance', { skip: !enabled }, async () => {
  const fixture = await createFixture();
  try {
    const instance = await workflowRuntimeService.submit({
      tenantId: fixture.tenant.id,
      documentId: fixture.document.id,
      workflowId: fixture.workflow.id,
      userId: fixture.owner.id,
    });
    const approvals = await prisma.document_approvals.findMany({
      where: { workflow_instance_id: instance.id, workflow_step_id: { in: fixture.firstSteps.map((step) => step.id) } },
      orderBy: { id: 'asc' },
    });
    const lock = await holdInstanceLock(instance.id, fixture.tenant.id);
    const reject = workflowRuntimeService.rejectApproval({
      approvalId: approvals[1].id,
      tenantId: fixture.tenant.id,
      userId: approvals[1].approver_user_id!,
      comment: 'queued-reject-winner',
    });
    await assertStillWaiting(reject);
    const approve = workflowRuntimeService.completeApproval({
      approvalId: approvals[0].id,
      tenantId: fixture.tenant.id,
      userId: approvals[0].approver_user_id!,
    });
    lock.release();
    const [rejectResult, approveResult] = await Promise.allSettled([reject, approve]);
    await lock.transaction;

    assert.equal(rejectResult.status, 'fulfilled');
    assert.equal(approveResult.status, 'rejected');
    assert.equal((approveResult as PromiseRejectedResult).reason.code, 'WORKFLOW_INSTANCE_NOT_ACTIVE');
    const current = await prisma.workflow_instances.findUniqueOrThrow({ where: { id: instance.id } });
    assert.equal(current.runtime_status, 'REJECTED');
    const businessEvents = await prisma.outbox_events.findMany({
      where: { tenant_id: fixture.tenant.id, event_type: { in: ['workflow.task.completed', 'workflow.task.rejected'] } },
    });
    assert.equal(businessEvents.length, 1);
    assert.equal(businessEvents[0].event_type, 'workflow.task.rejected');
  } finally {
    await cleanup(fixture);
  }
});

test('concurrent ALL completions activate the next block exactly once', { skip: !enabled }, async () => {
  const fixture = await createFixture(WorkflowCompletionMode.ALL);
  try {
    const instance = await workflowRuntimeService.submit({
      tenantId: fixture.tenant.id,
      documentId: fixture.document.id,
      workflowId: fixture.workflow.id,
      userId: fixture.owner.id,
    });
    const approvals = await prisma.document_approvals.findMany({
      where: { workflow_instance_id: instance.id, workflow_step_id: { in: fixture.firstSteps.map((step) => step.id) } },
      orderBy: { id: 'asc' },
    });
    const lock = await holdInstanceLock(instance.id, fixture.tenant.id);
    const firstCompletion = workflowRuntimeService.completeApproval({
      approvalId: approvals[0].id,
      tenantId: fixture.tenant.id,
      userId: approvals[0].approver_user_id!,
    });
    await assertStillWaiting(firstCompletion);
    const secondCompletion = workflowRuntimeService.completeApproval({
      approvalId: approvals[1].id,
      tenantId: fixture.tenant.id,
      userId: approvals[1].approver_user_id!,
    });
    const completions = [firstCompletion, secondCompletion];
    lock.release();
    const results = await Promise.allSettled(completions);
    await lock.transaction;

    assert.ok(results.every((result) => result.status === 'fulfilled'));
    const blocks = await prisma.workflow_instance_blocks.findMany({
      where: { workflow_instance_id: instance.id, tenant_id: fixture.tenant.id },
      orderBy: { block_order: 'asc' },
    });
    assert.deepEqual(blocks.map((block) => block.status), ['COMPLETED', 'ACTIVE']);
    assert.ok(blocks[1].activated_at);
    const nextTasks = await prisma.workflow_tasks.findMany({
      where: { workflow_instance_id: instance.id, workflow_instance_step: { source_workflow_step_id: fixture.quorumStep.id } },
      orderBy: { id: 'asc' },
    });
    assert.equal(nextTasks.length, 3);
    assert.ok(nextTasks.every((task) => task.status === 'ACTIVE'));
    assert.equal(await prisma.audit_logs.count({
      where: { document_id: fixture.document.id, event: 'workflow.block.activated' },
    }), 2);
    assert.equal(await prisma.outbox_events.count({
      where: { tenant_id: fixture.tenant.id, event_type: 'workflow.task.completed' },
    }), 2);
    assert.equal(await prisma.outbox_events.count({
      where: { tenant_id: fixture.tenant.id, event_type: 'SIGNED_ARTIFACT_REQUESTED' },
    }), 0);
  } finally {
    await cleanup(fixture);
  }
});

test('an unreachable ALL block fails the runtime once and never requests an artifact', { skip: !enabled }, async () => {
  const fixture = await createFixture(WorkflowCompletionMode.ALL);
  try {
    const instance = await workflowRuntimeService.submit({
      tenantId: fixture.tenant.id,
      documentId: fixture.document.id,
      workflowId: fixture.workflow.id,
      userId: fixture.owner.id,
    });
    const task = await prisma.workflow_tasks.findFirstOrThrow({
      where: { workflow_instance_id: instance.id, status: 'ACTIVE' },
      orderBy: { id: 'asc' },
    });
    await workflowRuntimeService.failTask(task.id, fixture.tenant.id, 'terminal test failure');
    const failed = await prisma.workflow_instances.findUniqueOrThrow({ where: { id: instance.id } });
    assert.equal(failed.runtime_status, 'FAILED');
    const tasks = await prisma.workflow_tasks.findMany({ where: { workflow_instance_id: instance.id }, orderBy: { id: 'asc' } });
    assert.equal(tasks.filter((candidate) => candidate.status === 'FAILED').length, 1);
    assert.ok(tasks.every((candidate) => ['FAILED', 'CANCELLED'].includes(candidate.status)));
    assert.equal(await prisma.outbox_events.count({
      where: { tenant_id: fixture.tenant.id, event_type: 'SIGNED_ARTIFACT_REQUESTED' },
    }), 0);
    assert.equal(await prisma.outbox_events.count({
      where: { tenant_id: fixture.tenant.id, event_type: 'WORKFLOW_RUNTIME_CLEANUP_REQUESTED' },
    }), 2);
  } finally {
    await cleanup(fixture);
  }
});

test('workflow layout preset atomically round-trips sequential and parallel blocks', { skip: !enabled }, async () => {
  const fixture = await createFixture();
  try {
    await workflowsService.applyWorkflowLayoutMode(fixture.workflow.id, 'PARALLEL', fixture.tenant.id);

    const parallelBlocks = await prisma.workflow_blocks.findMany({
      where: { workflow_id: fixture.workflow.id, tenant_id: fixture.tenant.id },
      orderBy: { block_order: 'asc' },
      include: {
        steps: {
          orderBy: { order_in_block: 'asc' },
          include: { assignments: true },
        },
      },
    });
    assert.equal(parallelBlocks.length, 1);
    assert.equal(parallelBlocks[0].completion_mode, WorkflowCompletionMode.ALL);
    assert.deepEqual(parallelBlocks[0].steps.map((step) => step.id), [
      ...fixture.firstSteps.map((step) => step.id),
      fixture.quorumStep.id,
    ]);
    assert.deepEqual(parallelBlocks[0].steps.map((step) => step.order_in_block), [1, 2, 3]);
    assert.equal(parallelBlocks[0].steps[2].completion_mode, WorkflowCompletionMode.MINIMUM_N);
    assert.equal(parallelBlocks[0].steps[2].assignments.length, 3);

    await workflowsService.applyWorkflowLayoutMode(fixture.workflow.id, 'SEQUENTIAL', fixture.tenant.id);

    const sequentialBlocks = await prisma.workflow_blocks.findMany({
      where: { workflow_id: fixture.workflow.id, tenant_id: fixture.tenant.id },
      orderBy: { block_order: 'asc' },
      include: { steps: { include: { assignments: true } } },
    });
    assert.equal(sequentialBlocks.length, 3);
    assert.deepEqual(sequentialBlocks.map((block) => block.block_order), [1, 2, 3]);
    assert.ok(sequentialBlocks.every((block) => block.completion_mode === WorkflowCompletionMode.ALL));
    assert.ok(sequentialBlocks.every((block) => block.steps.length === 1));
    assert.equal(sequentialBlocks[2].steps[0].completion_mode, WorkflowCompletionMode.MINIMUM_N);
    assert.equal(sequentialBlocks[2].steps[0].assignments.length, 3);
  } finally {
    await cleanup(fixture);
  }
});

test('Studio preserves first-step policy, reviews distinct active assignees and runs the saved template', { skip: !enabled }, async () => {
  const fixture = await createFixture();
  const { tenant, owner, one, two, three, document } = fixture;
  const id = tenant.id;
  const template = await workflowsService.createWorkflow({ name: 'Studio' }, id, owner.id);
  try {
    const input = {
      step_type: WorkflowStepType.APPROVAL, step_name: 'Review', description: 'Compare amounts',
      completion_mode: WorkflowCompletionMode.MINIMUM_N, minimum_required: 2,
      assignments: [one, two, three].map(user => ({ assignment_type: 'USER' as const, user_id: user.id })),
    };
    const created = await workflowsService.createWorkflowStep(template.id, input, id);
    assert.ok(created);
    assert.equal(created.description, input.description);
    assert.equal(created.completion_mode, 'MINIMUM_N');
    assert.equal(created.minimum_required, 2);
    await assert.rejects(workflowsService.getWorkflow(template.id, id + 1000000, owner.id, true), /not found/);
    const details = await workflowsService.getWorkflow(template.id, id, owner.id, true);
    assert.deepEqual(details.review?.steps, [
      { id: created.id, eligible: 3, required: 2, manager: false, external: false, error: null },
    ]);
    assert.equal(await prisma.workflow_tasks.count({ where: { tenant_id: id } }), 0);
    await prisma.users.update({ where: { id: three.id }, data: { status: 'inactive' } });
    await assert.rejects(workflowsService.updateWorkflow(template.id, { is_active: true }, id), /ngừng hoạt động/);
    await prisma.users.update({ where: { id: three.id }, data: { status: 'active' } });
    await workflowsService.updateWorkflowStep(created.id, { assignments: [input.assignments[0], input.assignments[0]] }, id);
    await assert.rejects(workflowsService.updateWorkflow(template.id, { is_active: true }, id), /tối thiểu/);
    await workflowsService.updateWorkflowStep(created.id, { assignments: input.assignments }, id);
    await workflowsService.updateWorkflow(template.id, { is_active: true }, id);
    const instance = await workflowRuntimeService.submit({
      tenantId: id, documentId: document.id, workflowId: template.id, userId: owner.id,
    });
    const approvals = await prisma.document_approvals.findMany({ where: { workflow_instance_id: instance.id } });
    assert.equal(approvals.length, 3);
    for (const approval of approvals.slice(0, 2)) {
      await workflowRuntimeService.completeApproval({ approvalId: approval.id, tenantId: id, userId: approval.approver_user_id! });
    }
    const tasks = await prisma.workflow_tasks.findMany({ where: { workflow_instance_id: instance.id } });
    assert.deepEqual(tasks.map(task => task.status).sort(), ['COMPLETED', 'COMPLETED', 'SKIPPED']);
  } finally {
    // Cleanup handles runtime references before the tenant's templates.
    await cleanup(fixture);
  }
});
