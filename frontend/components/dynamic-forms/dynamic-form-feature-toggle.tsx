'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useDynamicFormCapabilities } from './use-dynamic-form-capabilities';

export function DynamicFormFeatureToggle() {
  const { user, fetchJson } = useAuth();
  const queryClient = useQueryClient();
  const query = useDynamicFormCapabilities();
  const update = useMutation({
    mutationFn: (enabled: boolean) => fetchJson<{ dynamic_forms: boolean }>('/dynamic-form-capabilities', { method: 'PUT', body: JSON.stringify({ dynamic_forms: enabled }) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['dynamic-form-capabilities'] });
      toast.success('Đã cập nhật Dynamic Form cho workspace');
    },
    onError: (error: Error) => toast.error(error.message),
  });
  if (!['admin', 'super_admin'].includes(user?.role ?? '')) return null;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <Label htmlFor="workspace-dynamic-forms" className="text-sm font-semibold text-slate-900">Thiết kế biểu mẫu · Dynamic Form</Label>
        <p className="mt-1 text-sm text-slate-500">Bật để thiết kế form tại Cấu hình nghiệp vụ của từng loại văn bản. Tắt không xóa form hoặc hồ sơ đã tạo.</p>
        {query.isError && <p role="alert" className="mt-2 text-sm text-red-600">Không thể tải trạng thái tính năng. <Button type="button" size="sm" variant="ghost" onClick={() => query.refetch()}>Thử lại</Button></p>}
        {update.isError && <p role="alert" className="mt-2 text-sm text-red-600">Lưu không thành công. Trạng thái chưa thay đổi; vui lòng thử lại.</p>}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="text-sm text-slate-600" role="status">{query.isLoading ? 'Đang tải…' : update.isPending ? 'Đang lưu…' : query.isError ? 'Chưa xác định' : query.capabilities.dynamic_forms ? 'Đang bật' : 'Đang tắt'}</span>
        <Switch id="workspace-dynamic-forms" checked={query.capabilities.dynamic_forms} disabled={query.isLoading || query.isError || update.isPending} onCheckedChange={(enabled) => update.mutate(enabled)} />
      </div>
    </div>
  );
}
