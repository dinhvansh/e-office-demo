'use client';

import { ArrowLeft, History, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useI18n } from '@/components/providers/i18n-provider';
import { AsyncEmptyState, AsyncErrorState, AsyncListSkeleton } from '@/components/ui/async-state';
import { Button } from '@/components/ui/button';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';
import { useDocumentAudit } from '../hooks/useDocumentAudit';
import { AuditSummary } from '../components/AuditSummary';
import { AuditTimeline } from '../components/AuditTimeline';

export function DocumentAudit() {
  const { documentId } = useParams<{ documentId: string }>();
  const id = /^[1-9]\d*$/.test(documentId) ? Number(documentId) : 0;
  const { query, valid, denied, scope } = useDocumentAudit(id);
  const en = useI18n().locale === 'en';
  const title = (en ? 'Document history' : 'Nhật ký tài liệu') + (valid ? ' #' + id : '');
  const refresh = () => void query.refetch();
  return <div className="min-w-0 space-y-3">
    <DashboardHeaderPortal icon={History} title={title} mobileTitle={(en ? 'History' : 'Nhật ký') + (valid ? ' #' + id : '')}
      description={en ? 'Document access, approval and signing events' : 'Lịch sử truy cập, phê duyệt và ký tài liệu'}
      actions={valid && <div className="flex items-center gap-2">
        {query.isSuccess && <Button variant="outline" size="icon" disabled={query.isFetching} onClick={refresh} aria-label={en ? 'Refresh history' : 'Làm mới nhật ký'}><RefreshCw size={16} /></Button>}
        <Button variant="outline" asChild><Link href={`/documents/${id}/flow`}><ArrowLeft size={16} />{en ? 'Back to document' : 'Quay lại tài liệu'}</Link></Button>
      </div>} />
    {!valid ? <p role="alert">{en ? 'Invalid document ID.' : 'Mã tài liệu không hợp lệ.'}</p> :
      query.isPending ? <AsyncListSkeleton label={en ? 'Loading history' : 'Đang tải nhật ký'} /> :
      query.isError ? denied ? <p role="alert" className="rounded-xl border bg-white p-5 text-sm">
        {en ? 'Document history is unavailable or access was denied.' : 'Nhật ký không tồn tại hoặc bạn không có quyền xem.'}</p> :
        <AsyncErrorState message={en ? 'Could not load document history.' : 'Không thể tải nhật ký tài liệu.'} retryLabel={en ? 'Try again' : 'Thử lại'} onRetry={refresh} /> :
      !query.data.logs.length ? <AsyncEmptyState title={en ? 'No events yet' : 'Chưa có hoạt động'}
        description={en ? 'New events will appear here.' : 'Các hoạt động mới sẽ hiển thị tại đây.'} /> :
      <div key={scope} className="space-y-3">
        <AuditSummary {...query.data} />
        <AuditTimeline logs={query.data.logs} />
      </div>}
  </div>;
}
