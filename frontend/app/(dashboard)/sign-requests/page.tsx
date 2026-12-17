"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, XCircle, CheckCircle2, ChevronLeft, ChevronRight, Clock3, FilePenLine, FileText, PenTool, Plus, RotateCcw, Search, SlidersHorizontal, UserRoundCheck } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useRequestList } from "@/features/signing/hooks/useRequestList";
import { RequestList } from "@/features/signing/components/RequestList";
import type { SignRequestListItem } from "@/features/signing/model/requestList";
import type { SignRequestAvailableAction } from "@/lib/sign-request-runtime";
import { Textarea } from "@/components/ui/textarea";
import { DashboardHeaderPortal as PageHeader } from "@/components/ui/dashboard-header-portal";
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
import { AsyncErrorState } from "@/components/ui/async-state";

export default function SignRequestsPage() {
  const { tenant, user } = useAuth();
  return <RequestWorkspace key={tenant?.id + "/" + user?.id} />;
}

function RequestWorkspace() {
  const router = useRouter();
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [stepType, setStepType] = useState("all");
  const [documentTypeId, setDocumentTypeId] = useState("all");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const opener = useRef<HTMLButtonElement | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [target, setTarget] = useState<{ request: SignRequestListItem; action: "CANCEL" | "DELETE_DRAFT" | "ARCHIVE" } | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const { query, documentTypes, cancel, remove, remind, retryArtifact } = useRequestList({
    filter, page, limit, search, stepType, documentTypeId, createdFrom, createdTo,
  });
  const busy = cancel.isPending || remove.isPending || remind.isPending || retryArtifact.isPending;
  const dismiss = () => {
    setTarget(null);
    setCancelReason("");
  };
  const confirmAction = () => {
    if (!target || busy) return;
    const id = target.request.id;
    const onSuccess = () => {
      dismiss();
      if (page > 1 && items.length === 1 && (target.action !== "CANCEL" || filter === "pending")) setPage(page - 1);
    };
    if (target.action === "CANCEL") {
      if (cancelReason.trim()) cancel.mutate({ id, reason: cancelReason.trim() }, { onSuccess });
    } else remove.mutate(id, { onSuccess });
  };
  const extraFilters = [stepType !== "all", documentTypeId !== "all", createdFrom, createdTo].filter(Boolean).length;
  const reset = () => {
    setFilter("all");
    setSearch("");
    setStepType("all");
    setDocumentTypeId("all");
    setCreatedFrom("");
    setCreatedTo("");
    setPage(1);
  };

  const items = query.data?.sign_requests || [];
  const summary = query.data?.summary || {
    total: 0,
    draft: 0,
    active: 0,
    completed: 0,
    artifact_failed: 0,
    rejected: 0,
    awaiting_me: 0,
  };

  function runAction(
    request: SignRequestListItem,
    action: SignRequestAvailableAction,
    trigger?: HTMLButtonElement | null,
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
    else if (action === "CANCEL" || action === "DELETE_DRAFT" || action === "ARCHIVE") {
      opener.current = trigger ?? null;
      setTarget({ request, action });
    }
    else if (action === "REMIND") remind.mutate(request.id);
    else if (action === "RETRY_ARTIFACT") retryArtifact.mutate(request.id, {
      onSuccess: () => {
        if (filter === "artifact_failed" && items.length === 1 && page > 1) setPage(page - 1);
      },
    });
    else if (action === "SEND")
      router.push(
        `/sign-requests/create?signRequestId=${request.id}&step=review`,
      );
  }

  const groups = [
    ["all", "Tất cả", summary.total, FileText, "text-blue-600"],
    ["draft", "Bản nháp", summary.draft, FilePenLine, "text-slate-600"],
    ["pending", "Đang xử lý", summary.active, Clock3, "text-amber-600"],
    ["completed", "Hoàn tất", summary.completed, CheckCircle2, "text-emerald-600"],
    ["rejected", "Bị từ chối", summary.rejected ?? "—", XCircle, "text-red-600"],
  ] as const;
  const confirmLabel = target?.action === "CANCEL" ? "Hủy luồng" : target?.action === "ARCHIVE" ? "Lưu trữ" : "Xóa bản nháp";
  return (
    <div className="min-w-0 space-y-3">
      <PageHeader icon={PenTool} title="Trình ký" description="Theo dõi yêu cầu đã tạo"
        actions={<div className="flex w-full items-center justify-between gap-2">
          <Button variant="ghost" className="h-10 gap-2 px-2 text-slate-700" onClick={() => router.push("/my-tasks?view=active")}>
            <UserRoundCheck size={16} />Chờ tôi xử lý
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700">{query.data?.summary?.awaiting_me ?? "—"}</span>
          </Button>
          <Button className="h-10 px-3" onClick={() => router.push("/sign-requests/create")}>
            <Plus className="mr-1.5 h-4 w-4" />Tạo trình ký
          </Button>
        </div>} />
      <section aria-label="Tổng quan trình ký" className="grid min-w-0 grid-cols-3 gap-2 sm:grid-cols-5 xl:gap-3">
        {groups.map(([value, label, count, Icon, tone]) => (
          <button type="button" key={value} aria-pressed={filter === value}
            className={"flex min-w-0 flex-col items-start justify-center gap-1 rounded-xl border px-2.5 py-2 text-left text-xs transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 xl:px-4 xl:py-3 " +
              (filter === value ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:border-blue-200") +
              (value === "rejected" ? " col-span-2 sm:col-span-1" : "")}
            onClick={() => { setFilter(value); setPage(1); }}>
            <span className="flex items-center gap-1.5"><Icon className={"hidden h-4 w-4 shrink-0 xl:block " + tone} />{label}</span>
            <strong className="text-lg tabular-nums sm:text-xl">{query.data?.summary && !query.isError ? count : "—"}</strong>
          </button>
        ))}
      </section>
      {summary.artifact_failed > 1 && filter !== "artifact_failed" && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertTriangle size={16} />
          <span>{summary.artifact_failed} tài liệu chưa xuất được PDF</span>
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => { reset(); setFilter("artifact_failed"); }}>Xem tài liệu lỗi</Button>
        </div>
      )}
      {filter === "artifact_failed" && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <strong>Lỗi xuất PDF</strong>
          <Button variant="outline" size="sm" onClick={reset}>Xem tất cả</Button>
        </div>
      )}
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-slate-100 p-3 sm:p-4">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input ref={searchInput} aria-label="Tìm trình ký" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}
              placeholder="Tìm tên hoặc mã tài liệu" className="h-10 rounded-lg pl-9" />
          </div>
          <Button variant="outline" aria-expanded={expanded} aria-controls="request-filters" className="h-10 gap-2 px-3"
            onClick={() => setExpanded(!expanded)}>
            <SlidersHorizontal size={16} />Bộ lọc{extraFilters ? " (" + extraFilters + ")" : ""}
          </Button>
          {(expanded || extraFilters || search || filter !== "all") ? (
            <Button variant="ghost" className="h-10 gap-1.5 px-2" onClick={reset} aria-label="Đặt lại">
              <RotateCcw size={16} /><span className="hidden sm:inline">Đặt lại</span>
            </Button>
          ) : null}
        </div>
        <div id="request-filters" className={expanded ? "grid min-w-0 grid-cols-1 gap-2 border-b p-3 sm:grid-cols-2 xl:grid-cols-4" : "hidden"}>
          <Select
            value={stepType}
            onValueChange={(value) => {
              setStepType(value);
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="Loại bước hiện tại" className="h-11 min-w-0 rounded-lg">
              <SelectValue placeholder="Loại bước hiện tại" />
            </SelectTrigger>
            <SelectContent collisionPadding={12} className="max-w-[calc(100vw-1.5rem)] rounded-xl [overflow-wrap:anywhere]">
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
            <SelectTrigger aria-label="Loại văn bản" className="h-11 min-w-0 rounded-lg">
              <SelectValue placeholder="Loại văn bản" />
            </SelectTrigger>
            <SelectContent collisionPadding={12} className="max-w-[calc(100vw-1.5rem)] rounded-xl [overflow-wrap:anywhere]">
              <SelectItem value="all">Mọi loại văn bản</SelectItem>
              {(documentTypes.data || [])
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
              if (createdTo && value > createdTo) setCreatedTo("");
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
          <RequestList items={items} runAction={runAction} busy={busy} />
        )}

        <div className="flex flex-col gap-3 border-t p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500">
            {query.data?.pagination?.total || 0} yêu cầu · Trang{" "}
            {query.data?.pagination?.page || 1}/
            {Math.max(1, query.data?.pagination?.totalPages || 1)}
          </p>
          <div className="flex items-center gap-2">
            <Select
              value={String(limit)}
              onValueChange={(value) => {
                setLimit(Number(value));
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Số dòng mỗi trang" className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent collisionPadding={12} className="max-w-[calc(100vw-1.5rem)] rounded-xl [overflow-wrap:anywhere]">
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
              aria-label="Trang trước" disabled={!query.data?.pagination?.hasPrev}
              onClick={() => setPage((value) => value - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Trang sau" disabled={!query.data?.pagination?.hasNext}
              onClick={() => setPage((value) => value + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </section>

      <Dialog open={Boolean(target)} onOpenChange={open => { if (!open && !busy) dismiss(); }}>
        <DialogContent className="max-w-lg" onCloseAutoFocus={event => {
          event.preventDefault();
          const button = opener.current;
          if (button?.isConnected && !button.disabled) button.focus();
          else searchInput.current?.focus();
          opener.current = null;
        }}>
          <DialogHeader className="pr-8">
            <DialogTitle>{confirmLabel}?</DialogTitle>
            <DialogDescription className="[overflow-wrap:anywhere]">
              <strong className="mb-2 block text-slate-900">{target?.request.document.title || target?.request.document.original_file_name}</strong>
              {target?.action === "CANCEL" ? "Các bước đang xử lý sẽ dừng lại. Lịch sử trước đó vẫn được giữ."
                : target?.action === "ARCHIVE" ? "Tài liệu sẽ được chuyển vào kho lưu trữ."
                  : "Tài liệu nháp và yêu cầu trình ký sẽ bị xóa. Bạn không thể hoàn tác thao tác này."}
            </DialogDescription>
          </DialogHeader>
          {target?.action === "CANCEL" && (
            <Textarea aria-label="Lý do hủy" value={cancelReason} onChange={event => setCancelReason(event.target.value)}
              placeholder="Nhập lý do hủy" rows={4} required disabled={busy} />
          )}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={dismiss}>Quay lại</Button>
            <Button variant={target?.action === "ARCHIVE" ? "default" : "destructive"}
              disabled={busy || (target?.action === "CANCEL" && !cancelReason.trim())} onClick={confirmAction}>
              {busy ? "Đang xử lý..." : confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
