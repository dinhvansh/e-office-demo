'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle, FileText, MoreHorizontal, PanelRightClose, PanelRightOpen, RefreshCw, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import SimplePDFViewer from '@/components/pdf/SimplePDFViewer';
import { getApiBaseUrl } from '@/lib/env';
import type { WorkflowStatusSummary } from '@/components/workflow/WorkflowStatusPanel';
import { DossierAttachments } from '@/components/documents/dossier-attachments';
import { SignRequestDiscussion } from '@/components/sign-requests/sign-request-discussion';
import { DocumentDownloadMenu } from '@/components/documents/document-download-menu';
import { FlowTimeline } from '@/components/flow/FlowTimeline';
import { DashboardHeaderPortal as PageHeader } from '@/components/ui/dashboard-header-portal';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

interface ApprovalDetail {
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

type ApprovalAction = 'approve' | 'reject';

const actionLabels: Record<ApprovalAction, string> = {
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

interface WorkflowFlowData {
  steps: WorkflowFlowStep[];
  can_approve: boolean;
  can_sign: boolean;
}

export default function ApprovalDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { fetchJson, user } = useAuth();
  const approvalId = Number(params.id);

  const [loading, setLoading] = useState(true);
  const [approval, setApproval] = useState<ApprovalDetail | null>(null);
  const [selectedAction, setSelectedAction] = useState<ApprovalAction | null>(null);
  const [actionComment, setActionComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [workflowFlow, setWorkflowFlow] = useState<WorkflowFlowData | null>(null);
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(false);

  const fileUrl = useMemo(() => `${getApiBaseUrl()}/approvals/${approvalId}/document/view`, [approvalId]);
  const isProcessed = approval ? approval.action !== 'pending' : false;

  const fetchApprovalDetail = useCallback(async () => {
    try {
      setLoading(true);
      const data = await fetchJson<ApprovalDetail>(`/approvals/${approvalId}`);
      setApproval(data);
    } catch (error: any) {
      toast.error(error.message || 'Không thể tải thông tin phê duyệt');
      router.push('/my-tasks');
    } finally {
      setLoading(false);
    }
  }, [approvalId, fetchJson, router]);

  const fetchWorkflowFlow = useCallback(async (documentId: number) => {
    try {
      const data = await fetchJson<WorkflowFlowData>(`/documents/${documentId}/flow`);
      setWorkflowFlow(data);
    } catch {
      // The approval itself remains usable if a legacy document cannot expose
      // its full flow. Do not turn a supplemental panel into a blocking error.
      setWorkflowFlow(null);
    }
  }, [fetchJson]);

  useEffect(() => {
    void Promise.resolve().then(fetchApprovalDetail);
  }, [fetchApprovalDetail]);

  useEffect(() => {
    const documentId = approval?.document.id;
    if (documentId) {
      void Promise.resolve().then(() => fetchWorkflowFlow(documentId));
    }
  }, [approval?.document.id, fetchWorkflowFlow]);

  const handleActionClick = (actionType: ApprovalAction) => {
    setSelectedAction(actionType);
  };

  const handleSubmitAction = async () => {
    if (!selectedAction) return;

    if (selectedAction === 'reject' && !actionComment.trim()) {
      toast.error('Vui lòng nhập lý do');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = `/approvals/${approvalId}/${selectedAction.replace('_', '-')}`;
      const body = { comment: actionComment.trim() || undefined };

      await fetchJson(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      toast.success(`${actionLabels[selectedAction]} thành công`);
      router.push('/my-tasks');
    } catch (error: any) {
      toast.error(error.message || 'Không thể xử lý phê duyệt');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAction = () => {
    setSelectedAction(null);
    setActionComment('');
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-blue-600" />
      </div>
    );
  }

  if (!approval) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <p className="text-red-600">Không tìm thấy yêu cầu phê duyệt</p>
      </div>
    );
  }

  const workflowSteps = workflowFlow?.steps || [];
  const hasWorkflowSteps = workflowSteps.length > 0;
  const approvalHeaderActions = <div className="flex items-center gap-2">
    <Button variant="ghost" size="sm" onClick={() => router.push('/my-tasks')}><ArrowLeft className="mr-2 h-4 w-4" />Quay lại</Button>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="Thêm thao tác"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DocumentDownloadMenu documentId={approval.document.id} documentNumber={approval.document.document_number} originalFileName={approval.document.original_file_name} status={approval.document.status} signedFilePath={approval.document.signed_file_path} itemsOnly />
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void fetchApprovalDetail()}><RefreshCw className="mr-2 h-4 w-4" />Làm mới dữ liệu</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;

  return (
    <div className="space-y-5">
      <PageHeader
        icon={FileText}
        title="Phê duyệt tài liệu"
        description={`${approval.workflow.name} · Bước ${approval.workflow_step.step_order}: ${approval.workflow_step.step_name}`}
        actions={approvalHeaderActions}
      />
      {approval.document.revision_comment ? <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-900"><strong>Ghi chú thay thế: </strong>{approval.document.revision_comment}</div> : null}
      <div className={cn("grid grid-cols-1 overflow-hidden rounded-xl border bg-white shadow-sm", rightPanelCollapsed ? "xl:grid-cols-[minmax(0,1fr)_48px]" : "xl:grid-cols-[minmax(0,1fr)_380px]")}>
        <main className="min-w-0 bg-slate-100 p-3">
          <SimplePDFViewer pdfUrl={fileUrl} />
        </main>

        <aside className="min-w-0 border-t bg-white xl:border-l xl:border-t-0">
          {rightPanelCollapsed ? <div className="flex h-full min-h-16 justify-center p-2"><Button variant="ghost" size="icon" onClick={() => setRightPanelCollapsed(false)} aria-label="Mở bảng xử lý"><PanelRightOpen className="h-4 w-4" /></Button></div> : <Tabs defaultValue={isProcessed && hasWorkflowSteps ? 'workflow' : 'action'} className="flex h-full min-h-[640px] flex-col">
          <div className="flex items-center border-b px-2"><TabsList className={cn("grid h-12 flex-1 rounded-none bg-transparent p-0", hasWorkflowSteps ? "grid-cols-4" : "grid-cols-3")}>
            <TabsTrigger value="action" className="h-12 rounded-none border-b-2 border-transparent px-2 data-[state=active]:border-blue-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none">Xử lý</TabsTrigger>
            {hasWorkflowSteps ? <TabsTrigger value="workflow" className="h-12 rounded-none border-b-2 border-transparent px-2 data-[state=active]:border-blue-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none">Quy trình</TabsTrigger> : null}
            <TabsTrigger value="discussion" className="h-12 rounded-none border-b-2 border-transparent px-2 data-[state=active]:border-blue-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none">Thảo luận</TabsTrigger>
            <TabsTrigger value="attachments" className="h-12 rounded-none border-b-2 border-transparent px-2 data-[state=active]:border-blue-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none">Bổ sung</TabsTrigger>
          </TabsList><Button variant="ghost" size="icon" onClick={() => setRightPanelCollapsed(true)} aria-label="Thu gọn bảng xử lý"><PanelRightClose className="h-4 w-4" /></Button></div>
          <TabsContent value="action" className="m-0 flex-1 overflow-y-auto p-5">
          <section>
            <h2 className="mb-4 font-semibold text-slate-950">Hành động phê duyệt</h2>

            {!isProcessed && !selectedAction && (
              <div className="space-y-2">
                <Button onClick={() => handleActionClick('approve')} className="h-10 w-full">
                  <CheckCircle className="mr-2 h-4 w-4" />
                  Phê duyệt
                </Button>
                <Button onClick={() => handleActionClick('reject')} variant="outline" className="h-10 w-full border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive">
                  <XCircle className="mr-2 h-4 w-4" />
                  Từ chối
                </Button>
              </div>
            )}

            {!isProcessed && selectedAction && (
              <div className="space-y-4">
                <div className="rounded-xl bg-slate-50 p-3 text-sm">
                  <span className="text-slate-500">Đang chọn:</span>{' '}
                  <span className="font-medium text-slate-950">{actionLabels[selectedAction]}</span>
                </div>

                <div>
                  <Label>Nhận xét</Label>
                  <Textarea
                    value={actionComment}
                    onChange={(event) => setActionComment(event.target.value)}
                    rows={4}
                    className="mt-1"
                    placeholder="Nhập nhận xét hoặc lý do xử lý..."
                  />
                </div>

                <div className="flex gap-2">
                  <Button onClick={handleSubmitAction} disabled={submitting} className="flex-1">
                    {submitting ? 'Đang xử lý...' : 'Xác nhận'}
                  </Button>
                  <Button onClick={resetAction} variant="outline" disabled={submitting}>Hủy</Button>
                </div>
              </div>
            )}

            {isProcessed && (
              <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
                <div>Trạng thái: <strong>{approval.action === 'approved' ? 'Đã phê duyệt' : approval.action === 'rejected' ? 'Đã từ chối' : 'Đã xử lý'}</strong></div>
                {approval.comment && <div className="mt-2">Nhận xét: {approval.comment}</div>}
              </div>
            )}
          </section>
          </TabsContent>
          {hasWorkflowSteps ? <TabsContent value="workflow" className="m-0 flex-1 overflow-y-auto"><FlowTimeline steps={workflowSteps} canApprove={Boolean(workflowFlow?.can_approve)} canSign={Boolean(workflowFlow?.can_sign)} currentUserId={user?.id} embedded /></TabsContent> : null}
          <TabsContent value="discussion" className="m-0 flex-1 overflow-y-auto p-4">{approval.document.sign_request_id ? <SignRequestDiscussion signRequestId={approval.document.sign_request_id} activeApprovalId={approval.id} documentId={approval.document.id} readOnly={isProcessed} embedded /> : <p className="text-sm text-slate-500">Tài liệu này chưa có thảo luận chung.</p>}</TabsContent>
          <TabsContent value="attachments" className="m-0 flex-1 overflow-y-auto p-4"><DossierAttachments documentId={approval.document.id} readOnly={isProcessed} embedded /></TabsContent>
          </Tabs>}
        </aside>
      </div>

    </div>
  );
}
