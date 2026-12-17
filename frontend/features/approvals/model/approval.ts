import type { WorkflowStatusSummary } from '@/components/workflow/WorkflowStatusPanel';

export interface ApprovalDetail {
  due_date?: string | null;
  id: number;
  action: string;
  comment: string | null;
  created_at: string;
  acted_at: string | null;
  workflow: {
    id: number;
    name: string;
    description: string | null;
  };
  document: {
    id: number;
    title: string | null;
    original_file_name: string | null;
    tenant_id: number;
    document_number?: string | null;
    status?: string | null;
    signed_file_path?: string | null;
    sign_request_id?: number | null;
    revision_no?: number | null;
    revision_comment?: string | null;
    owner: {
      id: number;
      full_name: string | null;
      email: string;
    };
  };
  approver: {
    id: number;
    full_name: string | null;
    email: string;
  };
  workflow_step: {
    id: number;
    step_order: number;
    step_name: string;
    step_type: 'APPROVAL' | 'INTERNAL_ELECTRONIC_SIGN' | 'USB_TOKEN_SIGN' | 'EXTERNAL_SIGN';
  };
  status_summary?: WorkflowStatusSummary;
}

export type ApprovalAction = 'approve' | 'reject';

export const actionLabels: Record<ApprovalAction, string> = {
  approve: 'Phê duyệt',
  reject: 'Từ chối',
};

interface WorkflowFlowStep {
  id: string;
  type: 'approval' | 'signing';
  order: number;
  sign_request_id?: number;
  user: { id: number; name: string; email: string } | null;
  status: 'pending' | 'in_progress' | 'approved' | 'rejected' | 'signed' | 'info_requested' | 'skipped' | 'cancelled' | 'failed';
  started_at?: string;
  completed_at?: string;
  comment?: string;
  signer_kind?: 'internal' | 'external';
}

export interface WorkflowFlowData {
  steps: WorkflowFlowStep[];
  can_approve: boolean;
  can_sign: boolean;
}
