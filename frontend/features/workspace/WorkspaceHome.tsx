"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bell, CheckSquare, ChevronRight, FilePlus2, FileText, PenTool } from "lucide-react";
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
  const groups = [
    { id: "all", label: t("home.pending"), rows: tasks },
    { id: "approval", label: t("home.approvals"), rows: tasks.filter(task => task.task_type === "approval") },
    { id: "signing", label: t("home.signatures"), rows: tasks.filter(task => task.task_type === "signing") },
  ];
  const linkStyle = "text-sm font-medium text-blue-600 hover:underline";
  return (
    <section data-testid="workspace-home" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
        <h2 className="min-w-0 break-words text-xl font-bold tracking-tight text-slate-900 md:text-2xl 2xl:text-3xl">
          {t("home.greet", { name: user?.full_name || user?.email || tenant?.name || "E-Office" })}
        </h2>
        <span className="max-w-full truncate text-sm text-slate-500">{summary ?? tenant?.name}</span>
      </div>
      <nav aria-label={t("home.quick")} className="grid grid-cols-2 gap-3 md:grid-flow-col md:auto-cols-fr md:grid-cols-none">
        {shortcuts.map(({ href, label, icon: Icon, color }) => (
          <Link key={href} href={href} prefetch={false}
            className="flex min-w-0 flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-center text-sm font-semibold text-slate-800 hover:border-blue-400 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-600 max-md:odd:last:col-span-2">
            <span className={"rounded-xl p-2 " + color}><Icon className="h-5 w-5" aria-hidden="true" /></span>
            {label}
          </Link>
        ))}
      </nav>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="min-w-0 p-4 shadow-sm lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold">{t("navigation.myTasks.label")}</h3>
            <Link className={linkStyle} href="/my-tasks" prefetch={false}>{t("home.all")}</Link>
          </div>
          {failed ? <AsyncErrorState message={t("home.failed")} retryLabel={t("home.retry")} onRetry={() => { queries.forEach(query => { void query.refetch(); }); }} />
            : loading ? <AsyncListSkeleton label={t("home.loading")} />
            : <Tabs defaultValue="all">
              <TabsList aria-label={t("home.tasks")} className="w-full sm:w-auto">
                {groups.map(group => <TabsTrigger className="flex-1 px-2 text-xs sm:text-sm" key={group.id} value={group.id}>{group.label}</TabsTrigger>)}
              </TabsList>
              {groups.map(group => (
                <TabsContent key={group.id} value={group.id} className="divide-y divide-slate-100">
                  {group.rows.slice(0, 5).map(task => {
                    const signing = task.task_type === "signing";
                    const Icon = signing ? PenTool : CheckSquare;
                    return (
                      <Link key={task.task_type + task.task_id} href={destination(task)!} prefetch={false}
                        className="flex items-center gap-3 rounded-lg py-3 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600">
                        <Icon className={signing ? "h-5 w-5 shrink-0 text-green-600" : "h-5 w-5 shrink-0 text-amber-600"} />
                        <span className="min-w-0 flex-1">
                          <strong className="block break-words text-sm">{task.document_title || t("home.fallback", { id: task.document_id })}</strong>
                          <span className="block truncate text-xs text-slate-500">{[task.document_number, task.workflow_step].filter(Boolean).join(" · ")}</span>
                        </span>
                        <span className="text-xs font-semibold text-blue-600">{t(signing ? "home.openSign" : "home.review")}</span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                      </Link>
                    );
                  })}
                  {!group.rows.length && <p role="status" className="py-6 text-center text-sm text-slate-500">{t(tasks.length ? "home.emptyType" : "home.empty")}</p>}
                </TabsContent>
              ))}
            </Tabs>}
        </Card>
        <Card className="min-w-0 p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold">{t("home.notices")}</h3>
            <Link className={linkStyle} prefetch={false} href="/notifications">{t("home.all")}</Link>
          </div>
          {notices.isError ? <AsyncErrorState message={t("home.noticeError")} retryLabel={t("home.retry")} onRetry={() => void notices.refetch()} />
            : notices.isLoading ? <AsyncListSkeleton label={t("home.loading")} />
            : !notices.data?.notifications?.length ? <p role="status" className="py-6 text-center text-sm text-slate-500">{t("home.none")}</p>
            : <ul className="divide-y divide-slate-100">{notices.data.notifications.map(item => (
              <li key={item.id} className="flex gap-3 py-3 text-sm">
                <Bell className="h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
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
