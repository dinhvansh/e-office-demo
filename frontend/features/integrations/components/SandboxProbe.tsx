'use client';

import { Button } from '@/components/ui/button';
import { InlineActionFeedback } from '@/components/ui/async-state';
import { useSandboxProbe } from '../hooks/useOperations';

export function SandboxProbe({ connectionId }: { connectionId: number }) {
  const probe = useSandboxProbe(connectionId);
  return <div className="space-y-2 border-t border-slate-100 pt-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-slate-600">Chỉ kiểm tra kết nối đến sandbox đã được duyệt. Không gửi dữ liệu hồ sơ.</p>
      <Button type="button" variant="outline" size="sm" disabled={probe.isPending} onClick={() => probe.mutate()}>
        {probe.isPending ? 'Đang kiểm tra…' : 'Kiểm tra sandbox'}
      </Button>
    </div>
    <InlineActionFeedback success={probe.data?.reachable ? 'Đã kết nối với sandbox.' : null}
      error={probe.isError ? 'Không thể kiểm tra. Xác minh quyền và cấu hình sandbox.'
        : probe.data?.reachable === false ? 'Sandbox chưa phản hồi thành công. Hãy kiểm tra lại kết nối.' : null} />
  </div>;
}
