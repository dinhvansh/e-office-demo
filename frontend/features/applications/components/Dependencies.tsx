import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { AsyncErrorState, AsyncListSkeleton } from '@/components/ui/async-state';
import { Button } from '@/components/ui/button';
import { useDependencies, reason } from '../hooks/useStudio';
import type { Manifest, App } from '../model/types';
import { Check, Labelled, Picker } from './Controls';

const kinds = [
  ['workflowRef', 'workflow', 'Quy trình phê duyệt'],
  ['documentTemplateRef', 'documentTemplate', 'Mẫu Word và vị trí ký'],
  ['integrationRef', 'integration', 'Ánh xạ ERP'],
] as const;
export function Dependencies({ manifest, app, update }: { manifest: Manifest; app: App; update: (next: Manifest) => void }) {
  const { canRead, query } = useDependencies(app);
  const items = query.data ?? [];
  const ref = manifest.workflowRef ?? manifest.documentTemplateRef ?? manifest.integrationRef;
  const selected = items.find(item => 'release:' + item.id === ref);
  return <section className="space-y-4 rounded-2xl border bg-white p-4">
    <h3 className="font-semibold">Liên kết với loại văn bản</h3>
    <p className="max-w-2xl text-sm text-slate-600">Chọn một phiên bản đã phát hành. Cấu hình được tham chiếu theo phiên bản đã chọn. Lưu hồ sơ riêng lẻ không khởi chạy quy trình hoặc gửi dữ liệu tới ERP.</p>
    {!canRead ? <p role="status" className="text-sm">Cần quyền xem loại văn bản và phiên bản phát hành.</p> :
      query.isLoading ? <AsyncListSkeleton /> : query.isError ? <AsyncErrorState message={reason(query.error)} onRetry={() => void query.refetch()} /> :
      <div className="max-w-xl space-y-3">
        <Labelled label="Phiên bản văn bản"><Picker label="Phiên bản văn bản" value={ref ?? '-'}
          items={{ '-': 'Không liên kết', ...Object.fromEntries(items.map(item => ['release:' + item.id, item.name + ' · v' + item.version_no])) }}
          change={value => {
            const row = items.find(item => 'release:' + item.id === value);
            update({ ...manifest, workflowRef: row?.workflow ? value : undefined, documentTemplateRef: row?.documentTemplate ? value : undefined,
              integrationRef: row?.integration ? value : undefined });
          }} /></Labelled>
        {!items.length && <p className="text-sm text-slate-500">Chưa có phiên bản phù hợp.</p>}
        {ref && !selected && <p role="alert" className="text-sm text-amber-700">Liên kết không còn khả dụng. Chọn lại trước khi lưu.</p>}
        {selected && <>
          {kinds.map(([key, available, title]) => <Check key={key} label={title} value={!!manifest[key]}
            disabled={!selected[available]} change={on => update({ ...manifest, [key]: on ? ref : undefined })} />)}
          <Button variant="outline" asChild><Link href={'/document-types/' + selected.document_type_id + '/configure'} target="_blank" rel="noopener noreferrer">
            Mở cấu hình văn bản<ExternalLink /></Link></Button>
        </>}
      </div>}
  </section>;
}
