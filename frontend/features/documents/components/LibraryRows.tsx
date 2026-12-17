import dayjs from "dayjs";
import { Archive, Download, FileText, Trash2, XCircle } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusTag } from "@/components/ui/status-tag";
import { getDocumentLifecycleActions } from "@/lib/document-lifecycle";
import { getDocumentStatusMeta } from "@/lib/status-localization";
import type { DocumentRecord } from "@/lib/types";

const getExpirationLabel = (document: DocumentRecord) => {
  if (!document.expiration_date) {
    return { label: 'Không thời hạn', className: 'text-muted-foreground' };
  }

  const formattedDate = dayjs(document.expiration_date).format('DD/MM/YYYY');
  if (document.validity_status === 'expired') {
    return { label: `Đã hết hạn · ${formattedDate}`, className: 'font-medium text-destructive' };
  }
  if (document.validity_status === 'expiring_soon') {
    return { label: `Sắp hết · ${formattedDate}`, className: 'font-medium text-amber-700' };
  }
  return { label: formattedDate, className: 'text-foreground' };
};

type Props = {
  documents: DocumentRecord[];
  canDownload: (doc: DocumentRecord) => boolean;
  onDownload: (doc: DocumentRecord) => void;
  onView: (id: number) => void;
  onDelete?: (id: number) => void;
  onArchive?: (id: number) => void;
  onCancel?: (id: number) => void;
};

export function LibraryRows({ documents, canDownload, onDownload, onView, onDelete, onArchive, onCancel }: Props) {
  const { t } = useI18n();
  return (
    <table aria-label="Danh sách tài liệu" className="block w-full table-fixed text-left text-sm lg:table">
      <thead className="hidden bg-slate-50 text-xs text-slate-500 lg:table-header-group">
        <tr>
          <th className="px-4 py-3 font-medium">Tài liệu</th>
          <th className="w-[17%] px-2 font-medium">Trạng thái</th>
          <th className="w-[19%] px-2 font-medium">Hết hiệu lực</th>
          <th className="w-[15%] px-2 font-medium">Ngày tạo</th>
          <th className="w-44 px-4 text-right font-medium">Thao tác</th>
        </tr>
      </thead>
      <tbody className="block divide-y divide-slate-100 lg:table-row-group">
        {documents.map(doc => {
          const type = typeof doc.document_type === "string" ? doc.document_type : doc.document_type?.name;
          const status = getDocumentStatusMeta(doc.status, t);
          const expiration = getExpirationLabel(doc);
          const actions = getDocumentLifecycleActions(doc.status);
          return (
            <tr key={doc.id} tabIndex={0} onClick={() => onView(doc.id)}
              onKeyDown={event => {
                if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                  event.preventDefault();
                  onView(doc.id);
                }
              }}
              className="grid cursor-pointer grid-cols-2 items-center gap-3 p-3 [overflow-wrap:anywhere] hover:bg-blue-50/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 sm:p-4 lg:table-row">
              <td className="col-span-2 lg:p-4">
                <div className="flex items-start gap-2.5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600"><FileText size={20} /></span>
                  <div className="min-w-0">
                    <p className="font-semibold">{doc.original_file_name || doc.title || "#" + doc.id}</p>
                    <p className="mt-1 text-xs text-slate-500">{[doc.document_number || "#" + doc.id, type, "v" + (doc.revision_no || 1)].filter(Boolean).join(" · ")}</p>
                    {doc.is_current_revision && <Badge variant="outline" className="mr-1 mt-1 text-emerald-700">Bản hiện hành</Badge>}
                    {doc.is_superseded && <Badge variant="secondary" className="mt-1">Đã thay thế</Badge>}
                    {doc.source_kind === "external_signed_import" && <Badge variant="outline" className="mt-1 text-amber-800">Ký ngoài hệ thống</Badge>}
                  </div>
                </div>
              </td>
              <td className="col-start-1 row-start-3 lg:px-2"><StatusTag status={status.label} variant={status.variant} /></td>
              <td className="text-xs lg:px-2"><span className="mb-1 block text-slate-500 lg:hidden">Hết hiệu lực</span><span className={expiration.className}>{expiration.label}</span></td>
              <td className="text-xs lg:px-2"><span className="mb-1 block text-slate-500 lg:hidden">Ngày tạo</span>{dayjs(doc.created_at).format("DD/MM/YYYY")}</td>
              <td className="col-start-2 row-start-3 lg:pr-4" onClick={event => event.stopPropagation()}>
                <div className="flex flex-wrap justify-end gap-1">
                  <Button size="sm" variant="outline" className="h-9" onClick={() => onView(doc.id)}>{t("common.view")}</Button>
                  {canDownload(doc) && <Button size="icon" variant="outline" title={t("common.download")} aria-label={t("common.download")} onClick={() => onDownload(doc)}><Download size={16} /></Button>}
                  {actions.canDelete && onDelete && <Button size="icon" variant="ghost" title={t("common.delete")} aria-label={t("common.delete")} onClick={() => onDelete(doc.id)}><Trash2 size={16} /></Button>}
                  {actions.canArchive && onArchive && <Button size="icon" variant="ghost" title={t("common.archive")} aria-label={t("common.archive")} onClick={() => onArchive(doc.id)}><Archive size={16} /></Button>}
                  {actions.canCancel && onCancel && <Button size="icon" variant="ghost" title={t("documents.actions.cancel")} aria-label={t("documents.actions.cancel")} onClick={() => onCancel(doc.id)}><XCircle size={16} /></Button>}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
