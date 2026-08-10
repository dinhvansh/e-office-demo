"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import dayjs from "dayjs";
import { Activity, ArrowLeft, CheckCircle2, Download, Eye, FileDown, FileSearch, Paperclip, ShieldCheck, XCircle } from "lucide-react";

import { useAuth } from "@/components/providers/auth-provider";
import { AuditLogRecord, DocumentAuditSummary } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type AuditResponse = {
  logs: AuditLogRecord[];
  summary: DocumentAuditSummary;
};

const eventLabelMap: Record<string, string> = {
  "document.viewed": "Mở tài liệu",
  "document.downloaded": "Tải tài liệu",
  "document.signed_viewed": "Mở bản đã ký",
  "document.signed_downloaded": "Tải bản đã ký",
  "document.attachment_downloaded": "Tải file đính kèm",
  "artifact.generation_succeeded": "Hệ thống tạo Final PDF",
  "artifact.generation_failed": "Hệ thống không thể tạo Final PDF",
};

const eventIconMap: Record<string, typeof Eye> = {
  "document.viewed": Eye,
  "document.downloaded": Download,
  "document.signed_viewed": FileSearch,
  "document.signed_downloaded": FileDown,
  "document.attachment_downloaded": Paperclip,
};

Object.assign(eventLabelMap, {
  "workflow.approval.approved": "Đã phê duyệt tài liệu",
  "workflow.approval.rejected": "Đã từ chối tài liệu",
  "sign.internal_signed": "Đã ký điện tử",
  "sign.external_signed": "Người ký bên ngoài đã ký",
  "sign.external_rejected": "Người ký bên ngoài từ chối",
});

Object.assign(eventIconMap, {
  "workflow.approval.approved": CheckCircle2,
  "workflow.approval.rejected": XCircle,
  "sign.internal_signed": ShieldCheck,
  "sign.external_signed": ShieldCheck,
  "sign.external_rejected": XCircle,
});

const eventThemeMap: Record<string, { icon: string; box: string; border: string; badge: string }> = {
  "workflow.approval.approved": { icon: "text-emerald-700", box: "bg-emerald-100", border: "border-emerald-200", badge: "bg-emerald-50 text-emerald-700" },
  "workflow.approval.rejected": { icon: "text-red-700", box: "bg-red-100", border: "border-red-200", badge: "bg-red-50 text-red-700" },
  "sign.internal_signed": { icon: "text-violet-700", box: "bg-violet-100", border: "border-violet-200", badge: "bg-violet-50 text-violet-700" },
  "sign.external_signed": { icon: "text-blue-700", box: "bg-blue-100", border: "border-blue-200", badge: "bg-blue-50 text-blue-700" },
  "sign.external_rejected": { icon: "text-red-700", box: "bg-red-100", border: "border-red-200", badge: "bg-red-50 text-red-700" },
};

function browserLabel(ua?: string | null) {
  if (!ua || ua.trim().startsWith("{")) return null;
  if (ua.includes("Edg/")) return "Microsoft Edge";
  if (ua.includes("Chrome/")) return "Google Chrome";
  if (ua.includes("Firefox/")) return "Mozilla Firefox";
  if (ua.includes("Safari/")) return "Safari";
  return "Trình duyệt khác";
}

function actorLabel(log: AuditLogRecord) {
  const externalName = typeof log.metadata?.actor_name === "string" ? log.metadata.actor_name : null;
  const externalEmail = typeof log.metadata?.actor_email === "string" ? log.metadata.actor_email : null;
  return log.user?.full_name || log.user?.email || externalName || externalEmail || (log.user_id ? "Người dùng không xác định" : "Hệ thống");
}

const statCards = (summary?: DocumentAuditSummary, logs: AuditLogRecord[] = []) => [
  {
    key: "views",
    label: "Lượt mở",
    value: summary?.totalViews ?? 0,
    icon: Eye,
  },
  {
    key: "downloads",
    label: "Lượt tải",
    value: summary?.totalDownloads ?? 0,
    icon: Download,
  },
  {
    key: "signedViews",
    label: "Mở bản đã ký",
    value: summary?.totalSignedViews ?? 0,
    icon: FileSearch,
  },
  {
    key: "signedDownloads",
    label: "Tải bản đã ký",
    value: summary?.totalSignedDownloads ?? 0,
    icon: FileDown,
  },
  {
    key: "approved",
    label: "Lượt phê duyệt",
    value: logs.filter((log) => log.event === "workflow.approval.approved").length,
    icon: CheckCircle2,
  },
  {
    key: "rejected",
    label: "Lượt từ chối",
    value: logs.filter((log) => log.event === "workflow.approval.rejected").length,
    icon: XCircle,
  },
];

export default function AuditPage() {
  const { fetchJson } = useAuth();
  const router = useRouter();
  const params = useParams<{ documentId: string }>();
  const documentId = Number(params.documentId);
  const [showTechnicalLogs, setShowTechnicalLogs] = useState(false);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["audit", documentId],
    queryFn: async () => {
      return fetchJson<AuditResponse>(`/audit/${documentId}`);
    },
    enabled: Number.isFinite(documentId),
  });

  const technicalLogCount = (data?.logs || []).filter((log) => log.event?.startsWith("authz.")).length;
  const visibleLogs = (data?.logs || []).filter((log) => showTechnicalLogs || !log.event?.startsWith("authz."));

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-slate-900">Nhật ký tài liệu #{documentId}</h1>
        <p className="mt-1 text-sm text-slate-500">
          Theo dõi chi tiết ai đã mở, tải và tương tác với tài liệu này.
        </p>
        <Button variant="outline" onClick={() => router.push(`/documents/${documentId}/flow`)}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Quay lại flow
        </Button>
      </div>

      {isError && (
        <Card>
          <CardContent className="p-6 text-sm text-red-600">
            {error instanceof Error ? error.message : 'Không có quyền xem nhật ký tài liệu.'}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {statCards(data?.summary, data?.logs).map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.key} className="overflow-hidden border-slate-200 shadow-sm">
              <CardContent className="flex min-h-28 items-center gap-4 p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                  <Icon className="h-5 w-5 text-slate-700" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-500">{item.label}</p>
                  <p className="mt-1 text-3xl font-semibold leading-none tabular-nums text-slate-900">{item.value}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Thống kê theo người dùng</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-slate-500">Đang tải...</p>
          ) : data?.summary.viewers.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Người dùng</th>
                    <th className="px-3 py-2 text-left font-medium">Mở</th>
                    <th className="px-3 py-2 text-left font-medium">Tải</th>
                    <th className="px-3 py-2 text-left font-medium">Mở bản ký</th>
                    <th className="px-3 py-2 text-left font-medium">Tải bản ký</th>
                    <th className="px-3 py-2 text-left font-medium">Tải đính kèm</th>
                    <th className="px-3 py-2 text-left font-medium">Hoạt động cuối</th>
                  </tr>
                </thead>
                <tbody>
                  {data.summary.viewers.map((viewer, index) => (
                    <tr key={`${viewer.user_id ?? "anon"}-${index}`} className="border-b last:border-0">
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-900">
                          {viewer.full_name || viewer.email || "Người dùng không xác định"}
                        </div>
                        <div className="text-xs text-slate-500">{viewer.email || `user_id: ${viewer.user_id ?? "-"}`}</div>
                      </td>
                      <td className="px-3 py-3">{viewer.views}</td>
                      <td className="px-3 py-3">{viewer.downloads}</td>
                      <td className="px-3 py-3">{viewer.signedViews}</td>
                      <td className="px-3 py-3">{viewer.signedDownloads}</td>
                      <td className="px-3 py-3">{viewer.attachmentDownloads}</td>
                      <td className="px-3 py-3 text-slate-500">
                        {viewer.lastActivityAt ? dayjs(viewer.lastActivityAt).format("DD/MM/YYYY HH:mm:ss") : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Chưa có hoạt động xem/tải nào.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4 border-b bg-slate-50/60">
          <div>
            <CardTitle>Timeline chi tiết</CardTitle>
            <p className="mt-1 text-sm text-slate-500">Các mốc nghiệp vụ quan trọng theo thứ tự mới nhất.</p>
          </div>
          {technicalLogCount > 0 && <Button type="button" variant="outline" size="sm" onClick={() => setShowTechnicalLogs((value) => !value)}>
            <Activity className="mr-2 h-4 w-4" />
            {showTechnicalLogs ? "Ẩn log kỹ thuật" : `Log kỹ thuật (${technicalLogCount})`}
          </Button>}
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <p className="text-sm text-slate-500">Đang tải...</p>
          ) : visibleLogs.length ? (
            <div className="overflow-x-auto">
              <div className="grid min-w-[1100px] grid-cols-[165px_220px_190px_320px_180px] gap-4 border-b bg-slate-50 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <span>Thời gian</span><span>Hoạt động</span><span>Người thực hiện</span><span>Chi tiết</span><span>Thiết bị</span>
              </div>
              <div className="min-w-[1100px] divide-y divide-slate-100">
            {visibleLogs.map((log) => {
              const Icon = eventIconMap[log.event || ""] || ShieldCheck;
              const theme = eventThemeMap[log.event || ""] || { icon: "text-slate-700", box: "bg-slate-100", border: "border-slate-200", badge: "bg-slate-100 text-slate-600" };
              const browser = browserLabel(log.ua);
              const comment = typeof log.metadata?.comment === "string" ? log.metadata.comment : null;
              return (
                <div key={log.id} className="grid grid-cols-[165px_220px_190px_320px_180px] items-center gap-4 px-5 py-3 text-sm hover:bg-slate-50/80">
                  <div className="font-mono text-xs text-slate-500">{dayjs(log.created_at).format("DD/MM/YYYY HH:mm:ss")}</div>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${theme.box}`}><Icon className={`h-4 w-4 ${theme.icon}`} /></span>
                    <span className="truncate font-medium text-slate-900" title={eventLabelMap[log.event || ""] || log.event || "Sự kiện"}>{eventLabelMap[log.event || ""] || log.event || "Sự kiện"}</span>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-700">{actorLabel(log)}</p>
                    {(log.user?.email || (typeof log.metadata?.actor_email === "string" ? log.metadata.actor_email : null)) && <p className="truncate text-xs text-slate-400">{log.user?.email || String(log.metadata?.actor_email)}</p>}
                  </div>
                  <div className="min-w-0 text-slate-600">{comment ? <p className="max-w-[38ch] whitespace-normal break-words leading-5" title={comment}>“{comment}”</p> : <span className="text-slate-300">—</span>}</div>
                  <div className="min-w-0 text-xs text-slate-500">
                    <p className="truncate">{browser || "Hệ thống"}</p>
                    <p className="truncate text-slate-400">{log.ip ? `IP ${log.ip}` : "—"}</p>
                  </div>
                </div>
              );
            })}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Chưa có log nào.</p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
