'use client';

import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertTriangle, ArrowLeft, CalendarClock, Check, CheckCircle2, Circle,
  FilePenLine, FileText, History, RefreshCw, Send, Signature,
  UserRound, UsersRound, XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/components/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DashboardHeaderPortal as PageHeader } from '@/components/ui/dashboard-header-portal';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { WorkflowStatusPanel, type WorkflowStatusSummary } from '@/components/workflow/WorkflowStatusPanel';
import { SignRequestDiscussion } from '@/components/sign-requests/sign-request-discussion';
import SimplePDFViewer from '@/components/pdf/SimplePDFViewer';
import type { RuntimeExecutionView, SignRequestAvailableAction, WorkflowProfile } from '@/lib/sign-request-runtime';
import { runtimeStepLabel } from '@/lib/sign-request-runtime';

type Signer = { id: number; name: string; email: string; status: string; is_internal: boolean; signing_method?: string | null; signing_order?: number | null };
type SignRequestDetail = {
  id: number;
  title: string | null;
  message: string | null;
  status: string;
  created_at: string;
  deadline: string | null;
  document: { id: number; title: string | null; original_file_name: string; document_number: string | null; signed_file_path?: string | null };
  signers: Signer[];
  workflow_profile: WorkflowProfile;
  runtime_execution: RuntimeExecutionView | null;
  available_actions: SignRequestAvailableAction[];
  document_versions: Array<{ id: number; version_no: number; file_size: number | null; uploaded_at: string; comment: string | null; signing_method: string | null; signing_time: string | null; validation_status: string | null }>;
  status_summary?: WorkflowStatusSummary;
};

const taskTone: Record<string, string> = {
  COMPLETED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  ACTIVE: 'border-blue-300 bg-blue-50 text-blue-700',
  REJECTED: 'border-red-200 bg-red-50 text-red-700',
  CANCELLED: 'border-slate-200 bg-slate-50 text-slate-500',
  PENDING: 'border-slate-200 bg-white text-slate-500',
};

export default function SignRequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const signRequestId = Number(id);
  const router = useRouter();
  const { fetchJson } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['sign-request-v2', signRequestId],
    queryFn: async () => {
      const response = await fetchJson<{ sign_request: SignRequestDetail }>(`/sign-requests/${signRequestId}`);
      return response.sign_request;
    },
  });
  const request = query.data;
  const retry = useMutation({
    mutationFn: () => fetchJson(`/sign-requests/${signRequestId}/retry-artifact`, { method: 'POST' }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['sign-request-v2', signRequestId] }); toast.success('Đã yêu cầu tạo lại bản hoàn tất'); },
    onError: (error: Error) => toast.error(error.message || 'Không thể tạo lại bản hoàn tất'),
  });
  const remind = useMutation({
    mutationFn: () => fetchJson(`/sign-requests/${signRequestId}/remind`, { method: 'POST' }),
    onSuccess: () => toast.success('Đã gửi nhắc việc'),
    onError: (error: Error) => toast.error(error.message || 'Không thể gửi nhắc việc'),
  });
  const primaryActions = useMemo(() => request?.available_actions.filter((action) => ['EDIT_DRAFT','PLACE_FIELDS','SEND','APPROVE','INTERNAL_SIGN','USB_TOKEN_SIGN','RETRY_ARTIFACT','REMIND'].includes(action)) || [], [request?.available_actions]);

  function act(action: SignRequestAvailableAction) {
    if (action === 'EDIT_DRAFT') router.push(`/sign-requests/create?signRequestId=${signRequestId}`);
    else if (action === 'PLACE_FIELDS') router.push(`/sign-requests/${signRequestId}/editor`);
    else if (action === 'SEND') router.push(`/sign-requests/create?signRequestId=${signRequestId}&step=review`);
    else if (action === 'APPROVE' || action === 'REJECT') router.push('/approvals?filter=pending');
    else if (action === 'INTERNAL_SIGN' || action === 'USB_TOKEN_SIGN') router.push(`/sign-requests/${signRequestId}/internal-sign`);
    else if (action === 'RETRY_ARTIFACT') retry.mutate();
    else if (action === 'REMIND') remind.mutate();
  }

  if (query.isLoading) return <div className="flex min-h-[60vh] items-center justify-center text-slate-500">Đang tải chi tiết trình ký…</div>;
  if (!request) return <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4"><AlertTriangle className="h-10 w-10 text-red-500" /><p>Không thể tải yêu cầu trình ký.</p><Button onClick={() => query.refetch()}>Thử lại</Button></div>;

  const title = request.title || request.document.title || request.document.original_file_name;
  const createdAt = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(request.created_at));
  const documentViewUrl = request.document.signed_file_path ? `/documents/${request.document.id}/view-signed` : `/documents/${request.document.id}/view`;
  const headerDescription = `${request.document.document_number || `#${request.document.id}`} · Tạo ${createdAt}`;
  const headerActions = <div className="flex flex-wrap items-center justify-end gap-2"><Badge variant="outline" className="h-9 px-3">Yêu cầu #{request.id}</Badge><Button variant="ghost" size="sm" onClick={() => router.push('/sign-requests')}><ArrowLeft className="mr-2 h-4 w-4" />Quay lại</Button>{primaryActions.map((action) => <Button key={action} size="sm" variant={action === 'REMIND' ? 'outline' : 'default'} onClick={() => act(action)} disabled={retry.isPending || remind.isPending}>{action === 'EDIT_DRAFT' && <FilePenLine className="mr-2 h-4 w-4" />}{action === 'PLACE_FIELDS' && <Signature className="mr-2 h-4 w-4" />}{action === 'SEND' && <Send className="mr-2 h-4 w-4" />}{action === 'APPROVE' && <CheckCircle2 className="mr-2 h-4 w-4" />}{(action === 'INTERNAL_SIGN' || action === 'USB_TOKEN_SIGN') && <Signature className="mr-2 h-4 w-4" />}{action === 'RETRY_ARTIFACT' && <RefreshCw className="mr-2 h-4 w-4" />}{action === 'REMIND' && <CalendarClock className="mr-2 h-4 w-4" />}{actionLabel(action)}</Button>)}</div>;
  return <div className="space-y-3 pb-6">
    <PageHeader icon={FileText} title={title} description={headerDescription} actions={headerActions} />

    <WorkflowStatusPanel compact summary={request.status_summary} onRetryArtifact={() => retry.mutate()} retrying={retry.isPending} />

    <Tabs defaultValue="overview" className="space-y-2"><TabsList className="h-auto flex-wrap"><TabsTrigger value="overview">Tổng quan</TabsTrigger><TabsTrigger value="workflow">Quy trình</TabsTrigger><TabsTrigger value="versions">Phiên bản</TabsTrigger><TabsTrigger value="discussion">Thảo luận</TabsTrigger><TabsTrigger value="history">Lịch sử</TabsTrigger></TabsList>
      <TabsContent value="overview" className="grid gap-4 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-8"><SimplePDFViewer key={`${request.document.id}-${request.document.signed_file_path || 'original'}`} pdfUrl={documentViewUrl} /></div>
        <div className="space-y-5 xl:col-span-4"><CurrentStepCard execution={request.runtime_execution} /><ParticipantCard execution={request.runtime_execution} signers={request.signers} /><Card><CardHeader><CardTitle className="text-base">Thông tin yêu cầu</CardTitle></CardHeader><CardContent className="space-y-3 text-sm"><Info label="Loại luồng" value={request.workflow_profile.submit_intent === 'APPROVAL_ONLY' ? 'Chỉ phê duyệt' : request.workflow_profile.submit_intent === 'SIGN_ONLY' ? 'Chỉ ký' : 'Phê duyệt và ký'} /><Info label="Số lần chạy" value={String(request.runtime_execution?.run_number || 0)} /><Info label="Hạn xử lý" value={request.deadline ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(new Date(request.deadline)) : 'Chưa đặt'} />{request.message && <div><p className="text-slate-500">Lời nhắn</p><p className="mt-1 whitespace-pre-wrap rounded-lg bg-slate-50 p-3">{request.message}</p></div>}</CardContent></Card></div>
      </TabsContent>
      <TabsContent value="workflow"><RuntimeTimeline execution={request.runtime_execution} /></TabsContent>
      <TabsContent value="versions"><Card><CardHeader><CardTitle>Phiên bản tài liệu</CardTitle></CardHeader><CardContent className="space-y-3">{request.document_versions.length ? request.document_versions.map((version) => <div key={version.id} className="flex flex-col justify-between gap-2 rounded-lg border p-4 sm:flex-row sm:items-center"><div><p className="font-medium">Phiên bản {version.version_no}</p><p className="text-xs text-slate-500">{new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(version.uploaded_at))}{version.signing_method ? ` · ${version.signing_method}` : ''}</p>{version.comment && <p className="mt-1 text-sm text-slate-600">{version.comment}</p>}</div><Badge variant="outline">{version.validation_status || 'Đã lưu'}</Badge></div>) : <p className="text-sm text-slate-500">Chưa có phiên bản phát sinh.</p>}</CardContent></Card></TabsContent>
      <TabsContent value="discussion"><SignRequestDiscussion signRequestId={signRequestId} /></TabsContent>
      <TabsContent value="history"><Card><CardHeader><CardTitle className="flex items-center gap-2"><History className="h-5 w-5" />Lịch sử run</CardTitle></CardHeader><CardContent>{request.runtime_execution ? <p className="text-sm text-slate-600">Đang hiển thị run #{request.runtime_execution.run_number}. Các run cũ tiếp tục được giữ trong hồ sơ tài liệu.</p> : <p className="text-sm text-slate-500">Chưa có runtime run.</p>}</CardContent></Card></TabsContent>
    </Tabs>
  </div>;
}

function actionLabel(action: SignRequestAvailableAction) {
  const labels: Partial<Record<SignRequestAvailableAction,string>> = { EDIT_DRAFT:'Sửa cấu hình', PLACE_FIELDS:'Đặt vị trí ký', SEND:'Kiểm tra và gửi', APPROVE:'Phê duyệt', INTERNAL_SIGN:'Ký điện tử', USB_TOKEN_SIGN:'Ký USB Token', RETRY_ARTIFACT:'Tạo lại bản hoàn tất', REMIND:'Nhắc việc' };
  return labels[action] || action;
}
function Info({ label, value }: { label: string; value: string }) { return <div className="flex justify-between gap-4 border-b pb-3"><span className="text-slate-500">{label}</span><span className="text-right font-medium">{value}</span></div>; }
function CurrentStepCard({ execution }: { execution: RuntimeExecutionView | null }) { const step=execution?.current_step; return <Card><CardHeader><CardTitle className="text-base">Bước đang xử lý</CardTitle></CardHeader><CardContent>{step ? <div className="rounded-xl border border-blue-200 bg-blue-50 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Bước {step.order}</p><p className="mt-1 font-semibold text-slate-900">{step.name}</p><p className="mt-1 text-sm text-blue-700">{runtimeStepLabel[step.step_type]}</p></div> : <p className="text-sm text-slate-500">Không có bước active.</p>}</CardContent></Card>; }
function ParticipantCard({ execution, signers }: { execution: RuntimeExecutionView | null; signers: Signer[] }) { const participants=execution?.steps.flatMap((step)=>step.participants.map((participant)=>({...participant,step})))||[]; return <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><UsersRound className="h-5 w-5" />Người tham gia ({participants.length || signers.length})</CardTitle></CardHeader><CardContent className="space-y-3">{participants.length ? participants.map(({step,...participant})=><div key={participant.id} className="flex items-start gap-3 rounded-lg border p-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700"><UserRound className="h-4 w-4" /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{participant.name}</p><p className="truncate text-xs text-slate-500">{participant.email || participant.organization || participant.role_label || 'Không có email'}</p><p className="mt-1 text-xs text-slate-500">{runtimeStepLabel[step.step_type]} · {participant.task_status}</p></div></div>) : signers.map((signer)=><div key={signer.id} className="rounded-lg border p-3"><p className="text-sm font-semibold">{signer.name}</p><p className="text-xs text-slate-500">{signer.email}</p></div>)}</CardContent></Card>; }
function RuntimeTimeline({ execution }: { execution: RuntimeExecutionView | null }) { if(!execution) return <Card><CardContent className="p-8 text-center text-slate-500">Yêu cầu chưa được gửi nên chưa có lịch sử xử lý.</CardContent></Card>; return <Card><CardHeader><CardTitle>Quy trình xử lý · Lần #{execution.run_number}</CardTitle></CardHeader><CardContent><ol className="space-y-4">{execution.steps.map((step,index)=><li key={step.id} className="relative grid gap-3 pl-12 before:absolute before:left-[19px] before:top-10 before:h-[calc(100%+8px)] before:w-px before:bg-slate-200 last:before:hidden"><span className={`absolute left-0 top-0 flex h-10 w-10 items-center justify-center rounded-full border ${taskTone[step.status]||taskTone.PENDING}`}>{step.status==='COMPLETED'?<Check className="h-5 w-5"/>:step.status==='REJECTED'?<XCircle className="h-5 w-5"/>:<Circle className="h-4 w-4"/>}</span><div className={`rounded-xl border p-4 ${step.status==='ACTIVE'?'border-blue-300 bg-blue-50/50':'bg-white'}`}><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs text-slate-500">Bước {index+1} · {runtimeStepLabel[step.step_type]}</p><h3 className="mt-1 font-semibold">{step.name}</h3></div><Badge variant="outline">{step.status}</Badge></div><div className="mt-4 grid gap-2 md:grid-cols-2">{step.participants.map((participant)=><div key={participant.id} className="rounded-lg border bg-white p-3"><p className="text-sm font-medium">{participant.name}</p><p className="text-xs text-slate-500">{participant.email || participant.organization || participant.role_label}</p><p className="mt-2 text-xs font-medium text-blue-700">Trạng thái: {participant.task_status}</p></div>)}</div></div></li>)}</ol></CardContent></Card>; }
