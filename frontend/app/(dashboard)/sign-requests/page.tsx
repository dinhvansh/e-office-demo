"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  FilePenLine,
  FileText,
  MoreVertical,
  PenTool,
  Plus,
  RefreshCw,
  Search,
  Send,
  Signature,
  Trash2,
  UserRoundCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { DashboardHeaderPortal as PageHeader } from "@/components/ui/dashboard-header-portal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AsyncErrorState } from "@/components/ui/async-state";
import type {
  RuntimeExecutionSummary,
  SignRequestAvailableAction,
  WorkflowProfile,
} from "@/lib/sign-request-runtime";
import { runtimeStepLabel } from "@/lib/sign-request-runtime";

type SignRequestListItem = {
  id: number;
  status: string;
  flow_state?: string;
  created_at: string;
  document: {
    id: number;
    title: string | null;
    original_file_name: string;
    document_number: string | null;
    document_type: string | null;
    owner: { id: number; full_name: string | null; email: string };
  };
  workflow_profile: WorkflowProfile;
  execution_summary: RuntimeExecutionSummary | null;
  available_actions: SignRequestAvailableAction[];
  progress: {
    total: number;
    signed: number;
    rejected: number;
    pending: number;
    percentage: number;
    kind?: "approval" | "signing";
  };
};

type ListResponse = {
  sign_requests: SignRequestListItem[];
  summary: {
    total: number;
    draft: number;
    active: number;
    completed: number;
    artifact_failed: number;
    awaiting_me: number;
  };
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
};

const statusMeta: Record<string, { label: string; className: string }> = {
  draft: { label: "Bản nháp", className: "bg-slate-100 text-slate-700" },
  pending_approval: {
    label: "Chờ phê duyệt",
    className: "bg-amber-100 text-amber-800",
  },
  pending: { label: "Chờ ký", className: "bg-blue-100 text-blue-800" },
  pending_signature: {
    label: "Chờ ký",
    className: "bg-blue-100 text-blue-800",
  },
  in_progress: { label: "Đang xử lý", className: "bg-blue-100 text-blue-800" },
  generating_artifact: {
    label: "Đang tạo bản hoàn tất",
    className: "bg-violet-100 text-violet-800",
  },
  artifact_failed: {
    label: "Lỗi bản hoàn tất",
    className: "bg-red-100 text-red-800",
  },
  completed: {
    label: "Hoàn tất",
    className: "bg-emerald-100 text-emerald-800",
  },
  rejected: { label: "Bị từ chối", className: "bg-red-100 text-red-800" },
  cancelled: { label: "Đã hủy", className: "bg-slate-200 text-slate-700" },
};

function ProgressBar({ request }: { request: SignRequestListItem }) {
  const execution = request.execution_summary;
  const total = execution?.total_tasks || request.progress.total;
  const completed = execution?.completed_tasks ?? request.progress.signed;
  const percentage = total
    ? Math.round((completed / total) * 100)
    : request.status === "completed"
      ? 100
      : 0;
  return (
    <div className="min-w-[150px]">
      <div className="mb-1 flex justify-between text-xs text-slate-500">
        <span>
          {completed}/{total || 0} việc
        </span>
        <span>{percentage}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-blue-600 transition-all"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

function runtimeStepFallback(request: SignRequestListItem) {
  const runtimeStatus =
    request.execution_summary?.runtime_status?.toUpperCase();
  if (request.status === "completed" || runtimeStatus === "COMPLETED")
    return "Đã hoàn tất quy trình";
  if (request.status === "rejected" || runtimeStatus === "REJECTED")
    return "Quy trình đã bị từ chối";
  if (request.status === "cancelled" || runtimeStatus === "CANCELLED")
    return "Quy trình đã hủy";
  if (request.status === "generating_artifact") return "Đang tạo bản hoàn tất";
  if (request.execution_summary) return "Không có bước đang chờ";
  return request.status === "draft"
    ? "Chưa gửi yêu cầu"
    : "Chưa khởi tạo quy trình";
}

export default function SignRequestsPage() {
  const { fetchJson } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [stepType, setStepType] = useState("all");
  const [documentTypeId, setDocumentTypeId] = useState("all");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [cancelTarget, setCancelTarget] = useState<SignRequestListItem | null>(
    null,
  );
  const [cancelReason, setCancelReason] = useState("");

  const query = useQuery({
    queryKey: [
      "my-sign-requests-v2",
      filter,
      page,
      limit,
      search,
      stepType,
      documentTypeId,
      createdFrom,
      createdTo,
    ],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (filter !== "all") params.set("status", filter);
      if (search.trim()) params.set("search", search.trim());
      if (stepType !== "all") params.set("step_type", stepType);
      if (documentTypeId !== "all")
        params.set("document_type_id", documentTypeId);
      if (createdFrom)
        params.set(
          "created_from",
          new Date(`${createdFrom}T00:00:00`).toISOString(),
        );
      if (createdTo)
        params.set(
          "created_to",
          new Date(`${createdTo}T23:59:59.999`).toISOString(),
        );
      return fetchJson<ListResponse>(`/sign-requests/my-requests?${params}`);
    },
  });
  const documentTypes = useQuery({
    queryKey: ["document-types", "sign-request-dashboard-filter"],
    queryFn: () =>
      fetchJson<Array<{ id: number; name: string; is_active: boolean }>>(
        "/document-types?purpose=sign_request",
      ),
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["my-sign-requests-v2"] });
  const cancel = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      fetchJson(`/sign-requests/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    onSuccess: async () => {
      setCancelTarget(null);
      setCancelReason("");
      await refresh();
      toast.success("Đã hủy yêu cầu");
    },
    onError: (error: Error) =>
      toast.error(error.message || "Không thể hủy yêu cầu"),
  });
  const remove = useMutation({
    mutationFn: (id: number) =>
      fetchJson(`/sign-requests/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await refresh();
      toast.success("Đã cập nhật yêu cầu");
    },
    onError: (error: Error) =>
      toast.error(error.message || "Không thể cập nhật yêu cầu"),
  });
  const remind = useMutation({
    mutationFn: (id: number) =>
      fetchJson(`/sign-requests/${id}/remind`, { method: "POST" }),
    onSuccess: () => toast.success("Đã gửi nhắc việc"),
    onError: (error: Error) =>
      toast.error(error.message || "Không thể gửi nhắc việc"),
  });
  const retryArtifact = useMutation({
    mutationFn: (id: number) =>
      fetchJson(`/sign-requests/${id}/retry-artifact`, { method: "POST" }),
    onSuccess: async () => {
      await refresh();
      toast.success("Đã yêu cầu tạo lại bản hoàn tất");
    },
    onError: (error: Error) =>
      toast.error(error.message || "Không thể tạo lại bản hoàn tất"),
  });

  const items = query.data?.sign_requests || [];
  const summary = query.data?.summary || {
    total: 0,
    draft: 0,
    active: 0,
    completed: 0,
    artifact_failed: 0,
    awaiting_me: 0,
  };

  function runAction(
    request: SignRequestListItem,
    action: SignRequestAvailableAction,
  ) {
    if (action === "VIEW") router.push(`/sign-requests/${request.id}`);
    else if (action === "EDIT_DRAFT")
      router.push(`/sign-requests/create?signRequestId=${request.id}`);
    else if (action === "PLACE_FIELDS")
      router.push(`/sign-requests/${request.id}/editor`);
    else if (action === "INTERNAL_SIGN" || action === "USB_TOKEN_SIGN")
      router.push(`/sign-requests/${request.id}/internal-sign`);
    else if (action === "APPROVE" || action === "REJECT")
      router.push("/approvals?filter=pending");
    else if (action === "CANCEL") setCancelTarget(request);
    else if (action === "DELETE_DRAFT" || action === "ARCHIVE")
      remove.mutate(request.id);
    else if (action === "REMIND") remind.mutate(request.id);
    else if (action === "RETRY_ARTIFACT") retryArtifact.mutate(request.id);
    else if (action === "SEND")
      router.push(
        `/sign-requests/create?signRequestId=${request.id}&step=review`,
      );
  }

  const kpis = [
    {
      label: "Tổng yêu cầu",
      value: summary.total,
      icon: FileText,
      tone: "bg-blue-50 text-blue-700",
    },
    {
      label: "Bản nháp",
      value: summary.draft,
      icon: FilePenLine,
      tone: "bg-slate-100 text-slate-700",
    },
    {
      label: "Chờ tôi xử lý",
      value: summary.awaiting_me,
      icon: UserRoundCheck,
      tone: "bg-amber-50 text-amber-700",
    },
    {
      label: "Đang xử lý",
      value: summary.active,
      icon: Clock3,
      tone: "bg-indigo-50 text-indigo-700",
    },
    {
      label: "Hoàn tất",
      value: summary.completed,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-700",
    },
    {
      label: "Lỗi bản hoàn tất",
      value: summary.artifact_failed,
      icon: AlertTriangle,
      tone: "bg-red-50 text-red-700",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <PageHeader
          icon={PenTool}
          title="Trình ký"
          description="Theo dõi tiến độ phê duyệt, ký và trạng thái tài liệu"
          iconColor="text-blue-600"
        />
        <Button
          onClick={() => router.push("/sign-requests/create")}
          className="bg-blue-600 hover:bg-blue-700"
        >
          <Plus className="mr-2 h-4 w-4" />
          Tạo trình ký
        </Button>
      </div>

      <section
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6"
        aria-label="Tổng quan trình ký"
      >
        {kpis.map(({ label, value, icon: Icon, tone }) => (
          <article
            key={label}
            className="rounded-xl border bg-white p-4 shadow-sm"
          >
            <div className={`mb-3 inline-flex rounded-lg p-2 ${tone}`}>
              <Icon className="h-4 w-4" />
            </div>
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
          </article>
        ))}
      </section>

      <section className="rounded-xl border bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {[
              ["all", "Tất cả"],
              ["draft", "Bản nháp"],
              ["pending", "Đang xử lý"],
              ["completed", "Hoàn tất"],
              ["artifact_failed", "Lỗi bản hoàn tất"],
            ].map(([value, label]) => (
              <button
                key={value}
                onClick={() => {
                  setFilter(value);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-2 text-sm font-medium ${filter === value ? "bg-blue-600 text-white" : "bg-slate-50 text-slate-600 hover:bg-slate-100"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative w-full lg:w-80">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Tìm tên hoặc mã tài liệu"
              className="pl-9"
            />
          </div>
        </div>
        <div className="grid gap-3 border-b bg-slate-50/60 p-4 sm:grid-cols-2 xl:grid-cols-4">
          <Select
            value={stepType}
            onValueChange={(value) => {
              setStepType(value);
              setPage(1);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Loại bước hiện tại" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Mọi loại bước</SelectItem>
              <SelectItem value="APPROVAL">Phê duyệt</SelectItem>
              <SelectItem value="INTERNAL_ELECTRONIC_SIGN">
                Ký điện tử
              </SelectItem>
              <SelectItem value="USB_TOKEN_SIGN">Ký USB Token</SelectItem>
              <SelectItem value="EXTERNAL_SIGN">Ký ngoài hệ thống</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={documentTypeId}
            onValueChange={(value) => {
              setDocumentTypeId(value);
              setPage(1);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Loại văn bản" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Mọi loại văn bản</SelectItem>
              {(documentTypes.data || [])
                .filter((item) => item.is_active)
                .map((item) => (
                  <SelectItem key={item.id} value={String(item.id)}>
                    {item.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <DatePicker
            aria-label="Tạo từ ngày"
            value={createdFrom}
            placeholder="Tạo từ ngày"
            onChange={(value) => {
              setCreatedFrom(value);
              setPage(1);
            }}
          />
          <DatePicker
            aria-label="Tạo đến ngày"
            min={createdFrom || undefined}
            value={createdTo}
            placeholder="Tạo đến ngày"
            onChange={(value) => {
              setCreatedTo(value);
              setPage(1);
            }}
          />
        </div>

        {query.isError ? (
          <div className="p-6">
            <AsyncErrorState
              message="Không thể tải danh sách trình ký"
              onRetry={() => query.refetch()}
            />
          </div>
        ) : query.isLoading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Đang tải danh sách…
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="mx-auto mb-3 h-10 w-10 text-slate-300" />
            <h2 className="font-semibold">Không có yêu cầu phù hợp</h2>
            <p className="mt-1 text-sm text-slate-500">
              Thử đổi bộ lọc hoặc tạo trình ký mới.
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Tài liệu</th>
                    <th className="px-4 py-3">Bước hiện tại</th>
                    <th className="px-4 py-3">Người xử lý</th>
                    <th className="px-4 py-3">Tiến độ</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {items.map((request) => {
                    const meta = statusMeta[request.status] || {
                      label: request.status,
                      className: "bg-slate-100 text-slate-700",
                    };
                    const step = request.execution_summary?.current_step;
                    return (
                      <tr key={request.id} className="hover:bg-slate-50">
                        <td className="px-4 py-4">
                          <button
                            onClick={() =>
                              router.push(`/sign-requests/${request.id}`)
                            }
                            className="text-left"
                          >
                            <span className="block max-w-[280px] truncate font-semibold text-slate-900">
                              {request.document.title ||
                                request.document.original_file_name}
                            </span>
                            <span className="mt-1 block text-xs text-slate-500">
                              {request.document.document_number ||
                                `#${request.id}`}{" "}
                              ·{" "}
                              {request.document.document_type ||
                                "Chưa phân loại"}
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-4">
                          {step ? (
                            <>
                              <span className="font-medium">
                                {step.order}. {step.name}
                              </span>
                              <span className="mt-1 block text-xs text-slate-500">
                                {runtimeStepLabel[step.step_type]}
                              </span>
                            </>
                          ) : (
                            <span className={request.status === "completed" ? "font-medium text-emerald-700" : "text-slate-500"}>
                              {runtimeStepFallback(request)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <div className="max-w-[180px]">
                            {request.execution_summary?.active_actors.length ? (
                              request.execution_summary.active_actors.map(
                                (actor) => (
                                  <div
                                    key={actor.participant_id}
                                    className="truncate"
                                  >
                                    <span className="font-medium">
                                      {actor.name}
                                    </span>
                                    <span className="block text-xs text-slate-500">
                                      {actor.email}
                                    </span>
                                  </div>
                                ),
                              )
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <ProgressBar request={request} />
                        </td>
                        <td className="px-4 py-4">
                          <Badge className={meta.className}>{meta.label}</Badge>
                        </td>
                        <td className="px-4 py-4 text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => runAction(request, "VIEW")}
                            >
                              <Eye className="mr-1 h-4 w-4" />
                              Xem
                            </Button>
                            <ActionMenu
                              request={request}
                              runAction={runAction}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="space-y-3 p-3 md:hidden">
              {items.map((request) => {
                const meta = statusMeta[request.status] || {
                  label: request.status,
                  className: "bg-slate-100 text-slate-700",
                };
                const step = request.execution_summary?.current_step;
                return (
                  <article key={request.id} className="rounded-xl border p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate font-semibold">
                          {request.document.title ||
                            request.document.original_file_name}
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                          {request.document.document_number || `#${request.id}`}
                        </p>
                      </div>
                      <Badge className={meta.className}>{meta.label}</Badge>
                    </div>
                    <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">
                      <p className="text-xs text-slate-500">Bước hiện tại</p>
                      <p className="mt-1 font-medium">
                        {step
                          ? `${step.order}. ${step.name}`
                          : runtimeStepFallback(request)}
                      </p>
                      {step && (
                        <p className="text-xs text-slate-500">
                          {runtimeStepLabel[step.step_type]}
                        </p>
                      )}
                    </div>
                    <div className="mt-4">
                      <ProgressBar request={request} />
                    </div>
                    <div className="mt-4 flex gap-2">
                      <Button
                        className="flex-1"
                        onClick={() => runAction(request, "VIEW")}
                      >
                        Xem chi tiết
                      </Button>
                      <ActionMenu request={request} runAction={runAction} />
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        <div className="flex flex-col gap-3 border-t p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500">
            {query.data?.pagination.total || 0} yêu cầu · Trang{" "}
            {query.data?.pagination.page || 1}/
            {Math.max(1, query.data?.pagination.totalPages || 1)}
          </p>
          <div className="flex items-center gap-2">
            <Select
              value={String(limit)}
              onValueChange={(value) => {
                setLimit(Number(value));
                setPage(1);
              }}
            >
              <SelectTrigger className="w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 20, 50].map((value) => (
                  <SelectItem key={value} value={String(value)}>
                    {value}/trang
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              disabled={!query.data?.pagination.hasPrev}
              onClick={() => setPage((value) => value - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              disabled={!query.data?.pagination.hasNext}
              onClick={() => setPage((value) => value + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </section>

      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setCancelTarget(null);
            setCancelReason("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hủy luồng trình ký?</DialogTitle>
            <DialogDescription>
              Runtime đang hoạt động sẽ bị hủy; lịch sử đã phát sinh vẫn được
              giữ.
            </DialogDescription>
          </DialogHeader>
          <textarea
            value={cancelReason}
            onChange={(event) => setCancelReason(event.target.value)}
            placeholder="Nhập lý do hủy"
            rows={4}
            className="w-full rounded-md border p-3 text-sm"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              Quay lại
            </Button>
            <Button
              variant="destructive"
              disabled={!cancelReason.trim() || cancel.isPending}
              onClick={() =>
                cancelTarget &&
                cancel.mutate({
                  id: cancelTarget.id,
                  reason: cancelReason.trim(),
                })
              }
            >
              Hủy luồng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ActionMenu({
  request,
  runAction,
}: {
  request: SignRequestListItem;
  runAction: (
    request: SignRequestListItem,
    action: SignRequestAvailableAction,
  ) => void;
}) {
  const actions = request.available_actions.filter(
    (action) => action !== "VIEW",
  );
  if (!actions.length) return null;
  const labels: Partial<
    Record<SignRequestAvailableAction, { label: string; icon: typeof Eye }>
  > = {
    EDIT_DRAFT: { label: "Sửa cấu hình", icon: FilePenLine },
    PLACE_FIELDS: { label: "Đặt vị trí ký", icon: Signature },
    SEND: { label: "Kiểm tra và gửi", icon: Send },
    DELETE_DRAFT: { label: "Xóa bản nháp", icon: Trash2 },
    CANCEL: { label: "Hủy luồng", icon: XCircle },
    ARCHIVE: { label: "Lưu trữ", icon: Archive },
    REMIND: { label: "Gửi nhắc việc", icon: RefreshCw },
    APPROVE: { label: "Mở phê duyệt", icon: CheckCircle2 },
    REJECT: { label: "Mở phê duyệt", icon: XCircle },
    INTERNAL_SIGN: { label: "Ký điện tử", icon: Signature },
    USB_TOKEN_SIGN: { label: "Ký bằng USB Token", icon: Signature },
    RETRY_ARTIFACT: { label: "Tạo lại bản hoàn tất", icon: RefreshCw },
  };
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Thao tác khác">
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((action, index) => {
          const item = labels[action];
          if (!item) return null;
          const Icon = item.icon;
          const destructive = action === "DELETE_DRAFT" || action === "CANCEL";
          return (
            <div key={action}>
              {index > 0 && destructive ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem
                onClick={() => runAction(request, action)}
                className={destructive ? "text-red-600" : ""}
              >
                <Icon className="mr-2 h-4 w-4" />
                {item.label}
              </DropdownMenuItem>
            </div>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
