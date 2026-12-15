const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function seedWorkflows() {
  try {
    console.log('🔄 Seeding workflows...\n');

    // Demo workflows must never attach to an arbitrary SaaS tenant.
    const tenant = await prisma.tenants.findFirst({ where: { domain: 'acme.local' } });
    if (!tenant) {
      throw new Error('No demo tenant found. Run main seed first.');
    }
    console.log('✅ Using tenant:', tenant.name);

    // Runtime V2 templates persist actor selection in workflow_step_assignments.
    const [manager, legal, admin] = await Promise.all([
      prisma.users.findFirst({ where: { tenant_id: tenant.id, email: 'manager@acme.local' } }),
      prisma.users.findFirst({ where: { tenant_id: tenant.id, email: 'legal@acme.local' } }),
      prisma.users.findFirst({ where: { tenant_id: tenant.id, email: 'admin@acme.local' } }),
    ]);

    if (!manager || !legal || !admin) {
      throw new Error('Demo approvers are missing. Run seed-demo-internal-users.js before seeding workflows.');
    }

    const sequentialBlockIds = new Map();
    const rebuildSequentialBlocks = async (workflowId, count) => {
      await prisma.workflow_blocks.deleteMany({
        where: { workflow_id: workflowId, tenant_id: tenant.id },
      });
      for (let stepOrder = 1; stepOrder <= count; stepOrder += 1) {
        const block = await prisma.workflow_blocks.create({
          data: {
            tenant_id: tenant.id,
            workflow_id: workflowId,
            block_order: stepOrder,
            name: `Step ${stepOrder}`,
            completion_mode: 'ALL',
          },
        });
        sequentialBlockIds.set(`${workflowId}:${stepOrder}`, block.id);
      }
    };
    const approverStep = (workflowId, stepOrder, stepName) => ({
      tenant_id: tenant.id,
      workflow_id: workflowId,
      workflow_block_id: sequentialBlockIds.get(`${workflowId}:${stepOrder}`),
      step_order: stepOrder,
      order_in_block: 1,
      step_name: stepName,
      step_type: 'APPROVAL',
      completion_mode: 'ALL',
    });

    console.log('\n📋 Creating workflows...');

    // Workflow 1: Simple Approval (1 step)
    const workflow1 = await prisma.workflows.upsert({
      where: { 
        tenant_id_name: { 
          tenant_id: tenant.id, 
          name: 'Phê duyệt đơn giản' 
        } 
      },
      update: {},
      create: {
        tenant_id: tenant.id,
        name: 'Phê duyệt đơn giản',
        description: 'Quy trình 1 bước - Quản lý trực tiếp phê duyệt',
        is_active: true,
      },
    });
    console.log('✅ Created:', workflow1.name);

    // Add step for workflow 1
    await rebuildSequentialBlocks(workflow1.id, 1);
    await prisma.workflow_steps.deleteMany({
      where: { workflow_id: workflow1.id }
    });
    await prisma.workflow_steps.create({
      data: approverStep(workflow1.id, 1, 'Phê duyệt quản lý', manager.id),
    });
    console.log('  → Added 1 step');

    // Workflow 2: Two-Level Approval
    const workflow2 = await prisma.workflows.upsert({
      where: { 
        tenant_id_name: { 
          tenant_id: tenant.id, 
          name: 'Phê duyệt 2 cấp' 
        } 
      },
      update: {},
      create: {
        tenant_id: tenant.id,
        name: 'Phê duyệt 2 cấp',
        description: 'Quy trình 2 bước - Quản lý phòng ban → Giám đốc',
        is_active: true,
      },
    });
    console.log('✅ Created:', workflow2.name);

    // Add steps for workflow 2
    await rebuildSequentialBlocks(workflow2.id, 2);
    await prisma.workflow_steps.deleteMany({
      where: { workflow_id: workflow2.id }
    });
    await prisma.workflow_steps.createMany({
      data: [
        approverStep(workflow2.id, 1, 'Phê duyệt trưởng phòng', manager.id),
        approverStep(workflow2.id, 2, 'Phê duyệt giám đốc', admin.id),
      ],
    });
    console.log('  → Added 2 steps');

    // Workflow 3: Contract Approval (3 steps)
    const workflow3 = await prisma.workflows.upsert({
      where: { 
        tenant_id_name: { 
          tenant_id: tenant.id, 
          name: 'Phê duyệt hợp đồng' 
        } 
      },
      update: {},
      create: {
        tenant_id: tenant.id,
        name: 'Phê duyệt hợp đồng',
        description: 'Quy trình 3 bước - Phòng ban → Quản lý → Giám đốc',
        is_active: true,
      },
    });
    console.log('✅ Created:', workflow3.name);

    // Add steps for workflow 3
    await rebuildSequentialBlocks(workflow3.id, 3);
    await prisma.workflow_steps.deleteMany({
      where: { workflow_id: workflow3.id }
    });
    await prisma.workflow_steps.createMany({
      data: [
        approverStep(workflow3.id, 1, 'Phê duyệt phòng ban', manager.id),
        approverStep(workflow3.id, 2, 'Phê duyệt pháp chế', legal.id),
        approverStep(workflow3.id, 3, 'Phê duyệt giám đốc', admin.id),
      ],
    });
    console.log('  → Added 3 steps');

    // Keep the documented Hợp đồng type aligned with the verified three-step
    // contract approval workflow, rather than a stale workflow id from a
    // previous demo run.
    const seededSteps = await prisma.workflow_steps.findMany({
      where: { workflow_id: { in: [workflow1.id, workflow2.id, workflow3.id] } },
      select: { id: true, workflow_id: true, step_order: true, step_name: true },
      orderBy: [{ workflow_id: 'asc' }, { step_order: 'asc' }],
    });
    if (seededSteps.length !== 6) {
      throw new Error('Demo workflow steps are missing deterministic user assignments.');
    }
    const assigneeByWorkflowOrder = new Map([
      [`${workflow1.id}:1`, manager.id],
      [`${workflow2.id}:1`, manager.id], [`${workflow2.id}:2`, admin.id],
      [`${workflow3.id}:1`, manager.id], [`${workflow3.id}:2`, legal.id], [`${workflow3.id}:3`, admin.id],
    ]);
    await prisma.workflow_step_assignments.createMany({
      data: seededSteps.map((step) => ({ tenant_id: tenant.id, workflow_step_id: step.id, assignment_type: 'USER', user_id: assigneeByWorkflowOrder.get(`${step.workflow_id}:${step.step_order}`), role_label: step.step_name })),
    });

    const contractDocumentType = await prisma.document_types.findUnique({
      where: { tenant_id_code: { tenant_id: tenant.id, code: 'HOP_DONG' } },
      select: { id: true },
    });
    if (contractDocumentType) {
      await prisma.$transaction([
        prisma.workflows.update({
          where: { id: workflow3.id },
          data: { document_type_id: contractDocumentType.id },
        }),
        prisma.document_types.update({
          where: { id: contractDocumentType.id },
          data: { default_workflow_id: workflow3.id },
        }),
      ]);
    }
    console.log('  → Mapped Hợp đồng to the 3-step contract workflow');

    console.log('\n✅ Workflows seeded successfully!');
    console.log('\n📊 Summary:');
    console.log('  - 3 workflows created');
    console.log('  - 6 workflow steps created');
    console.log('  - Ready to test at /workflows page');

  } catch (error) {
    process.exitCode = 1;
    console.error('❌ Error:', error.message);
    console.error(error);
  } finally {
    await prisma.$disconnect();
  }
}

seedWorkflows();
