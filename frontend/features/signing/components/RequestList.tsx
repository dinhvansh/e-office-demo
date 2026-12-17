import { RowTitleLink } from "@/components/ui/row-title-link";
import { rowNavigation } from "@/lib/row-navigation";
import { useRef } from "react";
import { Archive, CheckCircle2, Eye, FilePenLine, FileText, MoreVertical, RefreshCw, Send, Signature, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { runtimeStepLabel, type SignRequestAvailableAction } from "@/lib/sign-request-runtime";
import type { SignRequestListItem } from "../model/requestList";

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
    label: "Lỗi xuất PDF",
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
  const completed = execution?.total_tasks ? execution.completed_tasks : request.progress.signed;
  if (!total) return <span className="text-xs text-slate-500">{request.status === "completed" ? "Hoàn tất" : "Chưa có tác vụ"}</span>;
  const percentage = Math.min(100, Math.round((completed / total) * 100));
  return (
    <div className="min-w-0">
      <div className="mb-1 flex justify-between text-xs text-slate-500">
        <span>
          {completed}/{total || 0} việc
        </span>
        <span>{percentage}%</span>
      </div>
      <div role="progressbar" aria-label="Tiến độ xử lý" aria-valuenow={percentage} className="h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className={request.status === "completed" ? "h-full rounded-full bg-emerald-500" : "h-full rounded-full bg-blue-600"}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

function runtimeStepFallback(request: SignRequestListItem) {
  if (request.status === "artifact_failed") return "Chưa tạo được tệp PDF";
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

type RunAction = (request: SignRequestListItem, action: SignRequestAvailableAction, opener?: HTMLButtonElement | null) => void;

function ActionMenu({ request, runAction, busy }: { request: SignRequestListItem; runAction: RunAction; busy: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const openingDialog = useRef(false);
  const allowed = request.available_actions ?? [];
  const actions = allowed.filter(action => action !== "VIEW" && action !== "RETRY_ARTIFACT"
    && !(action === "REJECT" && allowed.includes("APPROVE"))
    && !(action === "DELETE_DRAFT" && allowed.includes("ARCHIVE")));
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
  };
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button ref={trigger} variant="outline" size="icon" disabled={busy} aria-label="Thao tác khác">
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onCloseAutoFocus={event => {
        if (openingDialog.current) event.preventDefault();
        openingDialog.current = false;
      }}>
        {actions.map((action, index) => {
          const item = labels[action];
          if (!item) return null;
          const Icon = item.icon;
          const destructive = action === "DELETE_DRAFT" || action === "CANCEL";
          return (
            <div key={action}>
              {index > 0 && destructive ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem
                onSelect={() => {
                  openingDialog.current = destructive || action === "ARCHIVE";
                  runAction(request, action, trigger.current);
                }}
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
export function RequestList({ items, runAction, busy }: { items: SignRequestListItem[]; runAction: RunAction; busy: boolean }) {
  return (
    <table aria-label="Danh sách trình ký" className="block w-full table-fixed text-left text-sm lg:table">
      <thead className="hidden border-y border-slate-100 bg-slate-50 text-xs text-slate-500 lg:table-header-group">
        <tr>
          <th className="px-4 py-3 font-medium">Tài liệu</th>
          <th className="w-[20%] px-2 py-3 font-medium">Bước hiện tại</th>
          <th className="w-[18%] px-2 py-3 font-medium">Người xử lý</th>
          <th className="w-[17%] px-2 py-3 font-medium">Tiến độ</th>
          <th className="w-36 px-4 py-3 text-right font-medium">Thao tác</th>
        </tr>
      </thead>
      <tbody className="block divide-y divide-slate-100 lg:table-row-group">
        {items.map(request => {
          const step = request.execution_summary?.current_step;
          const actors = request.execution_summary?.active_actors ?? [];
          const doc = request.document;
          const meta = statusMeta[request.status] ?? { label: request.status, className: "bg-slate-100 text-slate-700" };
          const Icon = request.status === "draft" ? FilePenLine : FileText;
          const allowed = request.available_actions ?? [];
          const primary = allowed.find(action => action === "INTERNAL_SIGN" || action === "USB_TOKEN_SIGN")
            ?? (allowed.includes("EDIT_DRAFT") ? "EDIT_DRAFT" : undefined);
          return (
            <tr key={request.id} {...rowNavigation(() => runAction(request, "VIEW"))}
              className="grid cursor-pointer focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 [overflow-wrap:anywhere] hover:bg-blue-50/30 sm:p-4 lg:table-row">
              <td className="col-span-2 min-w-0 lg:px-4 lg:py-4">
                <div className="flex w-full items-start gap-2.5 text-left">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600"><Icon size={20} /></span>
                  <span className="min-w-0">
                    <RowTitleLink href={`/sign-requests/${request.id}`} title={doc.title || doc.original_file_name || "#" + request.id} />
                    <span className="mt-1 block text-xs text-slate-500">{[doc.document_number || '#' + request.id, doc.document_type].filter(Boolean).join(" · ")}</span>
                  </span>
                </div>
              </td>
              <td className="min-w-0 lg:px-2 lg:py-3">
                <Badge variant="outline" className={meta.className + " border-transparent font-medium"}>{meta.label}</Badge>
                <p className="mt-1 text-xs text-slate-600">
                  {step ? step.order + ". " + step.name : runtimeStepFallback(request)}
                </p>
                {allowed.includes("RETRY_ARTIFACT") && (
                  <Button size="sm" variant="outline" disabled={busy} className="mt-2 gap-1.5"
                    onClick={() => runAction(request, "RETRY_ARTIFACT")}>
                    <RefreshCw size={14} />Thử lại
                  </Button>
                )}
                {step && runtimeStepLabel[step.step_type] !== step.name && (
                  <p className="text-xs text-slate-500">{runtimeStepLabel[step.step_type]}</p>
                )}
              </td>
              <td className="min-w-0 max-lg:max-w-[42vw] lg:px-2 lg:py-3">
                {actors.length ? <div className="space-y-1">
                  <span className="text-xs text-slate-500 lg:sr-only">Người xử lý</span>
                  {actors.map(actor => (
                    <div key={actor.participant_id}>
                      <p className="text-sm font-medium">{actor.name || actor.email}</p>
                      {actor.name && actor.email && <p className="hidden truncate text-xs text-slate-500 lg:block" title={actor.email}>{actor.email}</p>}
                    </div>
                  ))}
                </div> : <span className="hidden text-slate-400 lg:inline">—</span>}
              </td>
              <td className="min-w-0 lg:px-2 lg:py-3">
                <ProgressBar request={request} />
              </td>
              <td className="lg:px-3 lg:py-3">
                <div className="flex items-center justify-end gap-1.5">
                  {primary && <Button size="sm"
                    className="h-10 min-w-16 px-2 lg:h-9" onClick={() => runAction(request, primary)}>
                    {primary === "EDIT_DRAFT" ? "Sửa" : "Ký ngay"}
                  </Button>}
                  <ActionMenu request={request} runAction={runAction} busy={busy} />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
