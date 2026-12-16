"use client";

import { useState } from "react";
import { WorkspaceCalendar } from "./WorkspaceCalendar";
import { RequestProgress } from "./RequestProgress";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bell, Files, CheckSquare, ArrowRight, FilePlus2, FileText, PenTool } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/i18n-provider";
import { useDynamicFormCapabilities } from "@/components/dynamic-forms/use-dynamic-form-capabilities";
import { AsyncErrorState, AsyncListSkeleton } from "@/components/ui/async-state";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getNotifications } from "@/lib/notifications";

type Task = {
  task_type: "approval" | "signing";
  task_id: number;
  sign_request_id?: number;
  document_id: number;
  document_title?: string;
  document_number?: string;
  workflow_step?: string;
  status: string;
  created_at: string;
  due_date?: string | null;
  next_action?: string;
};
type TaskPage = { tasks: Task[]; pagination: { total: number } };

function destination(task: Task) {
  if (task.task_type === "approval" && task.next_action === "REVIEW_APPROVAL" && task.status === "pending")
    return "/approvals/" + task.task_id;
  if (task.task_type === "signing" && task.next_action === "SIGN_NOW" &&
      ["pending", "otp_sent"].includes(task.status) && task.sign_request_id)
    return "/sign-requests/" + task.sign_request_id + "/internal-sign";
  return null;
}

function usePendingTasks(type: "approval" | "signing", status = "pending") {
  const { user, tenant, fetchJson } = useAuth();
  return useQuery({
    queryKey: ["my-tasks", "workspace", tenant?.id, user?.id, type, status],
    enabled: Boolean(user?.id && tenant?.id),
    queryFn: async () => {
      const data = await fetchJson<TaskPage>("/approvals/my-tasks?page=1&limit=5&task_type=" + type + "&status=" + status);
      if (!Array.isArray(data?.tasks) || !Number.isInteger(data?.pagination?.total)) throw new Error("Invalid task response");
      return data;
    },
    staleTime: 15_000,
  });
}

export function WorkspaceHome() {
  const { user, tenant, hasPermission, fetchJson } = useAuth();
  const { t, locale } = useI18n();
  const canCreate = hasPermission("documents:create");
  const forms = useDynamicFormCapabilities(canCreate);
  const approvals = usePendingTasks("approval");
  const signatures = usePendingTasks("signing");
  const otp = usePendingTasks("signing", "otp_sent");
  const notices = useQuery({
    queryKey: ["notifications", "workspace", tenant?.id, user?.id],
    enabled: Boolean(user?.id && tenant?.id),
    queryFn: async () => {
      const data = await getNotifications(fetchJson, 1, 4);
      if (!Array.isArray(data?.notifications)) throw new Error("Invalid notifications response");
      return data;
    },
    staleTime: 15_000,
  });
  const shortcuts = [
    ...(canCreate && forms.capabilities.dynamic_forms ? [{ href: "/requests/create", label: t("home.create"), icon: FilePlus2, color: "bg-blue-50 text-blue-600" }] : []),
    ...(canCreate && forms.capabilities.dynamic_forms ? [{ href: "/requests", label: t("home.records"), icon: Files, color: "bg-blue-50 text-blue-600" }] : []),
    ...(hasPermission("sign_requests:create") ? [{ href: "/sign-requests/create", label: t("home.upload"), icon: PenTool, color: "bg-green-50 text-green-600" }] : []),
    { href: "/my-tasks", label: t("navigation.myTasks.label"), icon: CheckSquare, color: "bg-amber-50 text-amber-600" },
    ...(hasPermission("documents:read") ? [{ href: "/documents", label: t("navigation.documents.label"), icon: FileText, color: "bg-purple-50 text-purple-600" }] : []),
    { href: "/notifications", label: t("home.notices"), icon: Bell, color: "bg-blue-50 text-blue-600" },
  ];
  const queries = [approvals, signatures, otp];
  const tasks = queries.flatMap(query => query.data?.tasks ?? [])
    .filter(destination)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const loading = queries.some(query => query.isLoading);
  const failed = queries.some(query => query.isError);
  const summary = !loading && !failed && queries.every(query => query.data?.pagination)
    ? t("home.summary", {
        approvals: approvals.data?.pagination.total ?? 0,
        signatures: (signatures.data?.pagination.total ?? 0) + (otp.data?.pagination.total ?? 0),
      })
    : null;
  const [tab, setTab] = useState("all");
  const groups = [
    { id: "all", label: t("home.pending"), rows: tasks },
    { id: "approval", label: t("home.approvals"), rows: tasks.filter(task => task.task_type === "approval") },
    { id: "signing", label: t("home.signatures"), rows: tasks.filter(task => task.task_type === "signing") },
  ];
  const preview = !failed && !loading && hasPermission("documents:read")
    ? groups.find(group => group.id === tab)?.rows.find(task => Number.isSafeInteger(task.document_id) && task.document_id > 0) : undefined;
  const linkStyle = "inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline";
  return (
    <section data-testid="workspace-home" className="grid min-w-0 items-start gap-4 text-[#111827] min-[1140px]:grid-cols-[minmax(0,1fr)_minmax(270px,26%)]">
      <div className="min-w-0 space-y-4">
        <div className="relative isolate flex min-h-[102px] flex-col justify-center gap-1 overflow-hidden border-b border-slate-200 pb-3 before:absolute before:inset-0 before:-z-10 before:bg-[url(/workspace-city.svg)] before:bg-[length:auto_100%] before:bg-right-bottom before:bg-no-repeat before:opacity-25 sm:before:opacity-80">
          <h2 className="min-w-0 break-words sm:max-w-[70%] text-xl font-bold tracking-tight text-slate-900 md:text-3xl">
            {t("home.greet", { name: user?.full_name || user?.email || tenant?.name || "E-Office" })} <span aria-hidden>👋</span>
          </h2>
          <span className="max-w-full text-sm text-slate-700">{summary ?? tenant?.name}</span>
        </div>
        <nav aria-label={t("home.quick")} className="grid grid-cols-2 gap-2 md:grid-flow-col md:auto-cols-fr md:grid-cols-none">
          {shortcuts.map(({ href, label, icon: Icon, color }) => (
            <Link key={href} href={href} prefetch={false}
              className="flex min-w-0 flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white/80 px-2 py-3 text-center text-[13px] font-semibold first:border-blue-300 first:bg-blue-50/40 text-slate-800 hover:border-blue-400 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-600 max-md:odd:last:col-span-2">
              <span className={"rounded-xl p-2.5 " + color}><Icon className="h-6 w-6" aria-hidden="true" /></span>
              {label}
            </Link>
          ))}
        </nav>
        <div className={preview ? "grid min-w-0 gap-4 md:grid-cols-[minmax(0,1.85fr)_minmax(210px,1fr)]" : "min-w-0"}>
          <Card className="min-w-0 rounded-[14px] border-slate-200 p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold">{t("navigation.myTasks.label")}</h3>
              <Link className={linkStyle} href="/my-tasks" prefetch={false}>{t("home.all")} <ArrowRight size={13} /></Link>
            </div>
            {failed ? <AsyncErrorState message={t("home.failed")} retryLabel={t("home.retry")} onRetry={() => { queries.forEach(query => { void query.refetch(); }); }} />
              : loading ? <AsyncListSkeleton label={t("home.loading")} />
              : <Tabs value={tab} onValueChange={setTab}>
                <TabsList aria-label={t("home.tasks")} className="h-auto w-full justify-start gap-3 rounded-none border-b bg-transparent p-0">
                  {groups.map(group => <TabsTrigger className="min-h-10 rounded-none border-b-2 border-transparent px-0 text-xs data-[state=active]:border-blue-600 data-[state=active]:text-blue-700 data-[state=active]:shadow-none" key={group.id} value={group.id}>{group.label}</TabsTrigger>)}
                </TabsList>
                {groups.map(group => (
                  <TabsContent key={group.id} value={group.id} className="divide-y divide-slate-100">
                    {group.rows.slice(0, 5).map(task => {
                      const signing = task.task_type === "signing";
                      const Icon = signing ? PenTool : CheckSquare;
                      return (
                        <Link key={task.task_type + task.task_id} href={destination(task)!} prefetch={false}
                          className="flex items-center gap-2 rounded-lg py-2.5 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600">
                          <span className={"grid h-9 w-9 shrink-0 place-items-center rounded-xl " + (signing ? "bg-green-50 text-green-700" : "bg-violet-50 text-violet-600")}><Icon size={18} /></span>
                          <span className="min-w-0 flex-1">
                            <strong className="line-clamp-2 break-words text-sm font-semibold">{task.document_title || t("home.fallback", { id: task.document_id })}</strong>
                            <span className="block truncate text-xs text-slate-500">{[task.document_number, task.workflow_step].filter(Boolean).join(" · ")}</span>
                            {task.due_date && <time className="block text-xs text-slate-600" dateTime={task.due_date}>{t("home.due")} · {new Date(task.due_date).toLocaleDateString(locale === "vi" ? "vi-VN" : "en-GB")}</time>}
                          </span>
                          <span className="shrink-0 rounded-lg border border-blue-300 px-2 py-2 text-center text-xs font-medium text-blue-700 max-sm:max-w-16">{t(signing ? "home.openSign" : "home.review")}</span>
                        </Link>
                      );
                    })}
                    {!group.rows.length && <p role="status" className="py-6 text-center text-sm text-slate-500">{t(tasks.length ? "home.emptyType" : "home.empty")}</p>}
                  </TabsContent>
                ))}
              </Tabs>}
          </Card>
          {preview && <RequestProgress task={preview} />}
        </div>
      </div>
      <div className="grid min-w-0 items-start gap-4 md:grid-cols-2 min-[1140px]:grid-cols-1">
        <WorkspaceCalendar />
        <Card className="min-w-0 rounded-[14px] border-slate-200 p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold">{t("home.notices")}</h3>
            <Link className={linkStyle} prefetch={false} href="/notifications">{t("home.all")} <ArrowRight size={13} /></Link>
          </div>
          {notices.isError ? <AsyncErrorState message={t("home.noticeError")} retryLabel={t("home.retry")} onRetry={() => void notices.refetch()} />
            : notices.isLoading ? <AsyncListSkeleton label={t("home.loading")} />
            : !notices.data?.notifications?.length ? <p role="status" className="py-6 text-center text-sm text-slate-500">{t("home.none")}</p>
            : <ul className="divide-y divide-slate-100">{notices.data.notifications.map(item => (
              <li key={item.id} className="flex gap-3 py-3 text-sm">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-blue-50 text-blue-600"><Bell size={16} aria-hidden /></span>
                <div className="min-w-0 break-words">
                  <p className={item.is_read ? "text-slate-600" : "font-semibold"}>{item.title}</p>
                  <p className="text-xs text-slate-500">{!item.is_read && t("home.unread") + " · "}{new Date(item.created_at).toLocaleString(locale === "vi" ? "vi-VN" : "en-GB")}</p>
                </div>
              </li>
            ))}</ul>}
        </Card>
      </div>
    </section>
  );
}
