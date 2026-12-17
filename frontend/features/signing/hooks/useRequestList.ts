import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import type { RequestFilters } from "../model/requestList";
import { listRequests, listRequestTypes, cancelRequest, removeRequest, remindRequest, retryRequestArtifact } from "../api/requestList.api";

export function useRequestList(filters: RequestFilters) {
  const { fetchJson, tenant, user } = useAuth();
  const cache = useQueryClient();
  const scope = [tenant?.id, user?.id];
  const key = ["my-sign-requests-v2", ...scope];
  const query = useQuery({
    queryKey: [...key, filters],
    queryFn: () => listRequests(fetchJson, filters),
  });
  const documentTypes = useQuery({
    queryKey: ["document-types", "sign-request-dashboard-filter", ...scope],
    queryFn: () => listRequestTypes(fetchJson),
    select: data => Array.isArray(data) ? data.filter(item => item.is_active) : [],
  });
  const refresh = () => cache.invalidateQueries({ queryKey: key });
  const cancel = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => cancelRequest(fetchJson, id, reason),
    onSuccess: async () => {
      await Promise.all([refresh(), cache.invalidateQueries({ queryKey: ["my-tasks"] })]);
      toast.success("Đã hủy yêu cầu");
    },
    onError: error => toast.error(error.message || "Không thể hủy yêu cầu"),
  });
  const remove = useMutation({
    mutationFn: (id: number) => removeRequest(fetchJson, id),
    onSuccess: async () => {
      await refresh();
      toast.success("Đã cập nhật yêu cầu");
    },
    onError: error => toast.error(error.message || "Không thể cập nhật yêu cầu"),
  });
  const remind = useMutation({
    mutationFn: (id: number) => remindRequest(fetchJson, id),
    onSuccess: () => toast.success("Đã gửi nhắc việc"),
    onError: error => toast.error(error.message || "Không thể gửi nhắc việc"),
  });
  const retryArtifact = useMutation({
    mutationFn: (id: number) => retryRequestArtifact(fetchJson, id),
    onSuccess: async () => {
      await refresh();
      toast.success("Đã yêu cầu tạo lại bản hoàn tất");
    },
    onError: error => toast.error(error.message || "Không thể tạo lại bản hoàn tất"),
  });
  return { query, documentTypes, cancel, remove, remind, retryArtifact };
}
