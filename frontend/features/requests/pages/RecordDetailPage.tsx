'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Files } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { useDynamicFormCapabilities } from '@/components/dynamic-forms/use-dynamic-form-capabilities';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';
import { AsyncErrorState, AsyncListSkeleton } from '@/components/ui/async-state';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { RequestProgress } from '@/features/workspace/RequestProgress';
import { formatRecordTime, recordStates, type RecordDetail } from '../model/records';

const results: Record<string, string> = {
  PENDING: 'Đang chờ', PROCESSING: 'Đang tạo', READY: 'Đã tạo',
  RETRYABLE_FAILED: 'Chờ thử lại', PERMANENT_FAILED: 'Không thành công',
  SUPERSEDED: 'Đã thay thế', CANCELLED: 'Đã hủy',
};

function RecordHistory({ item }: { item: RecordDetail }) {
  const events = [{ key: 'created', time: item.created_at, label: 'Tạo bản nháp' }];
  for (const run of item.generation_runs) {
    const type = run.purpose === 'OFFICIAL' ? 'PDF chính thức' : 'PDF xem trước';
    const pages = run.output_page_count ? ' · ' + run.output_page_count + ' trang' : '';
    events.push({ key: 'pdf-' + run.id, time: run.created_at, label: type + ' · ' + (results[run.status] ?? run.status) + pages });
  }
  if (item.materialized_at) events.push({ key: 'document', time: item.materialized_at, label: 'Tạo tài liệu' });
  if (item.cancelled_at) events.push({ key: 'cancel', time: item.cancelled_at, label: 'Hủy hồ sơ' });
  if (item.status === 'SUPERSEDED') events.push({ key: 'replaced', time: item.updated_at, label: 'Đã thay thế' });
  return (
    <Card className="space-y-4 p-5 shadow-sm">
      <h2 className="font-semibold">Lịch sử hồ sơ</h2>
      <ol className="ml-2 border-l border-slate-200">
        {events.sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).map(event => (
          <li key={event.key} className="relative pb-5 pl-5 last:pb-0">
            <span className="absolute -left-1.5 top-1 size-3 rounded-full border-2 border-white bg-blue-600 ring-1 ring-blue-200" />
            <p className="text-sm font-medium">{event.label}</p>
            <time dateTime={event.time} className="text-xs text-muted-foreground">{formatRecordTime(event.time)}</time>
          </li>
        ))}
      </ol>
      {item.generation_runs.length === 10 && <p className="text-xs text-muted-foreground">Hiển thị 10 lần tạo PDF gần nhất.</p>}
    </Card>
  );
}

export function RecordDetailPage() {
  const id = Number(useParams<{ id: string }>().id);
  const { fetchJson, tenant, user, hasPermission } = useAuth();
  const allowed = hasPermission('documents:create');
  const flags = useDynamicFormCapabilities(allowed);
  const enabled = allowed && flags.capabilities.dynamic_forms && !flags.isError && Number.isSafeInteger(id) && id > 0;
  const detail = useQuery({
    queryKey: ['my-record', tenant?.id, user?.id, id],
    queryFn: () => fetchJson<RecordDetail>('/form-instances/mine/' + id),
    enabled, retry: false,
    refetchInterval: state => ['GENERATING', 'GENERATION_PENDING'].includes(state.state.data?.status ?? '') ? 5000 : false,
  });
  const item = detail.data;
  const canRead = hasPermission('documents:read');
  const pending = item?.status === 'GENERATION_PENDING' || item?.status === 'GENERATING';
  return (
    <div className="min-w-0 space-y-4 pb-20">
      <DashboardHeaderPortal icon={Files} title="Chi tiết hồ sơ" description="Thông tin và lịch sử xử lý" />
      <Button variant="outline" asChild><Link href="/requests"><ArrowLeft className="mr-2 size-4" />Hồ sơ của tôi</Link></Button>
      {flags.isLoading || detail.isLoading ? <AsyncListSkeleton /> : flags.isError ? (
        <AsyncErrorState message="Không thể kiểm tra cấu hình." onRetry={() => void flags.refetch()} />
      ) : !enabled || detail.isError || !item || item.id !== id ? (
        <AsyncErrorState message="Không tìm thấy hồ sơ hoặc bạn không có quyền xem."
          onRetry={() => void (enabled ? detail.refetch() : flags.refetch())} />
      ) : (
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
          <Card className="min-w-0 space-y-4 p-5 shadow-sm">
            <Badge variant="secondary">{recordStates[item.status]}</Badge>
            <h2 className="break-words text-xl font-semibold">{item.document_type.name} · #{item.id}</h2>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              {[
                ['Mã biểu mẫu', item.document_type.code], ['Phiên bản mẫu', item.release.version_no],
                ['Lần sửa đổi', item.revision_no], ['Cập nhật', formatRecordTime(item.updated_at)],
              ].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt>
                <dd className="break-words font-medium">{value}</dd></div>)}
            </dl>
            <div className="flex flex-wrap gap-2">
              {item.document_id && canRead && (
                <Button asChild><Link href={'/documents/' + item.document_id + '/flow'} prefetch={false}>Xem tiến trình và tệp</Link></Button>
              )}
              <Button variant={item.document_id || pending || item.status === 'CANCELLED' || item.status === 'SUPERSEDED' ? 'outline' : 'default'} asChild>
                <Link href={'/requests/drafts/' + item.id} prefetch={false}>
                  {item.status === 'DRAFT' ? 'Tiếp tục nhập' : item.status === 'READY' ? 'Tiếp tục tạo tài liệu' :
                    item.status === 'GENERATION_FAILED' ? 'Kiểm tra lỗi PDF' : 'Xem biểu mẫu và chứng từ'}
                </Link>
              </Button>
            </div>
          </Card>
          <RecordHistory item={item} />
          {canRead && item.document_id && <RequestProgress task={{ document_id: item.document_id, document_title: item.document_type.name }} />}
        </div>
      )}
    </div>
  );
}
