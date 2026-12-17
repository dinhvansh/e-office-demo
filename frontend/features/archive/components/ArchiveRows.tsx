import { Archive, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { RowTitleLink } from "@/components/ui/row-title-link";
import { StatusTag } from "@/components/ui/status-tag";
import { formatDateTime } from "@/lib/locale-format";
import { rowNavigation } from "@/lib/row-navigation";
import { getDocumentStatusMeta } from "@/lib/status-localization";
import { archiveName, type ArchivedDocument, type ArchiveTarget } from "../model/archive";

type Props = {
  items: ArchivedDocument[];
  canRestore: boolean;
  canDelete: boolean;
  busy: boolean;
  select: (target: ArchiveTarget, trigger: HTMLButtonElement) => void;
};

export function ArchiveRows({ items, canRestore, canDelete, busy, select }: Props) {
  const router = useRouter();
  const { locale, t } = useI18n();
  const actions = canRestore || canDelete;
  return (
    <table className="block w-full table-fixed text-left text-sm lg:table" aria-label={t("archive.description")}>
      <thead className="hidden bg-slate-50 text-xs text-slate-500 lg:table-header-group">
        <tr>
          <th className="px-4 py-3 font-medium">{t("archive.document")}</th>
          <th className="w-[19%] px-2 font-medium">{t("archive.previousStatus")}</th>
          <th className="w-[21%] px-2 font-medium">{t("archive.archivedAt")}</th>
          {actions && <th className="w-48 px-4 text-right font-medium">{t("archive.actions")}</th>}
        </tr>
      </thead>
      <tbody className="block divide-y divide-slate-100 lg:table-row-group">
        {items.map(item => {
          const href = "/documents/" + item.id + "/flow";
          const status = item.previous_status ? getDocumentStatusMeta(item.previous_status, t) : null;
          const metadata = [item.document_number || "#" + item.id, item.revision_no ? "v" + item.revision_no : null,
            item.sign_request?.id ? t("archive.request") + " #" + item.sign_request.id : null];
          return (
            <tr key={item.id} {...rowNavigation(() => router.push(href))}
              className="grid min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 [overflow-wrap:anywhere] hover:bg-blue-50/30 sm:p-4 lg:table-row">
              <td className="col-span-2 lg:p-4">
                <div className="flex items-start gap-2.5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Archive size={19} /></span>
                  <div className="min-w-0">
                    <RowTitleLink href={href} title={archiveName(item)} />
                    <p className="mt-1 text-xs text-slate-500">{metadata.filter(Boolean).join(" · ")}</p>
                    {item.archive_reason && <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600"><span className="font-medium">{t("archive.reason")}</span> · {item.archive_reason}</p>}
                  </div>
                </div>
              </td>
              <td className="min-w-0 lg:px-2">
                <span className="mb-1 block text-xs text-slate-500 lg:hidden">{t("archive.previousStatus")}</span>
                <StatusTag status={status?.label ?? t("archive.unknown")} variant={status?.variant ?? "default"} />
              </td>
              <td className="text-xs text-slate-600 lg:px-2">
                <span className="mb-1 block text-slate-500 lg:hidden">{t("archive.archivedAt")}</span>
                {item.archived_at ? <time dateTime={item.archived_at}>{formatDateTime(item.archived_at, locale)}</time> : "—"}
              </td>
              {actions && <td className="col-span-2 lg:pr-4">
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {canRestore && <Button variant="outline" size="sm" className="h-10 gap-1.5 lg:h-9" disabled={busy}
                    onClick={event => select({ item, action: "restore" }, event.currentTarget)}>
                    <RotateCcw size={15} />{t("common.restore")}
                  </Button>}
                  {canDelete && <Button variant="ghost" size="icon" disabled={busy} aria-label={t("archive.delete.action")} title={t("archive.delete.action")}
                    className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={event => select({ item, action: "delete" }, event.currentTarget)}>
                    <Trash2 size={16} />
                  </Button>}
                </div>
              </td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
