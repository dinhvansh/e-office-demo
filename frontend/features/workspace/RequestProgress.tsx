import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/i18n-provider";
import { AsyncErrorState, AsyncListSkeleton } from "@/components/ui/async-state";
import { Card } from "@/components/ui/card";
import type { TranslationKey } from "@/i18n";

const labels = {
  pending: "home.waiting", in_progress: "home.in_progress", signed: "home.signed",
  approved: "home.approved", rejected: "home.rejected", failed: "home.failedStep",
  info_requested: "home.info_requested", skipped: "home.skipped", cancelled: "home.cancelled",
} satisfies Record<string, TranslationKey>;

type Step = {
  id: string;
  status: keyof typeof labels;
  type: "approval" | "signing";
  user?: { name: string } | null;
  completed_at?: string;
};

export function RequestProgress({ task }: { task: { document_id: number; document_title?: string; document_number?: string } }) {
  const { tenant, user, fetchJson } = useAuth();
  const { t, locale } = useI18n();
  const id = task.document_id;
  const flow = useQuery({
    queryKey: ["workspace-flow", tenant?.id, user?.id, id],
    queryFn: async () => {
      const data = await fetchJson<{ steps: Step[]; document: { id: number; created_at: string; owner?: { name: string } } }>("/documents/" + id + "/flow");
      if (data?.document?.id !== id || !Array.isArray(data.steps) || data.steps.some(step => !step || !Object.hasOwn(labels, step.status)))
        throw new Error("Invalid document flow");
      return { steps: data.steps, created: data.document.created_at, owner: data.document.owner?.name };
    },
    staleTime: 15_000,
    retry: false,
  });

  return <Card className="min-w-0 rounded-[14px] border-slate-200 p-4 shadow-sm">
    <h3 className="mb-4 text-lg font-semibold">{t("home.flow")}</h3>
    {flow.isError ? <AsyncErrorState message={t("home.flowError")} retryLabel={t("home.retry")} onRetry={() => void flow.refetch()} />
      : flow.isLoading ? <AsyncListSkeleton label={t("home.loading")} />
      : <>
        <Link prefetch={false} href={"/documents/" + id + "/flow"} className="flex items-center gap-2 rounded-lg text-sm hover:text-blue-700 focus-visible:ring-2">
          <span className="min-w-0 flex-1 break-words">
            <strong className="mb-1 block text-blue-700">{task.document_number || t("home.fallback", { id })}</strong>
            {task.document_title}
          </span>
          <ChevronRight size={18} className="shrink-0 text-slate-500" />
        </Link>
        {!flow.data?.steps.length ? <p className="mt-4 text-sm text-slate-500">{t("home.noFlow")}</p> :
          <ol className="mt-4 max-h-80 overflow-y-auto">
            {flow.data.created && <li className="relative flex gap-2 pb-2 before:absolute before:bottom-0 before:left-2 before:top-4 before:border-l before:border-slate-300">
              <span className="relative mt-2 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-emerald-600 text-white"><Check size={12} /></span>
              <div className="min-w-0 break-words p-2 text-xs text-slate-600">
                <strong className="block">{t("home.created")}</strong>
                {flow.data.owner}
                <time className="block" dateTime={flow.data.created}>{new Date(flow.data.created).toLocaleString(locale === "vi" ? "vi-VN" : "en-GB")}</time>
              </div>
            </li>}
            {flow.data.steps.map(step => {
              const done = step.status === "approved" || step.status === "signed";
              const active = step.status === "in_progress" || step.status === "pending";
              return <li key={step.id} className="relative flex gap-2 pb-2 before:absolute before:bottom-0 before:left-2 before:top-4 before:border-l before:border-slate-300 last:before:hidden">
                <span className={"relative mt-2 grid h-4 w-4 shrink-0 place-items-center rounded-full border " +
                  (done ? "border-emerald-600 bg-emerald-600 text-white" : active ? "border-2 border-blue-600 bg-white ring-4 ring-blue-50" : "border-slate-400 bg-white")}>
                  {done && <Check size={12} />}
                </span>
                <div className={"min-w-0 flex-1 break-words rounded-lg p-2 text-xs " + (active ? "bg-blue-50 text-blue-800" : "text-slate-600")}>
                  <strong className="block">{t(step.type === "approval" ? "home.approval" : "home.signing")} · {t(labels[step.status])}</strong>
                  {step.user?.name}
                  {step.completed_at && <time className="block" dateTime={step.completed_at}>{new Date(step.completed_at).toLocaleString(locale === "vi" ? "vi-VN" : "en-GB")}</time>}
                </div>
              </li>;
            })}
          </ol>}
      </>}
  </Card>;
}
