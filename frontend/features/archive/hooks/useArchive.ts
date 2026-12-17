import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/i18n-provider";
import { deleteArchived, listArchived, restoreArchived } from "../api/archive.api";
import type { ArchiveTarget } from "../model/archive";

export function useArchive(search: string) {
  const { fetchJson, tenant, user, hasPermission } = useAuth();
  const { t } = useI18n();
  const cache = useQueryClient();
  const scope = [tenant?.id, user?.id];
  const canView = Boolean(tenant?.id && user?.id && hasPermission("archive:view"));
  const canRestore = canView && hasPermission("archive:restore");
  const canDelete = canView && user?.role === "super_admin" && hasPermission("archive:delete_permanently");
  const query = useQuery({
    queryKey: ["archive", ...scope, search],
    enabled: canView,
    queryFn: () => listArchived(fetchJson, search),
    retry: false,
  });
  const change = useMutation({
    retry: false,
    mutationFn: async ({ item, action }: ArchiveTarget) => {
      if (action === "restore" && canRestore) return (await restoreArchived(fetchJson, item.id)).status;
      if (action === "delete" && canDelete) {
        await deleteArchived(fetchJson, item.id);
        return "deleted" as const;
      }
      throw new Error(t("archive.denied"));
    },
    onSuccess: async (status, { item }) => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["archive", ...scope] }),
        cache.invalidateQueries({ queryKey: ["documents"] }),
        cache.invalidateQueries({ queryKey: ["my-sign-requests-v2", ...scope] }),
        cache.invalidateQueries({ queryKey: ["document-flow", String(item.id), ...scope] }),
        cache.invalidateQueries({ queryKey: ["document-revision-history"] }),
      ]);
      toast.success(t(status === "deleted" ? "archive.delete.success" :
        status === "completed" ? "archive.restore.completedSuccess" : "archive.restore.success"));
    },
  });
  return { query, change, canView, canRestore, canDelete };
}
