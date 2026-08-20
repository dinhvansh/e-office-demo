import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/config/prisma";
import { createBlockStep } from "../src/modules/workflows/workflowBlockPersistence";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";

async function createFixture() {
  const prefix = `workflow-v2-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const tenantA = await prisma.tenants.create({ data: { name: `${prefix}-a`, domain: `${prefix}-a.test` } });
  const tenantB = await prisma.tenants.create({ data: { name: `${prefix}-b`, domain: `${prefix}-b.test` } });
  const userA = await prisma.users.create({
    data: { tenant_id: tenantA.id, email: `${prefix}-a@example.test`, password_hash: "test-only" },
  });
  const userB = await prisma.users.create({
    data: { tenant_id: tenantB.id, email: `${prefix}-b@example.test`, password_hash: "test-only" },
  });
  const documentA = await prisma.documents.create({
    data: { tenant_id: tenantA.id, owner_id: userA.id, file_path: `${prefix}/a.pdf`, title: `${prefix}-a` },
  });
  const documentB = await prisma.documents.create({
    data: { tenant_id: tenantB.id, owner_id: userB.id, file_path: `${prefix}/b.pdf`, title: `${prefix}-b` },
  });
  const workflowA = await prisma.workflows.create({ data: { tenant_id: tenantA.id, name: `${prefix}-a` } });
  const workflowB = await prisma.workflows.create({ data: { tenant_id: tenantB.id, name: `${prefix}-b` } });
  const templateStepA = await createBlockStep(prisma, { tenantId: tenantA.id, workflowId: workflowA.id, blockOrder: 1, blockName: "Template A", stepOrder: 1, stepName: "Template A", stepType: "APPROVAL" });
  const templateStepB = await createBlockStep(prisma, { tenantId: tenantB.id, workflowId: workflowB.id, blockOrder: 1, blockName: "Template B", stepOrder: 1, stepName: "Template B", stepType: "APPROVAL" });
  const instanceA = await prisma.workflow_instances.create({
    data: {
      tenant_id: tenantA.id,
      document_id: documentA.id,
      workflow_id: workflowA.id,
      workflow_template_id: workflowA.id,
      created_by: userA.id,
      runtime_status: "ACTIVE",
    },
  });
  const instanceB = await prisma.workflow_instances.create({
    data: {
      tenant_id: tenantB.id,
      document_id: documentB.id,
      workflow_id: workflowB.id,
      workflow_template_id: workflowB.id,
      created_by: userB.id,
      runtime_status: "ACTIVE",
    },
  });
  const instanceBlockA = await prisma.workflow_instance_blocks.create({ data: {
    tenant_id: tenantA.id, workflow_instance_id: instanceA.id, source_workflow_block_id: templateStepA.workflow_block_id,
    block_order: 1, name: "Snapshot block A", completion_mode: "ALL", eligible_count: 1,
  } });
  const instanceBlockB = await prisma.workflow_instance_blocks.create({ data: {
    tenant_id: tenantB.id, workflow_instance_id: instanceB.id, source_workflow_block_id: templateStepB.workflow_block_id,
    block_order: 1, name: "Snapshot block B", completion_mode: "ALL", eligible_count: 1,
  } });
  const instanceStepA = await prisma.workflow_instance_steps.create({
    data: {
      tenant_id: tenantA.id,
      workflow_instance_id: instanceA.id,
      workflow_instance_block_id: instanceBlockA.id,
      source_workflow_step_id: templateStepA.id,
      step_type: "APPROVAL",
      step_order: 1,
      name: "Snapshot A",
      eligible_count: 1,
    },
  });
  const instanceStepB = await prisma.workflow_instance_steps.create({
    data: {
      tenant_id: tenantB.id,
      workflow_instance_id: instanceB.id,
      workflow_instance_block_id: instanceBlockB.id,
      source_workflow_step_id: templateStepB.id,
      step_type: "APPROVAL",
      step_order: 1,
      name: "Snapshot B",
      eligible_count: 1,
    },
  });
  const participantA = await prisma.workflow_instance_participants.create({
    data: {
      tenant_id: tenantA.id,
      workflow_instance_id: instanceA.id,
      workflow_instance_step_id: instanceStepA.id,
      participant_type: "INTERNAL_USER",
      user_id: userA.id,
    },
  });
  const participantB = await prisma.workflow_instance_participants.create({
    data: {
      tenant_id: tenantB.id,
      workflow_instance_id: instanceB.id,
      workflow_instance_step_id: instanceStepB.id,
      participant_type: "INTERNAL_USER",
      user_id: userB.id,
    },
  });

  return {
    tenantA,
    tenantB,
    userA,
    userB,
    workflowA,
    workflowB,
    templateStepA,
    instanceA,
    instanceB,
    instanceStepA,
    instanceStepB,
    instanceBlockA,
    instanceBlockB,
    participantA,
    participantB,
  };
}

async function cleanup(fixture: Awaited<ReturnType<typeof createFixture>>) {
  const tenantIds = [fixture.tenantA.id, fixture.tenantB.id];
  await prisma.workflow_tasks.deleteMany({ where: { tenant_id: { in: tenantIds } } });
  await prisma.workflow_instance_participants.deleteMany({ where: { tenant_id: { in: tenantIds } } });
  await prisma.workflow_instance_steps.deleteMany({ where: { tenant_id: { in: tenantIds } } });
  await prisma.workflow_instance_blocks.deleteMany({ where: { tenant_id: { in: tenantIds } } });
  await prisma.workflow_instances.deleteMany({ where: { tenant_id: { in: tenantIds } } });
  await prisma.workflow_steps.deleteMany({ where: { workflow_id: { in: [fixture.workflowA.id, fixture.workflowB.id] } } });
  await prisma.workflow_blocks.deleteMany({ where: { workflow_id: { in: [fixture.workflowA.id, fixture.workflowB.id] } } });
  await prisma.workflows.deleteMany({ where: { id: { in: [fixture.workflowA.id, fixture.workflowB.id] } } });
  await prisma.documents.deleteMany({ where: { tenant_id: { in: tenantIds } } });
  await prisma.users.deleteMany({ where: { tenant_id: { in: tenantIds } } });
  await prisma.tenants.deleteMany({ where: { id: { in: tenantIds } } });
}

test("Workflow Runtime V2 PostgreSQL schema invariants", { skip: !enabled }, async () => {
  await prisma.$queryRaw`SELECT 1`;
  const fixture = await createFixture();

  try {
    await assert.rejects(() =>
      prisma.workflow_instance_steps.create({
        data: {
          tenant_id: fixture.tenantB.id,
          workflow_instance_id: fixture.instanceA.id,
          workflow_instance_block_id: fixture.instanceBlockB.id,
          step_type: "APPROVAL",
          step_order: 2,
          name: "Cross tenant step",
          eligible_count: 1,
        },
      }),
    );

    await assert.rejects(() =>
      prisma.workflow_instance_participants.create({
        data: {
          tenant_id: fixture.tenantA.id,
          workflow_instance_id: fixture.instanceA.id,
          workflow_instance_step_id: fixture.instanceStepB.id,
          participant_type: "INTERNAL_USER",
          user_id: fixture.userA.id,
        },
      }),
    );

    await assert.rejects(() =>
      prisma.workflow_instance_participants.create({
        data: {
          tenant_id: fixture.tenantA.id,
          workflow_instance_id: fixture.instanceA.id,
          workflow_instance_step_id: fixture.instanceStepA.id,
          participant_type: "INTERNAL_USER",
          user_id: fixture.userB.id,
        },
      }),
    );

    await assert.rejects(() =>
      prisma.workflow_instance_steps.create({
        data: {
          tenant_id: fixture.tenantA.id,
          workflow_instance_id: fixture.instanceA.id,
          workflow_instance_block_id: fixture.instanceBlockA.id,
          step_type: "APPROVAL",
          step_order: 1,
          name: "Duplicate order",
          eligible_count: 1,
        },
      }),
    );

    await assert.rejects(() =>
      prisma.workflow_instance_participants.create({
        data: {
          tenant_id: fixture.tenantA.id,
          workflow_instance_id: fixture.instanceA.id,
          workflow_instance_step_id: fixture.instanceStepA.id,
          participant_type: "EXTERNAL_SIGNER",
          user_id: fixture.userA.id,
          external_name: "Mixed identity",
          external_email: "mixed@example.test",
        },
      }),
    );

    await prisma.workflow_tasks.create({
      data: {
        tenant_id: fixture.tenantA.id,
        workflow_instance_id: fixture.instanceA.id,
        workflow_instance_step_id: fixture.instanceStepA.id,
        workflow_instance_participant_id: fixture.participantA.id,
      },
    });
    await assert.rejects(() =>
      prisma.workflow_tasks.create({
        data: {
          tenant_id: fixture.tenantA.id,
          workflow_instance_id: fixture.instanceA.id,
          workflow_instance_step_id: fixture.instanceStepA.id,
          workflow_instance_participant_id: fixture.participantA.id,
        },
      }),
    );
    await assert.rejects(() =>
      prisma.workflow_tasks.create({
        data: {
          tenant_id: fixture.tenantA.id,
          workflow_instance_id: fixture.instanceA.id,
          workflow_instance_step_id: fixture.instanceStepA.id,
          workflow_instance_participant_id: fixture.participantB.id,
        },
      }),
    );

    await prisma.workflow_steps.update({ where: { id: fixture.templateStepA.id }, data: { step_name: "Template changed" } });
    const unchangedSnapshot = await prisma.workflow_instance_steps.findUniqueOrThrow({
      where: { id: fixture.instanceStepA.id },
    });
    assert.equal(unchangedSnapshot.name, "Snapshot A");

    await assert.rejects(() => prisma.workflows.delete({ where: { id: fixture.workflowA.id } }));
    assert.equal(
      await prisma.workflow_instance_steps.count({ where: { id: fixture.instanceStepA.id } }),
      1,
    );
  } finally {
    await cleanup(fixture);
  }
});
