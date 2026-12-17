import dayjs from 'dayjs';
import { useI18n } from '@/components/providers/i18n-provider';
import type { AuditReport } from '../api/documentAudit';

export function AuditSummary({ summary, logs }: AuditReport) {
  const en = useI18n().locale === 'en';
  const labels = en ? ['Views', 'Downloads', 'Signed views', 'Signed downloads', 'Attachments', 'Approvals', 'Rejections']
    : ['Lượt mở', 'Lượt tải', 'Mở bản đã ký', 'Tải bản đã ký', 'Tải đính kèm', 'Phê duyệt', 'Từ chối duyệt'];
  const totals = [summary.totalViews, summary.totalDownloads, summary.totalSignedViews, summary.totalSignedDownloads,
    summary.totalAttachmentDownloads, logs.filter(log => log.event === 'workflow.approval.approved').length,
    logs.filter(log => log.event === 'workflow.approval.rejected').length];
  return <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
    <dl className="grid grid-cols-3 gap-3 p-4 sm:grid-cols-4 xl:grid-cols-7">
      {totals.map((count, index) => <div key={labels[index]}>
        <dt className="text-xs text-slate-600">{labels[index]}</dt>
        <dd className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{count}</dd>
      </div>)}
    </dl>
    <details className="border-t text-sm">
      <summary className="cursor-pointer px-4 py-3 font-medium text-blue-700">
        {en ? 'Activity by user' : 'Thống kê theo người dùng'} ({summary.viewers.length})
      </summary>
      {!summary.viewers.length ? <p className="p-4 text-slate-600">{en ? 'No views or downloads yet.' : 'Chưa có lượt mở hoặc tải.'}</p> :
        <ul className="divide-y border-t">
          {summary.viewers.map((viewer, index) => <li key={index} className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_2fr]">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <p className="font-medium">{viewer.full_name || viewer.email || (en ? 'Unknown user' : 'Người dùng không xác định')}</p>
              {viewer.full_name && viewer.email && <p className="text-xs text-slate-500">{viewer.email}</p>}
              <p className="text-xs text-slate-500">{en ? 'Last activity' : 'Lần cuối'} · {viewer.lastActivityAt ? dayjs(viewer.lastActivityAt).format('DD/MM/YYYY HH:mm:ss') : '—'}</p>
            </div>
            <dl className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {[viewer.views, viewer.downloads, viewer.signedViews, viewer.signedDownloads, viewer.attachmentDownloads].map((value, i) =>
                <div key={labels[i]}><dt className="text-xs text-slate-600">{labels[i]}</dt><dd className="font-medium">{value}</dd></div>)}
            </dl>
          </li>)}
        </ul>}
    </details>
  </section>;
}
