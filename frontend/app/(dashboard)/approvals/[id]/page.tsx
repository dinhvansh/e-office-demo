'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle, FileText, MoreHorizontal, PanelRightClose, PanelRightOpen, RefreshCw, XCircle } from 'lucide-react';
import { StatusTag } from '@/components/ui/status-tag';

import { useApprovalDetail } from '@/features/approvals/hooks/useApprovalDetail';
import { actionLabels, type ApprovalAction } from '@/features/approvals/model/approval';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import SimplePDFViewer from '@/components/pdf/SimplePDFViewer';
import { getApiBaseUrl } from '@/lib/env';
import { DossierAttachments } from '@/components/documents/dossier-attachments';
import { SignRequestDiscussion } from '@/components/sign-requests/sign-request-discussion';
import { DocumentDownloadMenu } from '@/components/documents/document-download-menu';
import { FlowTimeline } from '@/components/flow/FlowTimeline';
import { DashboardHeaderPortal as PageHeader } from '@/components/ui/dashboard-header-portal';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

export default function ApprovalDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <ApprovalWorkspace key={id} approvalId={Number(id)} />;
}

function ApprovalWorkspace({ approvalId }: { approvalId: number }) {
  const router = useRouter();
  const { detail, flow, decision, refresh, user } = useApprovalDetail(approvalId);
  const approval = detail.data;
  const workflowFlow = flow.data;
  const [selectedAction, setSelectedAction] = useState<ApprovalAction | null>(null);
  const [actionComment, setActionComment] = useState('');
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(false);
  const submitting = decision.isPending || decision.isSuccess;
  const fileUrl = `${getApiBaseUrl()}/approvals/${approvalId}/document/view`;
  const isProcessed = approval?.action !== 'pending';
  const reject = selectedAction === 'reject';
  const handleSubmitAction = () => {
    if (!selectedAction || isProcessed || submitting || (reject && !actionComment.trim())) return;
    decision.mutate({ action: selectedAction, comment: actionComment });
  };

  const resetAction = () => {
    setSelectedAction(null);
    setActionComment('');
  };

  if (detail.isPending) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-blue-600" />
      </div>
    );
  }

  if (!approval || detail.isError) {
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
        <DropdownMenuItem disabled={detail.isFetching || submitting} onClick={() => void refresh()}><RefreshCw className="mr-2 h-4 w-4" />Làm mới dữ liệu</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;

  const document = approval.document;
  const title = document.title || document.original_file_name || 'Phê duyệt tài liệu';
  const status = ({
    approved: 'Đã phê duyệt', rejected: 'Đã từ chối', request_info: 'Đã yêu cầu bổ sung',
    info_requested: 'Đã yêu cầu bổ sung', skipped: 'Đã bỏ qua', cancelled: 'Đã hủy', pending: 'Chờ duyệt',
  } as Record<string, string>)[approval.action] || 'Đã xử lý';
  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <PageHeader icon={FileText} title={title}
        description={document.document_number || `Yêu cầu #${approval.id}`} actions={approvalHeaderActions} />
      {document.revision_comment && <p className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
        <strong>Ghi chú thay thế: </strong>{document.revision_comment}
      </p>}
      <div className={cn('grid min-w-0 grid-cols-1 items-start gap-4',
        rightPanelCollapsed ? 'lg:grid-cols-[minmax(0,1fr)_48px]' : 'lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_minmax(340px,32%)]')}>
        <div className="order-2 min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-0 lg:order-1">
          <SimplePDFViewer pdfUrl={fileUrl} />
        </div>
        {rightPanelCollapsed && (
          <Button variant="outline" size="icon" onClick={() => setRightPanelCollapsed(false)}
            aria-label="Mở bảng xử lý" className="order-2 hidden lg:flex"><PanelRightOpen className="h-4 w-4" /></Button>
        )}
        <aside aria-label="Bảng xử lý" className={cn('contents min-w-0 lg:order-2 lg:block lg:space-y-4', rightPanelCollapsed && 'lg:hidden')}>
          <section className="order-1 min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-3 border-b border-slate-100 p-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
                <CheckCircle className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold text-slate-900"><span className="lg:hidden">{title}</span><span className="hidden lg:inline">Phê duyệt tài liệu</span></h2>
                <p className="mt-0.5 text-sm text-slate-500">{approval.workflow.name}</p>
              </div>
              <Button variant="ghost" size="icon" className="hidden shrink-0 lg:flex" aria-label="Thu gọn bảng xử lý"
                onClick={() => setRightPanelCollapsed(true)}><PanelRightClose className="h-4 w-4" /></Button>
            </div>
            <div className="space-y-4 p-4">
              <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-blue-700">Bước {approval.workflow_step.step_order}</span>
                  <StatusTag status={status} variant={approval.action === 'approved' ? 'success' : approval.action === 'rejected' ? 'danger' : isProcessed ? 'default' : 'info'} />
                </div>
                <p className="mt-2 font-semibold text-slate-900">{approval.workflow_step.step_name}</p>
              </div>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
                <dt className="text-slate-500">Chủ tài liệu</dt>
                <dd className="text-right font-medium">{document.owner?.full_name || document.owner?.email || 'Chưa cập nhật'}</dd>
                <dt className="text-slate-500">Mã tài liệu</dt>
                <dd className="text-right font-medium">{document.document_number || '#' + document.id}</dd>
                {approval.due_date && <><dt className="text-slate-500">Hạn xử lý</dt>
                  <dd className="text-right font-medium">{new Date(approval.due_date).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd></>}
              </dl>
              {isProcessed ? (
                <div className="space-y-2 border-t pt-3 text-sm">
                  {approval.acted_at && <p className="text-slate-500">Đã xử lý lúc {new Date(approval.acted_at).toLocaleString('vi-VN')}</p>}
                  {approval.comment && <p className="whitespace-pre-wrap">{approval.comment}</p>}
                </div>
              ) : selectedAction ? (
                <div className="space-y-3 border-t pt-3">
                  <Label htmlFor="decision-comment">{reject ? 'Lý do từ chối (bắt buộc)' : 'Nhận xét phê duyệt (không bắt buộc)'}</Label>
                  <Textarea id="decision-comment" rows={3} required={reject} disabled={submitting} value={actionComment}
                    onChange={event => setActionComment(event.target.value)} placeholder="Nhập nhận xét hoặc lý do xử lý..." />
                  <div className="flex gap-2">
                    <Button variant={reject ? 'destructive' : 'default'} className="h-11 flex-1" onClick={handleSubmitAction}
                      disabled={submitting || detail.isFetching || (reject && !actionComment.trim())}>
                      {submitting ? 'Đang xử lý...' : 'Xác nhận'}
                    </Button>
                    <Button className="h-11" disabled={submitting} variant="outline" onClick={resetAction}>Hủy</Button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 border-t pt-3">
                  <Button className="h-11" onClick={() => setSelectedAction('approve')}>
                    <CheckCircle className="mr-2 h-4 w-4" />{actionLabels.approve}
                  </Button>
                  <Button variant="outline" className="h-11 text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => setSelectedAction('reject')}>
                    <XCircle className="mr-2 h-4 w-4" />{actionLabels.reject}
                  </Button>
                </div>
              )}
            </div>
          </section>
          <div className="order-3 min-w-0 space-y-4">
            {document.sign_request_id ? (
              <SignRequestDiscussion signRequestId={document.sign_request_id} activeApprovalId={approval.id} documentId={document.id} readOnly={isProcessed} />
            ) : <p className="rounded-xl border bg-white p-4 text-sm text-slate-500">Tài liệu này chưa có thảo luận chung.</p>}
            <DossierAttachments documentId={document.id} readOnly={isProcessed} />
            {hasWorkflowSteps && <div className="rounded-xl border bg-white shadow-sm">
              <FlowTimeline steps={workflowSteps} canApprove={Boolean(workflowFlow?.can_approve)}
                canSign={Boolean(workflowFlow?.can_sign)} currentUserId={user?.id} currentApprovalId={approval.id} embedded />
            </div>}
            {flow.isError && <Button variant="outline" onClick={() => void flow.refetch()} disabled={flow.isFetching}>Tải lại quy trình</Button>}
          </div>
        </aside>
      </div>
    </div>
  );
}
