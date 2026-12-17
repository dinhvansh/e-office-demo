'use client';

import { DatabaseZap, RefreshCw } from 'lucide-react';
import { useDocumentSync } from '@/features/integrations';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AsyncErrorState, AsyncStatus } from '@/components/ui/async-state';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

const states: Record<string, string> = {
  SUCCEEDED: 'Thành công', SYNCED: 'Đã đồng bộ', PROCESSING: 'Đang xử lý', PENDING: 'Đang chờ', PAUSED: 'Tạm dừng',
  RETRYABLE_FAILED: 'Có thể thử lại', UNKNOWN_COMMIT: 'Chưa rõ kết quả', RECONCILIATION_REQUIRED: 'Cần đối soát', PERMANENT_FAILED: 'Đã dừng do lỗi',
};
const steps: Record<string, string> = {
  CREATE_EXTERNAL_DOCUMENT: 'Tạo chứng từ', PERSIST_EXTERNAL_REFERENCES: 'Lưu mã tham chiếu', UPLOAD_FINAL_PDF: 'Gửi PDF hoàn tất',
};

export function DocumentIntegrationStatus({ documentId }: { documentId: number }) {
  const { query, recovery, action } = useDocumentSync(documentId);
  if (query.isLoading) return <AsyncStatus message="Đang tải trạng thái ERP" />;
  if (query.isError) return <AsyncErrorState message="Không thể tải trạng thái ERP" onRetry={() => query.refetch()} />;
  const status = query.data;
  if (!status) return null;
  const uncertain = ['UNKNOWN_COMMIT', 'RECONCILIATION_REQUIRED'].includes(status.status);
  const label = action === 'retry' ? 'Thử lại bước lỗi' : 'Đối soát với ERP';
  return <Card className="min-w-0 border-cyan-200 [overflow-wrap:anywhere]">
    <CardHeader>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2"><DatabaseZap className="h-5 w-5 text-cyan-700" />Đồng bộ ERP</CardTitle>
        <Badge variant="outline">{states[status.status] ?? status.status}</Badge>
      </div>
      <CardDescription>{uncertain ? 'Cần tra cứu chứng từ trên ERP trước khi xử lý tiếp.' : 'Theo dõi kết quả từng bước đồng bộ.'}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
      <div className="grid gap-2 md:grid-cols-3">{status.steps.map(step =>
        <div key={step.id} className="min-w-0 rounded-lg border border-slate-200 p-3">
          <p className="text-sm font-semibold text-slate-700">{steps[step.step_type] ?? step.step_type}</p>
          <p className="mt-1 text-xs text-slate-600">{states[step.status] ?? step.status} · {step.attempt_count} lần</p>
          {step.last_error_code && <p className="mt-2 text-xs text-red-700">{step.last_error_code}</p>}
        </div>)}</div>
      {status.references.length > 0 && <div className="flex flex-wrap gap-2">{status.references.map(reference =>
        <Badge key={reference.id} variant="outline" className="max-w-full whitespace-normal bg-white py-1.5">
          {reference.reference_key} · {['USER_VISIBLE', 'OPERATOR_ONLY'].includes(reference.classification) ? reference.reference_value : '••••••'}
        </Badge>)}</div>}
      {status.last_error_code && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{status.last_error_code}</p>}
      {!!status.history?.length && <details className="text-sm">
        <summary className="cursor-pointer font-medium">Các lần đồng bộ trước ({status.history.length})</summary>
        <ul className="divide-y">{status.history.map(item => <li key={item.id} className="py-2">
          {new Date(item.updated_at).toLocaleString('vi-VN')} · {states[item.status] ?? item.status} · {item.attempt_count} lần
          {item.last_error_code && <p className="text-xs text-red-700">{item.last_error_code}</p>}
        </li>)}</ul>
      </details>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={query.isFetching || recovery.isPending} onClick={() => query.refetch()}>
          <RefreshCw className="mr-2 h-4 w-4" />Cập nhật trạng thái
        </Button>
        {action && <Dialog key={status.id + '-' + action + '-' + status.updated_at}>
          <DialogTrigger asChild><Button disabled={recovery.isPending || query.isFetching}>{recovery.isPending ? 'Đang xếp hàng…' : label}</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader className="pr-10"><DialogTitle>{label}?</DialogTitle>
              <DialogDescription>{action === 'retry' ? 'Hệ thống sẽ xếp hàng xử lý lại bước đồng bộ bị lỗi.' : 'Hệ thống sẽ tra cứu kết quả trên ERP trước khi tiếp tục. Thao tác này không tạo lại chứng từ.'}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline">Hủy</Button></DialogClose>
              <DialogClose asChild><Button disabled={recovery.isPending || query.isFetching} onClick={() => recovery.mutate({ id: status.id, action })}>Xác nhận</Button></DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>}
      </div>
    </CardContent>
  </Card>;
}
