import Link from 'next/link';
import { useI18n } from '@/components/providers/i18n-provider';
import { Badge } from '@/components/ui/badge';
import { AsyncErrorState, AsyncListSkeleton } from '@/components/ui/async-state';
import { getDocumentStatusMeta } from '@/lib/status-localization';
import type { useDocumentRevisions } from '../hooks/useDocumentRevisions';

type Props = { documentId: number; query: ReturnType<typeof useDocumentRevisions> };

export function RevisionHistory({ documentId, query }: Props) {
  const { t } = useI18n();
  if (query.isLoading) return <AsyncListSkeleton rows={2} label="Đang tải phiên bản" />;
  if (query.isError) return <AsyncErrorState message="Không thể tải lịch sử phiên bản" onRetry={() => void query.refetch()} />;
  const revisions = [...(query.data?.revisions ?? [])].sort((a, b) => b.revision_no - a.revision_no);
  return (
    <section aria-label="Lịch sử phiên bản" className="space-y-2">
      <h2 className="text-sm font-semibold">Lịch sử phiên bản</h2>
      {!revisions.length && <p className="text-sm text-slate-500">Chưa có phiên bản để hiển thị.</p>}
      {revisions.map(item => {
        const selected = item.id === documentId;
        const content = <>
          <span className="flex flex-wrap items-center gap-2">
            <strong>v{item.revision_no}</strong>
            <Badge variant="secondary" className={item.is_current ? 'bg-emerald-50 text-emerald-700' : ''}>
              {item.is_current ? 'Bản hiện hành' : item.is_superseded ? 'Đã thay thế' : getDocumentStatusMeta(item.status, t).label}
            </Badge>
            {selected && <span className="ml-auto text-xs font-medium text-blue-700">Đang xem</span>}
          </span>
          <span className="mt-2 block font-medium">{item.title}</span>
          <span className="mt-1 block text-xs text-slate-500">{item.owner?.full_name || item.owner?.email || 'Không rõ người tạo'} · {new Date(item.created_at).toLocaleDateString('vi-VN')}</span>
          {item.revision_comment && <span className="mt-2 block whitespace-pre-wrap text-xs text-slate-700">{item.revision_comment}</span>}
        </>;
        return selected
          ? <div key={item.id} aria-current="page" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm">{content}</div>
          : <Link key={item.id} href={`/documents/${item.id}/flow`} prefetch={false}
              className="block rounded-xl border p-3 text-sm hover:border-blue-300 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-500">{content}</Link>;
      })}
    </section>
  );
}
