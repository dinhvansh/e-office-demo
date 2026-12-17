import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/i18n-provider";
import type { DocumentRecord } from "@/lib/types";
import { downloadLibraryFile, listLibrary, type LibraryFilters } from "../api/library.api";

export function useLibraryList(filters: LibraryFilters) {
  const { fetchJson, fetchMedia, hasPermission, tenant, user } = useAuth();
  const { t } = useI18n();
  const canReadDocuments = hasPermission("documents:read");
  const { page, limit, searchQuery, documentTypeFilter } = filters;
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["documents", tenant?.id, user?.id, page, limit, "", searchQuery, documentTypeFilter],
    enabled: canReadDocuments,
    queryFn: () => listLibrary(fetchJson, filters),
  });
  const canDownload = (doc: DocumentRecord) =>
    canReadDocuments && doc.can_download === true && !["archived", "cancelled"].includes((doc.status || "").toLowerCase());

  const handleDownload = async (doc: DocumentRecord) => {
    if (!canDownload(doc)) return;
    try {
      // The server chooses the signed artifact or the approval-only original.
      const blob = await downloadLibraryFile(fetchMedia, doc.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = doc.original_file_name || (doc.title || "document-" + doc.id) + ".pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error(t("documents.library.downloadError"));
      void refetch();
    }
  };

  return { documents: data?.documents ?? [], pagination: data?.pagination, isLoading, isError, refetch, canDownload, handleDownload };
}
