import { prisma } from '../../config/prisma';
import type { DbClient } from '../../config/prisma';

export class ApprovalsRepository {
  // Workflow Instances
  async createWorkflowInstance(data: {
    document_id: number;
    workflow_id: number;
    current_step_id?: number | null;
    status?: string;
  }, db: DbClient = prisma) {
    const latest = await db.workflow_instances.findFirst({
      where: { document_id: data.document_id },
      orderBy: { run_number: 'desc' },
      select: { run_number: true },
    });
    return db.workflow_instances.create({
      data: {
        ...data,
        run_number: (latest?.run_number || 0) + 1,
        status: data.status || 'in_progress',
      },
    });
  }

  async findWorkflowInstance(documentId: number) {
    return prisma.workflow_instances.findFirst({
      where: { document_id: documentId, status: 'in_progress' },
      orderBy: { run_number: 'desc' },
      include: {
        workflow: {
          include: {
            steps: {
              orderBy: { step_order: 'asc' },
            },
          },
        },
        current_step: true,
      },
    });
  }

  async updateWorkflowInstance(documentId: number, data: {
    current_step_id?: number;
    status?: string;
    completed_at?: Date;
  }) {
    const instance = await this.findWorkflowInstance(documentId);
    if (!instance) throw new Error('Active workflow instance not found');
    return prisma.workflow_instances.update({
      where: { id: instance.id },
      data,
    });
  }

  // Document Approvals
  async createApproval(data: {
    document_id: number;
    workflow_id: number;
    workflow_step_id: number;
    workflow_instance_id: number;
    approver_user_id: number;
    due_date?: Date;
  }) {
    return prisma.document_approvals.create({
      data: {
        ...data,
        action: 'pending',
      },
    });
  }

  async createApprovals(approvals: Array<{
    document_id: number;
    workflow_id: number;
    workflow_step_id: number;
    workflow_instance_id: number;
    approver_user_id: number;
    due_date?: Date;
    action?: string;
  }>, db: DbClient = prisma) {
    return db.document_approvals.createMany({
      data: approvals.map(a => ({
        ...a,
        action: a.action || 'pending',
      })),
    });
  }

  async findApprovalById(id: number) {
    return prisma.document_approvals.findUnique({
      where: { id },
      include: {
        document: true,
        workflow: true,
        workflow_step: true,
        approver: true,
      },
    });
  }

  async findPendingApprovals(userId: number, tenantId: number) {
    // ⭐ SEQUENTIAL APPROVAL: Only return 'pending', not 'waiting'
    // 'waiting' approvals are not visible until previous step completes
    return prisma.document_approvals.findMany({
      where: {
        approver_user_id: userId,
        action: 'pending', // Only pending, not waiting
        workflow_instance: { status: 'in_progress' },
        document: {
          tenant_id: tenantId,
          status: 'pending_approval',
        },
      },
      include: {
        document: {
          select: {
            id: true,
            title: true,
            original_file_name: true,
            document_number: true,
            document_type: {
              select: {
                name: true,
                code: true,
              }
            },
            owner: {
              select: {
                full_name: true,
                email: true,
              }
            }
          }
        },
        workflow: {
          select: {
            name: true,
          }
        },
        workflow_step: {
          select: {
            step_name: true,
          }
        },
      },
      orderBy: {
        due_date: 'asc',
      },
    });
  }

  async findDocumentApprovals(documentId: number) {
    return prisma.document_approvals.findMany({
      where: { document_id: documentId },
      include: {
        workflow_step: true,
        approver: {
          select: {
            id: true,
            full_name: true,
            email: true,
          },
        },
      },
      orderBy: {
        created_at: 'asc',
      },
    });
  }

  async findStepApprovals(documentId: number, stepId: number) {
    return prisma.document_approvals.findMany({
      where: {
        document_id: documentId,
        workflow_step_id: stepId,
      },
    });
  }

  async updateApproval(id: number, data: {
    action?: string;
    comment?: string;
    acted_at?: Date;
  }) {
    return prisma.document_approvals.update({
      where: { id },
      data,
    });
  }

  // Helper: Get approvers for a step
  async getApproversForStep(
    stepId: number, 
    tenantId: number, 
    documentId?: number
  ): Promise<number[]> {
    const step = await prisma.workflow_steps.findUnique({ where: { id: stepId }, include: { assignments: { where: { tenant_id: tenantId } } } });

    if (!step) {
      return [];
    }

    const approverIds = new Set<number>();
    for (const assignment of step.assignments) {
      if (assignment.assignment_type === 'USER' && assignment.user_id) approverIds.add(assignment.user_id);
      if (assignment.assignment_type === 'DEPARTMENT' && assignment.department_id) {
        const department = await prisma.departments.findFirst({ where: { id: assignment.department_id, tenant_id: tenantId }, select: { manager_id: true } });
        if (department?.manager_id) approverIds.add(department.manager_id);
      }
      if (assignment.assignment_type === 'POSITION' && assignment.position_id) {
        const users = await prisma.users.findMany({ where: { tenant_id: tenantId, position_id: assignment.position_id, status: 'active' }, select: { id: true } });
        users.forEach((user) => approverIds.add(user.id));
      }
      if (assignment.assignment_type === 'MANAGER' && documentId) {
        const document = await prisma.documents.findFirst({ where: { id: documentId, tenant_id: tenantId }, select: { owner: { select: { manager_id: true, manager: { select: { id: true, status: true } } } } } });
        if (document?.owner?.manager_id && document.owner.manager?.status === 'active') approverIds.add(document.owner.manager_id);
      }
    }
    return [...approverIds];
  }
}

export const approvalsRepository = new ApprovalsRepository();
