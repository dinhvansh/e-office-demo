'use client';

import { useRef, useState } from "react";
import { Archive, ChevronLeft, ChevronRight, RotateCcw, Search } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/i18n-provider";
import { DashboardHeaderPortal as PageHeader } from "@/components/ui/dashboard-header-portal";
import { AsyncEmptyState, AsyncErrorState, AsyncListSkeleton } from "@/components/ui/async-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getDocumentStatusMeta } from "@/lib/status-localization";
import { ArchiveRows } from "../components/ArchiveRows";
import { useArchive } from "../hooks/useArchive";
import { archiveName, type ArchiveTarget } from "../model/archive";

const pageSize = 10;

export function ArchiveWorkspace() {
  const { tenant, user } = useAuth();
  return <ArchiveList key={[tenant?.id, user?.id].join("/")} />;
}

function ArchiveList() {
  const { t } = useI18n();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<ArchiveTarget | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { query, change, canView, canRestore, canDelete } = useArchive(search.trim());
  const items = query.data?.documents ?? [];
  const statuses = [...new Set(items.map(item => item.previous_status || "unknown"))];
  if (filter !== "all" && !statuses.includes(filter)) statuses.push(filter);
  const matching = items.filter(item => filter === "all" || (item.previous_status || "unknown") === filter);
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));
  const current = Math.min(page, pages);
  const reset = () => { setSearch(""); setFilter("all"); setPage(1); input.current?.focus(); };
  const deleting = target?.action === "delete";
  const allowed = deleting ? canDelete : canRestore;
  const currentTarget = target && items.find(item => item.id === target.item.id);
  const unchanged = currentTarget && currentTarget.previous_status === target?.item.previous_status
    && currentTarget.archived_at === target?.item.archived_at;
  const ready = allowed && unchanged && !query.isError && !change.isPending;
  const confirm = () => {
    if (!target || !ready) return;
    change.mutate(target, { onSuccess: () => {
      setTarget(null);
      if (matching.length === (current - 1) * pageSize + 1) setPage(Math.max(1, current - 1));
    } });
  };

  return (
    <div className="min-w-0 space-y-3">
      <PageHeader icon={Archive} iconColor="text-slate-600" title={t("archive.title")} description={t("archive.description")} />
      {!canView ? <p role="alert" className="p-4 text-sm">{t("archive.denied")}</p> : (
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 sm:p-4">
            <div className="relative min-w-0 basis-full sm:flex-1">
              <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input ref={input} value={search} aria-label={t("archive.searchPlaceholder")} placeholder={t("archive.searchPlaceholder")}
                className="h-10 rounded-lg pl-9" onChange={event => { setSearch(event.target.value); setPage(1); }} />
            </div>
            <Select value={filter} onValueChange={value => { setFilter(value); setPage(1); }}>
              <SelectTrigger aria-label={t("archive.previousStatus")} className="h-10 min-w-0 flex-1 rounded-lg sm:max-w-56"><SelectValue /></SelectTrigger>
              <SelectContent collisionPadding={12} className="max-w-[calc(100vw-1.5rem)]">
                <SelectItem value="all">{t("archive.all")}</SelectItem>
                {statuses.map(value => <SelectItem key={value} value={value}>{value === "unknown" ? t("archive.unknown") : getDocumentStatusMeta(value, t).label}</SelectItem>)}
              </SelectContent>
            </Select>
            {(search || filter !== "all") && <Button size="icon" variant="ghost" aria-label={t("archive.reset")} onClick={reset}><RotateCcw size={16} /></Button>}
            {query.isSuccess && <span role="status" className="px-1 text-xs text-slate-600">{t("archive.result", { count: matching.length })}</span>}
          </div>
          {query.isLoading ? <AsyncListSkeleton label={t("archive.loading")} /> :
            query.isError ? <AsyncErrorState message={t("archive.error")} retryLabel={t("archive.retry")} onRetry={() => void query.refetch()} /> :
            !matching.length ? <AsyncEmptyState title={t(search.trim() || filter !== "all" ? "archive.noMatch" : "archive.emptyTitle")}
              description={t(search.trim() || filter !== "all" ? "archive.trySearch" : "archive.emptyDescription")} /> :
            <ArchiveRows items={matching.slice((current - 1) * pageSize, current * pageSize)} canRestore={canRestore} canDelete={canDelete}
              busy={change.isPending} select={(selection, trigger) => { change.reset(); opener.current = trigger; setTarget(selection); }} />}
          {query.isSuccess && pages > 1 && <div className="flex items-center justify-end gap-3 border-t p-3 text-sm">
            {t("archive.page", { page: current, total: pages })}
            <Button variant="outline" size="icon" aria-label={t("archive.prev")} disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft size={16} /></Button>
            <Button variant="outline" size="icon" aria-label={t("archive.next")} disabled={current === pages} onClick={() => setPage(current + 1)}><ChevronRight size={16} /></Button>
          </div>}
        </section>
      )}
      <Dialog open={Boolean(target && allowed)} onOpenChange={open => { if (!open && !change.isPending) setTarget(null); }}>
        <DialogContent className="max-w-md" onCloseAutoFocus={event => {
          event.preventDefault();
          if (opener.current?.isConnected && !opener.current.disabled) opener.current.focus();
          else input.current?.focus();
          opener.current = null;
        }}>
          <DialogHeader className="pr-8">
            <DialogTitle>{t(deleting ? "archive.delete.title" : "archive.restore.title")}</DialogTitle>
            <DialogDescription>{t(deleting ? "archive.delete.description" : target?.item.previous_status === "completed" ? "archive.restore.completed" : "archive.restore.description")}</DialogDescription>
          </DialogHeader>
          {target && <p className="rounded-lg bg-slate-50 p-3 text-sm font-medium [overflow-wrap:anywhere]">{target.item.document_number || "#" + target.item.id} · {archiveName(target.item)}</p>}
          {target && (!unchanged || query.isError) && <p role="alert" className="text-sm text-red-700">{t("archive.changed")}</p>}
          {change.isError && <p role="alert" className="text-sm text-red-700">{t(deleting ? "archive.delete.error" : "archive.restore.error")}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={change.isPending} onClick={() => setTarget(null)}>{t("common.cancel")}</Button>
            <Button variant={deleting ? "destructive" : "default"} disabled={!ready} onClick={confirm}>
              {t(change.isPending ? "common.processing" : deleting ? "archive.delete.action" : "common.restore")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
