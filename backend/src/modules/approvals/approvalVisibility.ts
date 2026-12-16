import type { Prisma } from '@prisma/client';

const historicalApprovalActions = ['approved', 'rejected', 'request_info', 'info_requested', 'skipped'] as const;

export function buildVisibleApprovalTaskWhere(userId: number, tenantId: number): Prisma.document_approvalsWhereInput {
  return {
    approver_user_id: userId,
    document: { tenant_id: tenantId, status: { not: 'archived' } },
    OR: [
      {
        action: 'pending',
        workflow_instance: { status: 'in_progress' },
        document: { status: 'pending_approval' },
      },
      { action: { in: [...historicalApprovalActions] } },
    ],
  };
}
