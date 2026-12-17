import { CalendarClock, FileText } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { StatusTag } from "@/components/ui/status-tag";
import { getSignRequestStatusMeta } from "@/lib/status-localization";
import type { RuntimeExecutionSummary } from "@/lib/sign-request-runtime";

type Props = {
  title: string;
  number: string;
  status: string;
  flowState?: string;
  deadline: string | null;
  execution: RuntimeExecutionSummary | null;
};

export function RequestSummary({ title, number, status, flowState, deadline, execution }: Props) {
  const { t } = useI18n();
  const meta = getSignRequestStatusMeta({ status, flowState: flowState || status.toUpperCase() }, t);
  const total = execution?.total_tasks ?? 0;
  const done = execution?.completed_tasks ?? 0;
  const tone = meta.variant === "completed" ? "success" :
    ["failed", "rejected", "cancelled"].includes(meta.variant) ? "danger" :
    meta.variant === "draft" ? "default" : "info";

  return (
    <section aria-label="Tóm tắt trình ký" className="grid min-w-0 items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(350px,42%)]">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
          <FileText size={23} aria-hidden />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
            <span className="break-all">{number}</span>
            <StatusTag status={meta.label} variant={tone} />
          </div>
          <h2 className="mt-1 text-base font-semibold text-slate-900 [overflow-wrap:anywhere] sm:text-lg">{title}</h2>
        </div>
      </div>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-600">
            <span>Tiến độ xử lý</span>
            <strong className="font-semibold text-slate-900">{total ? done + "/" + total + " việc" : "Chưa có tác vụ"}</strong>
          </div>
          {total > 0 && <div role="progressbar" aria-label="Tác vụ hoàn thành" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total}
            className="h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className={tone === "success" ? "h-full bg-emerald-500" : "h-full bg-blue-600"} style={{ width: Math.min(100, 100 * done / total) + "%" }} />
          </div>}
        </div>
        <div className="border-l border-slate-200 pl-4 text-xs text-slate-500">
          <p className="flex items-center gap-1.5"><CalendarClock size={14} />Hạn xử lý</p>
          <p className="mt-1 font-semibold text-slate-900">{deadline ? new Date(deadline).toLocaleDateString("vi-VN") : "Chưa đặt"}</p>
        </div>
      </div>
    </section>
  );
}
