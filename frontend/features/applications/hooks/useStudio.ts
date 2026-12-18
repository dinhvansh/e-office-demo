import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { studioApi, type Command } from '../api/studio';
import type { App, Manifest, Values } from '../model/types';

export function useScope() {
  const { tenant, user, fetchJson, hasPermission } = useAuth();
  return { scope: ['applications', tenant?.id, user?.id] as const, fetchJson, hasPermission, userId: user?.id };
}
const messages = {
  draft: 'Đã lưu bản nháp', review: 'Đã xác nhận bản nháp', publish: 'Đã xuất bản ứng dụng',
  members: 'Đã cập nhật quyền', rollback: 'Đã tạo bản nháp từ phiên bản đã chọn',
};
export function reason(error: unknown) {
  switch ((error as { status?: number })?.status) {
    case 400: case 422: return 'Dữ liệu chưa hợp lệ. Kiểm tra mã, kiểu trường, công thức và các liên kết.';
    case 403: return 'Bạn không có quyền thực hiện thao tác này.';
    case 404: return 'Không tìm thấy dữ liệu hoặc tính năng chưa được bật.';
    case 409: return 'Phiên bản đã thay đổi hoặc dữ liệu bị trùng. Kiểm tra và tải lại trước khi tiếp tục.';
    default: return 'Không thể hoàn thành thao tác. Kiểm tra kết nối và thử lại.';
  }
}
export function useApplicationNavigation(authenticated: boolean) {
  const { scope, fetchJson } = useScope();
  const enabled = authenticated && process.env.NEXT_PUBLIC_APPLICATIONS_ENABLED === 'true';
  const query = useQuery({
    queryKey: [...scope, 'catalog'], queryFn: studioApi(fetchJson).catalog,
    enabled, retry: false, staleTime: 30000, gcTime: 0,
  });
  return enabled && query.isSuccess && (query.data?.canCreate === true || (query.data?.apps?.length ?? 0) > 0);
}

export function useCatalog() {
  const { scope, fetchJson } = useScope();
  const api = studioApi(fetchJson);
  const client = useQueryClient();
  const catalog = useQuery({ queryKey: [...scope, 'catalog'], queryFn: api.catalog, retry: false });
  const create = useMutation({ mutationFn: api.create, retry: false, onSuccess: async () => {
    toast.success('Đã tạo ứng dụng');
    await client.invalidateQueries({ queryKey: [...scope, 'catalog'] });
  } });
  return { catalog, create };
}
export function useWorkspace(app: App) {
  const { scope, fetchJson, userId } = useScope();
  const api = studioApi(fetchJson);
  const client = useQueryClient();
  const queryKey = [...scope, app.id, app.environment, 'workspace'];
  const workspace = useQuery({ queryKey, queryFn: () => api.open(app), retry: false, gcTime: 0 });
  const action = useMutation({ mutationFn: (command: Command) => api.change(app, command), retry: false,
    onSuccess: async (_, command) => {
      toast.success(messages[command.action]);
      await client.invalidateQueries({ queryKey: scope });
    },
  });
  const download = useMutation({ mutationFn: () => api.download(app), retry: false,
    onSuccess: manifest => {
      const href = URL.createObjectURL(new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = href; link.download = app.code + '.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      toast.success('Đã tải cấu hình ứng dụng');
    },
  });
  return { workspace, action, userId, download };
}
export function useDependencies(app: App) {
  const { scope, fetchJson, hasPermission } = useScope();
  const canRead = hasPermission('document_type_release:read') && hasPermission('document_types:read');
  const query = useQuery({ queryKey: [...scope, app.id, app.environment, 'dependencies'],
    queryFn: studioApi(fetchJson).dependencies, enabled: canRead, retry: false });
  return { query, canRead };
}
export function usePreview(app: App) {
  const { fetchJson } = useScope();
  return useMutation({ mutationFn: (body: { manifest: Manifest; entity: string; values: Values }) =>
    studioApi(fetchJson).preview(app, body), retry: false });
}
