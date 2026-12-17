"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  GitBranch,
  MessageSquare,
  Layers,
  Circle,
  Copy,
  Clock3,
  FilePenLine,
  FileText,
  History,
  Mail,
  MoreHorizontal,
  RefreshCw,
  LoaderCircle,
  Send,
  Signature,
  UserRound,
  UsersRound,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { RequestSummary } from "@/features/signing/RequestSummary";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardHeaderPortal as PageHeader } from "@/components/ui/dashboard-header-portal";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { WorkflowStatusSummary } from "@/components/workflow/WorkflowStatusPanel";
import { SignRequestDiscussion } from "@/components/sign-requests/sign-request-discussion";
import SimplePDFViewer, {
  type SimplePDFPreviewField,
} from "@/components/pdf/SimplePDFViewer";
import { DocumentDownloadMenu } from "@/components/documents/document-download-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type {
  RuntimeExecutionView,
  SignRequestAvailableAction,
  WorkflowProfile,
} from "@/lib/sign-request-runtime";
import { runtimeStepLabel } from "@/lib/sign-request-runtime";

type Signer = {
  id: number;
  name: string;
  email: string;
  status: string;
  is_internal: boolean;
  signing_method?: string | null;
  signing_order?: number | null;
};
type SignRequestDetail = {
  id: number;
  title: string | null;
  flow_state?: string;
  message: string | null;
  status: string;
  created_at: string;
  deadline: string | null;
  document: {
    id: number;
    title: string | null;
    original_file_name: string;
    document_number: string | null;
    status?: string | null;
    signed_file_path?: string | null;
  };
  signers: Signer[];
  fields?: SimplePDFPreviewField[];
  workflow_profile: WorkflowProfile;
  runtime_execution: RuntimeExecutionView | null;
  available_actions: SignRequestAvailableAction[];
  document_versions: Array<{
    id: number;
    version_no: number;
    file_size: number | null;
    uploaded_at: string;
    comment: string | null;
    signing_method: string | null;
    signing_time: string | null;
    validation_status: string | null;
  }>;
  status_summary?: WorkflowStatusSummary;
};

const taskTone: Record<string, string> = {
  COMPLETED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  ACTIVE: "border-blue-300 bg-blue-50 text-blue-700",
  REJECTED: "border-red-200 bg-red-50 text-red-700",
  CANCELLED: "border-slate-200 bg-slate-50 text-slate-500",
  PENDING: "border-slate-200 bg-white text-slate-500",
};

export default function SignRequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const signRequestId = Number(id);
  const [tab, setTab] = useState("overview");
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const layout = window.matchMedia("(min-width: 80rem)");
    const sync = () => setWide(layout.matches);
    sync();
    layout.addEventListener("change", sync);
    return () => layout.removeEventListener("change", sync);
  }, []);
  const selectedTab = wide && tab === "discussion" ? "overview" : tab;
  const discussionOnly = selectedTab === "discussion";
  const router = useRouter();
  const { fetchJson } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["sign-request-v2", signRequestId],
    queryFn: async () => {
      const response = await fetchJson<{ sign_request: SignRequestDetail }>(
        `/sign-requests/${signRequestId}`,
      );
      return response.sign_request;
    },
    refetchInterval: (currentQuery) => {
      const current = currentQuery.state.data;
      if (!current) return false;
      const hasCompletedSigner = current.signers.some((signer) =>
        signer.status === "signed" || signer.status === "completed",
      );
      return hasCompletedSigner && !current.document.signed_file_path
        ? 2000
        : false;
    },
  });
  const request = query.data;
  const retry = useMutation({
    mutationFn: () =>
      fetchJson(`/sign-requests/${signRequestId}/retry-artifact`, {
        method: "POST",
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["sign-request-v2", signRequestId],
      });
      toast.success("Đã yêu cầu tạo lại bản hoàn tất");
    },
    onError: (error: Error) =>
      toast.error(error.message || "Không thể tạo lại bản hoàn tất"),
  });
  const remind = useMutation({
    mutationFn: () =>
      fetchJson(`/sign-requests/${signRequestId}/remind`, { method: "POST" }),
    onSuccess: () => toast.success("Đã gửi nhắc việc"),
    onError: (error: Error) =>
      toast.error(error.message || "Không thể gửi nhắc việc"),
  });
  const copyExternalLink = useMutation({
    mutationFn: (signerId: number) =>
      fetchJson<{ signer_id: number; sign_url: string }>(
        `/sign-requests/${signRequestId}/signers/${signerId}/sign-link`,
        { method: "POST" },
      ),
    onSuccess: async (result) => {
      await navigator.clipboard.writeText(result.sign_url);
      toast.success("Đã sao chép link ký bên ngoài");
    },
    onError: (error: Error) =>
      toast.error(error.message || "Không thể lấy link ký"),
  });
  const resendExternalInvite = useMutation({
    mutationFn: (signerId: number) =>
      fetchJson(
        `/sign-requests/${signRequestId}/signers/${signerId}/resend-invite`,
        { method: "POST" },
      ),
    onSuccess: () => toast.success("Đã xếp email mời ký vào hàng đợi gửi"),
    onError: (error: Error) =>
      toast.error(error.message || "Không thể gửi lại email mời ký"),
  });
  const primaryActions = useMemo(
    () =>
      request?.available_actions.filter((action) =>
        [
          "EDIT_DRAFT",
          "PLACE_FIELDS",
          "SEND",
          "APPROVE",
          "INTERNAL_SIGN",
          "USB_TOKEN_SIGN",
          "RETRY_ARTIFACT",
          "REMIND",
        ].includes(action),
      ) || [],
    [request?.available_actions],
  );

  function act(action: SignRequestAvailableAction) {
    if (action === "EDIT_DRAFT")
      router.push(`/sign-requests/create?signRequestId=${signRequestId}`);
    else if (action === "PLACE_FIELDS")
      router.push(`/sign-requests/${signRequestId}/editor`);
    else if (action === "SEND")
      router.push(
        `/sign-requests/create?signRequestId=${signRequestId}&step=review`,
      );
    else if (action === "APPROVE" || action === "REJECT")
      router.push("/approvals?filter=pending");
    else if (action === "INTERNAL_SIGN" || action === "USB_TOKEN_SIGN")
      router.push(`/sign-requests/${signRequestId}/internal-sign`);
    else if (action === "RETRY_ARTIFACT") retry.mutate();
    else if (action === "REMIND") remind.mutate();
  }

  if (query.isLoading)
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-slate-500">
        Đang tải chi tiết trình ký…
      </div>
    );
  if (!request)
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
        <AlertTriangle className="h-10 w-10 text-red-500" />
        <p>Không thể tải yêu cầu trình ký.</p>
        <Button onClick={() => query.refetch()}>Thử lại</Button>
      </div>
    );

  const title =
    request.title ||
    request.document.title ||
    request.document.original_file_name;
  const createdAt = new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(request.created_at));
  const headerDescription = `Tạo ${createdAt}`;
  const isCompleted = request.status === "completed";
  const completedSignerIds = new Set(
    request.signers
      .filter((signer) => signer.status === "signed" || signer.status === "completed")
      .map((signer) => signer.id),
  );
  const hasCompletedSigner = completedSignerIds.size > 0;
  const awaitingSignedArtifact =
    hasCompletedSigner && !request.document.signed_file_path;
  const documentViewUrl = request.document.signed_file_path
    ? `/documents/${request.document.id}/view-signed`
    : `/documents/${request.document.id}/view`;
  const visiblePreviewFields = isCompleted
    ? []
    : (request.fields || []).filter(
        (field) =>
          !field.assigned_signer_id ||
          !completedSignerIds.has(field.assigned_signer_id),
      );
  const mainHeaderActions = primaryActions.filter(
    (action) => action !== "REMIND",
  );
  const secondaryHeaderActions = primaryActions.filter(
    (action) => action === "REMIND",
  );
  const headerActions = (
    <div className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 md:flex md:w-auto md:flex-wrap md:justify-end">
      <Button
        variant="outline"
        size="sm"
        onClick={() => router.push("/sign-requests")}
        className="h-9 px-2.5 md:border-transparent md:px-3 md:shadow-none"
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        Quay lại
      </Button>
      <Badge
        variant="outline"
        className="h-9 min-w-0 justify-center truncate px-3"
      >
        Yêu cầu #{request.id}
      </Badge>
      {secondaryHeaderActions.map((action) => (
        <Button
          key={action}
          size="sm"
          variant="outline"
          onClick={() => act(action)}
          disabled={retry.isPending || remind.isPending}
          className="h-9 px-2.5 md:px-3"
        >
          <CalendarClock className="mr-2 h-4 w-4" />
          {actionLabel(action)}
        </Button>
      ))}
      {isCompleted && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9"
              aria-label="Thêm thao tác"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DocumentDownloadMenu
              documentId={request.document.id}
              documentNumber={request.document.document_number}
              originalFileName={request.document.original_file_name}
              status={request.document.status || "completed"}
              signedFilePath={request.document.signed_file_path}
              itemsOnly
            />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {mainHeaderActions.map((action) => (
        <Button
          key={action}
          size="sm"
          onClick={() => act(action)}
          disabled={retry.isPending || remind.isPending}
          className="hidden h-9 shadow-sm md:inline-flex md:w-auto"
        >
          {action === "EDIT_DRAFT" && <FilePenLine className="mr-2 h-4 w-4" />}
          {action === "PLACE_FIELDS" && <Signature className="mr-2 h-4 w-4" />}
          {action === "SEND" && <Send className="mr-2 h-4 w-4" />}
          {action === "APPROVE" && <CheckCircle2 className="mr-2 h-4 w-4" />}
          {(action === "INTERNAL_SIGN" || action === "USB_TOKEN_SIGN") && (
            <Signature className="mr-2 h-4 w-4" />
          )}
          {action === "RETRY_ARTIFACT" && (
            <RefreshCw className="mr-2 h-4 w-4" />
          )}
          {actionLabel(action)}
        </Button>
      ))}
    </div>
  );
  return (
    <div
      className={`space-y-3 ${mainHeaderActions.length ? "pb-32 md:pb-6" : "pb-6"}`}
    >
      <PageHeader
        icon={FileText}
        title="Chi tiết trình ký"
        description={headerDescription}
        actions={headerActions}
      />

      <RequestSummary title={title} number={request.document.document_number || `#${request.document.id}`}
        status={request.status} flowState={request.flow_state} execution={request.runtime_execution} deadline={request.deadline} />

      <Tabs value={selectedTab} onValueChange={setTab} className="min-w-0 space-y-3">
        <TabsList aria-label="Chi tiết trình ký" className="h-auto w-full justify-start gap-1 overflow-x-auto max-sm:grid max-sm:grid-cols-5 max-sm:gap-0 rounded-xl border border-slate-200 bg-white p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {([
            ["overview", "Tổng quan", FileText],
            ["workflow", "Quy trình", GitBranch],
            ["versions", "Phiên bản", Layers],
            ["discussion", "Thảo luận", MessageSquare],
            ["history", "Lịch sử", History],
          ] as const).filter(([value]) => !wide || value !== "discussion").map(([value, label, Icon]) => (
            <TabsTrigger key={value} value={value}
              onFocus={event => event.currentTarget.scrollIntoView({ inline: "nearest", block: "nearest" })}
              className="min-h-10 shrink-0 gap-2 rounded-lg px-3 max-sm:min-h-14 max-sm:flex-col max-sm:gap-1 max-sm:whitespace-normal max-sm:px-0.5 max-sm:text-[11px] text-xs text-slate-600 data-[state=active]:bg-blue-50 data-[state=active]:text-blue-700 data-[state=active]:shadow-none sm:px-4 sm:text-sm">
              <Icon size={16} aria-hidden />{label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent
          value={discussionOnly ? "discussion" : "overview"}
          className="grid min-w-0 items-start gap-4 xl:grid-cols-12"
        >
          {!discussionOnly && <div className="order-2 min-w-0 xl:order-none xl:col-span-8 xl:sticky xl:top-0">
            {awaitingSignedArtifact ? (
              <div
                className="flex h-[62dvh] min-h-[420px] max-h-[620px] items-center justify-center rounded-xl border border-slate-200 bg-white p-6 sm:h-[calc(100vh-180px)] sm:min-h-[640px] sm:max-h-[900px]"
                role="status"
                aria-live="polite"
                aria-label="Đang tạo bản PDF đã ký"
              >
                <div className="max-w-sm text-center">
                  <LoaderCircle className="mx-auto h-11 w-11 animate-spin text-blue-600" />
                  <h2 className="mt-4 text-base font-semibold text-slate-900">
                    Đang tạo bản PDF đã ký
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    Hệ thống đang đóng dấu chữ ký vào tài liệu. Trang sẽ tự cập nhật khi bản đã ký sẵn sàng.
                  </p>
                  {request.available_actions.includes("RETRY_ARTIFACT") ? (
                    <Button
                      className="mt-4"
                      variant="outline"
                      onClick={() => retry.mutate()}
                      disabled={retry.isPending}
                    >
                      <RefreshCw className={`mr-2 h-4 w-4 ${retry.isPending ? "animate-spin" : ""}`} />
                      Tạo lại bản đã ký
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <SimplePDFViewer
                key={`${request.document.id}-${request.document.signed_file_path || "original"}`}
                pdfUrl={documentViewUrl}
                previewFields={visiblePreviewFields}
                loadingLabel={
                  request.document.signed_file_path
                    ? "Đang tải bản PDF đã ký..."
                    : "Đang tải PDF..."
                }
              />
            )}
          </div>}
          <div className="contents xl:col-span-4 xl:block xl:space-y-5">
            {!discussionOnly && <div className="order-1 xl:order-none">
              <CurrentStepCard execution={request.runtime_execution} />
            </div>}
            {(wide || discussionOnly) && (
              // Keep the composer mounted if a desktop draft moves to the narrow layout.
              <div className="min-w-0 [overflow-wrap:anywhere]" onChangeCapture={() => setTab("discussion")}>
                <SignRequestDiscussion key={signRequestId} signRequestId={signRequestId} />
              </div>
            )}
            {!discussionOnly && <>
            <div className="order-3 xl:order-none">
              <ParticipantCard
                execution={request.runtime_execution}
                signers={request.signers}
              />
            </div>
            <div className="order-4 xl:order-none">
              <ExternalSignerAccessCard
                signers={request.signers}
                canManage={request.available_actions.includes("REMIND")}
                copyPendingId={
                  copyExternalLink.isPending
                    ? copyExternalLink.variables
                    : undefined
                }
                resendPendingId={
                  resendExternalInvite.isPending
                    ? resendExternalInvite.variables
                    : undefined
                }
                onCopy={(signerId) => copyExternalLink.mutate(signerId)}
                onResend={(signerId) => resendExternalInvite.mutate(signerId)}
              />
            </div>
            <Card className="order-5 min-w-0 shadow-sm xl:order-none">
              <CardHeader>
                <CardTitle className="text-base">Thông tin yêu cầu</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <Info
                  label="Loại luồng"
                  value={
                    request.workflow_profile.submit_intent === "APPROVAL_ONLY"
                      ? "Chỉ phê duyệt"
                      : request.workflow_profile.submit_intent === "SIGN_ONLY"
                        ? "Chỉ ký"
                        : "Phê duyệt và ký"
                  }
                />
                <Info
                  label="Số lần chạy"
                  value={String(request.runtime_execution?.run_number || 0)}
                />
                <Info label="Ngày tạo" value={createdAt} />
                {request.message && (
                  <div>
                    <p className="text-slate-500">Lời nhắn</p>
                    <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] rounded-lg bg-slate-50 p-3">
                      {request.message}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
            </>}
          </div>
        </TabsContent>
        <TabsContent value="workflow">
          <ModernRuntimeTimeline execution={request.runtime_execution} />
        </TabsContent>
        <TabsContent value="versions">
          <Card>
            <CardHeader>
              <CardTitle>Phiên bản tài liệu</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {request.document_versions.length ? (
                request.document_versions.map((version) => (
                  <div
                    key={version.id}
                    className="flex flex-col justify-between gap-2 rounded-lg border p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-medium">
                        Phiên bản {version.version_no}
                      </p>
                      <p className="text-xs text-slate-500">
                        {new Intl.DateTimeFormat("vi-VN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date(version.uploaded_at))}
                        {version.signing_method
                          ? ` · ${version.signing_method}`
                          : ""}
                      </p>
                      {version.comment && (
                        <p className="mt-1 text-sm text-slate-600">
                          {version.comment}
                        </p>
                      )}
                    </div>
                    <Badge variant="outline">
                      {version.validation_status || "Đã lưu"}
                    </Badge>
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-500">
                  Chưa có phiên bản phát sinh.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="history">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-5 w-5" />
                Lịch sử xử lý
              </CardTitle>
            </CardHeader>
            <CardContent>
              {request.runtime_execution ? (
                <div className="space-y-4">
                  <p className="text-sm font-medium">Lần xử lý #{request.runtime_execution.run_number}</p>
                  <ol className="space-y-4 border-l border-slate-200 pl-4 text-sm">
                    <li>Đã bắt đầu · {new Date(request.runtime_execution.started_at).toLocaleString("vi-VN")}</li>
                    {request.runtime_execution.steps.flatMap(step => step.participants
                      .filter(person => person.acted_at)
                      .map(person => ({ id: person.id, step: step.name, person: person.name, at: person.acted_at! })))
                      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
                      .map(item => <li key={item.id} className="[overflow-wrap:anywhere]">
                        <p className="font-medium">{item.step} · {item.person}</p>
                        <time dateTime={item.at} className="text-xs text-slate-500">{new Date(item.at).toLocaleString("vi-VN")}</time>
                      </li>)}
                    {request.runtime_execution.completed_at && <li>Đã kết thúc · {new Date(request.runtime_execution.completed_at).toLocaleString("vi-VN")}</li>}
                  </ol>
                </div>
              ) : (
                <p className="text-sm text-slate-500">Chưa có lần xử lý nào.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      {mainHeaderActions.length ? (
        <div className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 flex gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white/95 p-2 shadow-lg backdrop-blur [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden">
          {mainHeaderActions.map((action) => (
            <Button
              key={action}
              onClick={() => act(action)}
              disabled={retry.isPending || remind.isPending}
              className={
                mainHeaderActions.length === 1
                  ? "h-11 min-w-0 flex-1 shadow-sm"
                  : "h-11 min-w-36 shrink-0 shadow-sm"
              }
            >
              {action === "EDIT_DRAFT" && (
                <FilePenLine className="mr-2 h-4 w-4" />
              )}
              {action === "PLACE_FIELDS" && (
                <Signature className="mr-2 h-4 w-4" />
              )}
              {action === "SEND" && <Send className="mr-2 h-4 w-4" />}
              {action === "APPROVE" && (
                <CheckCircle2 className="mr-2 h-4 w-4" />
              )}
              {(action === "INTERNAL_SIGN" || action === "USB_TOKEN_SIGN") && (
                <Signature className="mr-2 h-4 w-4" />
              )}
              {action === "RETRY_ARTIFACT" && (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              <span className="truncate">{actionLabel(action)}</span>
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ModernRuntimeTimeline({
  execution,
}: {
  execution: RuntimeExecutionView | null;
}) {
  if (!execution)
    return (
      <Card>
        <CardContent className="p-10 text-center text-slate-500">
          Chưa có dữ liệu quy trình.
        </CardContent>
      </Card>
    );
  const completed = execution.completed_tasks;
  const total = execution.total_tasks;
  const finished = execution.runtime_status === "COMPLETED";
  const stopped = ["REJECTED", "CANCELLED", "FAILED"].includes(execution.runtime_status);
  const RunIcon = finished ? CheckCircle2 : stopped ? XCircle : Clock3;
  const endTime = execution.completed_at
    ? new Date(execution.completed_at)
    : new Date();
  const totalMinutes = Math.max(
    0,
    Math.round(
      (endTime.getTime() - new Date(execution.started_at).getTime()) / 60000,
    ),
  );
  return (
    <Card className="overflow-hidden border-slate-200 shadow-sm">
      <CardHeader className="space-y-3 border-b p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-4">
          <CardTitle className="text-lg">
            Quy trình xử lý · Lần #{execution.run_number}
          </CardTitle>
          <Badge
            variant="outline"
            className={
              finished
                ? "border-emerald-200 bg-emerald-50 px-3 py-1.5 text-emerald-700"
                : stopped
                  ? "border-red-200 bg-red-50 px-3 py-1.5 text-red-700"
                  : "border-blue-200 bg-blue-50 px-3 py-1.5 text-blue-700"
            }
          >
            <RunIcon className="mr-1.5 h-4 w-4" />
            {runLabel(execution.runtime_status)}
          </Badge>
        </div>
        <p className="text-sm text-slate-500">
          {completed}/{total} tác vụ hoàn thành · Tổng thời gian{" "}
          {formatMinutes(totalMinutes)}
        </p>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{
              width: `${total ? Math.round((completed / total) * 100) : 0}%`,
            }}
          />
        </div>
      </CardHeader>
      <CardContent className="p-3 sm:p-5">
        <ol className="space-y-5">
          {execution.steps.map((step, index) => {
            const participant = step.participants.length === 1 ? step.participants[0] : undefined;
            const isDone = step.status === "COMPLETED";
            const isRejected = step.status === "REJECTED";
            const actedAt = participant?.acted_at || step.completed_at;
            const startAt = step.activated_at || execution.started_at;
            const duration = actedAt
              ? Math.max(
                  0,
                  Math.round(
                    (new Date(actedAt).getTime() -
                      new Date(startAt).getTime()) /
                      60000,
                  ),
                )
              : null;
            return (
              <li
                key={step.id}
                className="relative pl-14 before:absolute before:left-5 before:top-10 before:h-[calc(100%+20px)] before:w-0.5 before:bg-emerald-400 last:before:hidden"
              >
                <span
                  className={`absolute left-0 top-5 z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 ${isRejected ? "border-red-500 bg-red-500 text-white" : isDone ? "border-emerald-500 bg-emerald-500 text-white" : "border-blue-400 bg-white text-blue-600"}`}
                >
                  {isRejected ? (
                    <XCircle className="h-5 w-5" />
                  ) : isDone ? (
                    <Check className="h-5 w-5" />
                  ) : (
                    <Circle className="h-4 w-4" />
                  )}
                </span>
                <div
                  className={`grid min-w-0 gap-3 rounded-xl border bg-white p-3 shadow-sm [overflow-wrap:anywhere] sm:p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center ${step.status === "ACTIVE" ? "border-blue-300 ring-2 ring-blue-50" : "border-slate-200"}`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-blue-600">
                      Bước {index + 1} · {runtimeStepLabel[step.step_type]}
                    </p>
                    <h3 className="mt-1 text-lg font-semibold text-slate-900">
                      {step.name}
                    </h3>
                  </div>
                  <div className="min-w-0 space-y-3 border-slate-200 lg:border-l lg:pl-4">
                    {step.participants.length === 0 && <p className="text-sm text-slate-500">Chưa phân công</p>}
                    {step.participants.map(person => (
                      <div key={person.id} className="flex min-w-0 items-start gap-2">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                          {(person.name || "?").split(/\s+/).filter(Boolean).slice(-2).map(part => part[0]).join("").toUpperCase()}
                        </span>
                        <div className="min-w-0 text-sm">
                          <p className="font-semibold">{person.name}</p>
                          <p className="text-xs text-slate-500">{[person.role_label, person.email || person.organization].filter(Boolean).join(" · ")}</p>
                          {person.comment && <p className="mt-1 rounded-lg bg-slate-50 p-2">{person.comment}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="border-slate-200 lg:border-l lg:pl-7">
                    <Badge
                      variant="outline"
                      className={
                        isRejected
                          ? "border-red-200 bg-red-50 text-red-700"
                          : isDone
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-blue-200 bg-blue-50 text-blue-700"
                      }
                    >
                      {runLabel(step.status)}
                    </Badge>
                    {actedAt && (
                      <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-500">
                        <Clock3 className="h-4 w-4" />
                        {new Intl.DateTimeFormat("vi-VN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        }).format(new Date(actedAt))}
                        {duration !== null
                          ? ` · ${formatMinutes(duration)}`
                          : ""}
                      </p>
                    )}
                  </div>

                </div>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

function runLabel(status?: string | null) {
  if (!status) return "Chưa có trạng thái";
  const labels: Record<string, string> = {
    COMPLETED: "Đã hoàn thành", REJECTED: "Đã từ chối", CANCELLED: "Đã hủy", SKIPPED: "Đã bỏ qua",
    ACTIVE: "Đang xử lý", IN_PROGRESS: "Đang xử lý", RUNNING: "Đang xử lý", PENDING: "Chờ xử lý",
    APPROVED: "Đã duyệt", SIGNED: "Đã ký", FAILED: "Thất bại", INFO_REQUESTED: "Cần bổ sung",
  };
  return labels[status.toUpperCase()] || status;
}

function formatMinutes(minutes: number) {
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} giờ ${rest} phút` : `${hours} giờ`;
}

function actionLabel(action: SignRequestAvailableAction) {
  const labels: Partial<Record<SignRequestAvailableAction, string>> = {
    EDIT_DRAFT: "Sửa cấu hình",
    PLACE_FIELDS: "Đặt vị trí ký",
    SEND: "Kiểm tra và gửi",
    APPROVE: "Phê duyệt",
    INTERNAL_SIGN: "Ký điện tử",
    USB_TOKEN_SIGN: "Ký USB Token",
    RETRY_ARTIFACT: "Tạo lại bản hoàn tất",
    REMIND: "Nhắc việc",
  };
  return labels[action] || action;
}
function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b pb-3">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}
function CurrentStepCard({
  execution,
}: {
  execution: RuntimeExecutionView | null;
}) {
  const activeSteps = execution?.steps.filter(step => step.status === "ACTIVE") ?? [];
  return (
    <Card className="min-w-0 divide-y divide-blue-100 border-blue-100 bg-blue-50/60 px-4 shadow-sm">
      {activeSteps.length ? activeSteps.map(step => {
        const actors = step.participants.filter(person => person.task_status === "ACTIVE");
        return (
          <section key={step.id} aria-label={step.name} className="py-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-blue-700">
              <GitBranch size={17} />Bước đang xử lý · {step.order}
            </div>
            <p className="mt-2 font-semibold text-slate-900 [overflow-wrap:anywhere]">{step.name}</p>
            <p className="mt-1 text-sm text-slate-600">{runtimeStepLabel[step.step_type]}</p>
            {actors.length > 0 && <p className="mt-2 border-t border-blue-100 pt-2 text-sm [overflow-wrap:anywhere]">
              {actors.map(actor => actor.name).join(", ")}
            </p>}
          </section>
        );
      }) : <div className="py-4">
        <p className="text-sm font-semibold text-blue-700">Quy trình xử lý</p>
        <p className="mt-2 text-sm text-slate-600">{execution ? runLabel(execution.runtime_status) : "Chưa có bước đang xử lý."}</p>
      </div>}
    </Card>
  );
}
function ParticipantCard({
  execution,
  signers,
}: {
  execution: RuntimeExecutionView | null;
  signers: Signer[];
}) {
  const participants =
    execution?.steps.flatMap((step) =>
      step.participants.map((participant) => ({ ...participant, step })),
    ) || [];
  return (
    <Card className="min-w-0 shadow-sm">
      <CardHeader className="p-4">
        <CardTitle className="flex items-center gap-2 text-base">
          <UsersRound className="h-5 w-5" />
          Người tham gia ({participants.length || signers.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="divide-y divide-slate-100 px-4 pb-3">
        {!participants.length && !signers.length && <p className="text-sm text-slate-500">Chưa có người tham gia.</p>}
        {participants.length
          ? participants.map(({ step, ...participant }) => (
              <div
                key={participant.id}
                className="flex min-w-0 items-start gap-3 py-3"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700">
                  <UserRound className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {participant.name}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {participant.email ||
                      participant.organization ||
                      participant.role_label ||
                      "Không có email"}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {runtimeStepLabel[step.step_type]} ·{" "}
                    {participant.task_status ? runLabel(participant.task_status) : "Chưa có tác vụ"}
                  </p>
                </div>
              </div>
            ))
          : signers.map((signer) => (
              <div key={signer.id} className="py-3 [overflow-wrap:anywhere]">
                <p className="text-sm font-semibold">{signer.name}</p>
                <p className="text-xs text-slate-500">{signer.email}</p>
              </div>
            ))}
      </CardContent>
    </Card>
  );
}

function ExternalSignerAccessCard({
  signers,
  canManage,
  copyPendingId,
  resendPendingId,
  onCopy,
  onResend,
}: {
  signers: Signer[];
  canManage: boolean;
  copyPendingId?: number;
  resendPendingId?: number;
  onCopy: (signerId: number) => void;
  onResend: (signerId: number) => void;
}) {
  const externalSigners = signers.filter((signer) => !signer.is_internal);
  if (!externalSigners.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Mail className="h-5 w-5" />
          Link ký bên ngoài
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {externalSigners.map((signer) => {
          const active =
            signer.status === "pending" || signer.status === "otp_sent";
          const statusLabel =
            signer.status === "signed" || signer.status === "completed"
              ? "Đã ký"
              : active
                ? "Đang chờ ký"
                : "Chưa tới lượt";
          return (
            <div key={signer.id} className="rounded-lg border p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {signer.name}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {signer.email}
                  </p>
                </div>
                <Badge variant="outline">{statusLabel}</Badge>
              </div>
              {active && canManage ? (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onCopy(signer.id)}
                    disabled={
                      copyPendingId === signer.id ||
                      resendPendingId === signer.id
                    }
                  >
                    <Copy className="mr-2 h-4 w-4" />
                    {copyPendingId === signer.id ? "Đang lấy..." : "Copy link"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onResend(signer.id)}
                    disabled={
                      copyPendingId === signer.id ||
                      resendPendingId === signer.id
                    }
                  >
                    <Mail className="mr-2 h-4 w-4" />
                    {resendPendingId === signer.id
                      ? "Đang gửi..."
                      : "Gửi lại email"}
                  </Button>
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  {active
                    ? "Bạn không có quyền chia sẻ link ký."
                    : "Link chỉ khả dụng khi workflow đã tới lượt người này."}
                </p>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
function RuntimeTimeline({
  execution,
}: {
  execution: RuntimeExecutionView | null;
}) {
  if (!execution)
    return (
      <Card>
        <CardContent className="p-8 text-center text-slate-500">
          Chưa có dữ liệu quy trình.
        </CardContent>
      </Card>
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Quy trình xử lý · Lần #{execution.run_number}</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-4">
          {execution.steps.map((step, index) => (
            <li
              key={step.id}
              className="relative grid gap-3 pl-12 before:absolute before:left-[19px] before:top-10 before:h-[calc(100%+8px)] before:w-px before:bg-slate-200 last:before:hidden"
            >
              <span
                className={`absolute left-0 top-0 flex h-10 w-10 items-center justify-center rounded-full border ${taskTone[step.status] || taskTone.PENDING}`}
              >
                {step.status === "COMPLETED" ? (
                  <Check className="h-5 w-5" />
                ) : step.status === "REJECTED" ? (
                  <XCircle className="h-5 w-5" />
                ) : (
                  <Circle className="h-4 w-4" />
                )}
              </span>
              <div
                className={`rounded-xl border p-4 ${step.status === "ACTIVE" ? "border-blue-300 bg-blue-50/50" : "bg-white"}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500">
                      Bước {index + 1} · {runtimeStepLabel[step.step_type]}
                    </p>
                    <h3 className="mt-1 font-semibold">{step.name}</h3>
                  </div>
                  <Badge variant="outline">{step.status}</Badge>
                </div>
                <div className="mt-4 grid gap-2 md:grid-cols-2">
                  {step.participants.map((participant) => (
                    <div
                      key={participant.id}
                      className="rounded-lg border bg-white p-3"
                    >
                      <p className="text-sm font-medium">{participant.name}</p>
                      <p className="text-xs text-slate-500">
                        {participant.email ||
                          participant.organization ||
                          participant.role_label}
                      </p>
                      <p className="mt-2 text-xs font-medium text-blue-700">
                        Trạng thái: {participant.task_status ? runLabel(participant.task_status) : "Chưa có tác vụ"}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
