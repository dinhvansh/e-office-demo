"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Archive, Eye, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/i18n-provider";
import { DashboardHeaderPortal as PageHeader } from "@/components/ui/dashboard-header-portal";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { DestructiveConfirmationDialog } from "@/components/ui/destructive-confirmation-dialog";
import { formatDateTime } from "@/lib/locale-format";
import { getDocumentStatusMeta } from "@/lib/status-localization";

type Item = {
  id: number;
  title: string | null;
  document_number: string | null;
  previous_status: string | null;
  archived_at: string | null;
  archived_by: number | null;
  sign_request?: { id: number } | null;
};

export default function ArchivePage() {
  const { fetchJson, hasPermission, user } = useAuth();
  const { locale, t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Item | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null);
  const archiveQuery = useQuery({
    queryKey: ["archive", search],
    enabled: hasPermission("archive:view"),
    queryFn: () => fetchJson<{ documents: Item[] }>(`/archive/documents${search ? `?search=${encodeURIComponent(search)}` : ""}`),
  });
  const restoreMutation = useMutation({
    mutationFn: (id: number) => fetchJson(`/archive/documents/${id}/restore`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("archive.restore.success"));
      queryClient.invalidateQueries({ queryKey: ["archive"] });
      setSelected(null);
    },
    onError: () => toast.error(t("archive.restore.error")),
  });
  const permanentDeleteMutation = useMutation({
    mutationFn: (id: number) => fetchJson(`/archive/documents/${id}/permanent`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("archive.delete.success"));
      queryClient.invalidateQueries({ queryKey: ["archive"] });
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      setDeleteTarget(null);
    },
    onError: () => toast.error(t("archive.delete.error")),
  });
  const isSuperAdmin = user?.role?.toLowerCase() === "super_admin";

  return (
    <div className="space-y-6">
      <PageHeader icon={Archive} title={t("archive.title")} description={t("archive.description")} />
      <Card>
        <CardContent className="space-y-4 p-4">
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("archive.searchPlaceholder")} />
          {!archiveQuery.data?.documents.length ? (
            <EmptyState icon={Archive} title={t("archive.emptyTitle")} description={t("archive.emptyDescription")} />
          ) : archiveQuery.data.documents.map((document) => (
            <div className="flex items-center justify-between gap-3 rounded border p-3 transition-colors hover:border-blue-300 hover:bg-blue-50/50" key={document.id}>
              <button
                type="button"
                className="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
                onClick={() => router.push(`/documents/${document.id}/flow`)}
                aria-label={`Xem tài liệu ${document.document_number || document.title || document.id}`}
              >
                <b>{document.document_number || `#${document.id}`} · {document.title || t("common.untitled")}</b>
                <p className="text-sm text-slate-500">
                  {t("archive.previousStatus")}: {getDocumentStatusMeta(document.previous_status, t).label}
                  {" · "}{t("archive.archivedAt")}: {document.archived_at ? formatDateTime(document.archived_at, locale) : "—"}
                  {" · "}{t("archive.request")}: {document.sign_request?.id || "—"}
                </p>
              </button>
              <div className="flex shrink-0 items-center gap-2">
                <Button variant="outline" onClick={() => router.push(`/documents/${document.id}/flow`)}>
                  <Eye className="mr-2 h-4 w-4" />Xem
                </Button>
                {hasPermission("archive:restore") && (
                  <Button variant="outline" disabled={restoreMutation.isPending} onClick={() => setSelected(document)}>
                    <RotateCcw className="mr-2 h-4 w-4" />{t("common.restore")}
                  </Button>
                )}
                {isSuperAdmin && (
                  <Button variant="destructive" disabled={permanentDeleteMutation.isPending} onClick={() => setDeleteTarget(document)}>
                    <Trash2 className="mr-2 h-4 w-4" />{t("archive.delete.action")}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
      <DestructiveConfirmationDialog
        open={!!selected}
        onOpenChange={(open) => !open && setSelected(null)}
        title={t("archive.restore.title")}
        targetName={selected?.title || t("archive.restore.target")}
        description={t("archive.restore.description")}
        confirmLabel={t("common.restore")}
        destructive={false}
        onConfirm={() => restoreMutation.mutateAsync(selected!.id)}
      />
      <DestructiveConfirmationDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("archive.delete.title")}
        targetName={deleteTarget?.document_number || deleteTarget?.title || t("archive.delete.target")}
        description={t("archive.delete.description")}
        confirmLabel={t("archive.delete.action")}
        errorMessage={t("archive.delete.error")}
        onConfirm={() => permanentDeleteMutation.mutateAsync(deleteTarget!.id)}
      />
    </div>
  );
}
