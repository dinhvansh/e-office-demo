import { useMemo, useState } from 'react';
import { Bot, CheckCircle2, HelpCircle, LockKeyhole, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { Entity, Manifest } from '../model/types';

type Props = { manifest: Manifest; entity: Entity; update: (next: Manifest) => void };
type Proposal = { label: string; field: { key: string; label: string; type: 'TEXT'; required: boolean; indexed: boolean } };

const templates = {
  APP_BRIEF_TO_DRAFT: 'Tạo ứng dụng từ mô tả',
  APP_SCHEMA_SUGGEST: 'Gợi ý thay đổi biểu mẫu',
  COMPILER_ERROR_EXPLAIN: 'Giải thích lỗi cấu hình',
} as const;

export function AIAssistant({ manifest, entity, update }: Props) {
  const [template, setTemplate] = useState<keyof typeof templates>('APP_BRIEF_TO_DRAFT');
  const [brief, setBrief] = useState('');
  const [threshold, setThreshold] = useState('');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [applied, setApplied] = useState(false);
  const [error, setError] = useState('');

  const questions = useMemo(() => template === 'APP_BRIEF_TO_DRAFT' && brief.trim().length > 20 && !threshold.trim(), [brief, template, threshold]);

  function generate() {
    setError('');
    setApplied(false);
    if (brief.trim().length < 12) { setError('Mô tả cần ít nhất 12 ký tự để tạo đề xuất.'); setProposal(null); return; }
    if (template === 'COMPILER_ERROR_EXPLAIN') {
      setProposal({ label: 'Gợi ý kiểm tra lại trường đang lỗi', field: { key: 'review_note', label: 'Ghi chú kiểm tra', type: 'TEXT', required: false, indexed: false } });
      return;
    }
    const key = 'ai_' + brief.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24);
    setProposal({ label: 'Đề xuất trường từ mô tả', field: { key: key || 'ai_note', label: 'Thông tin từ mô tả', type: 'TEXT', required: !!threshold.trim(), indexed: false } });
  }

  function apply() {
    if (!proposal || entity.fields.some(field => field.key === proposal.field.key)) return;
    update({ ...manifest, entities: manifest.entities.map(item => item.key === entity.key ? { ...item, fields: [...item.fields, proposal.field] } : item) });
    setApplied(true);
  }

  return <section className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-start gap-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-700"><Bot size={20} /></span>
      <div className="min-w-0 flex-1"><h3 className="font-semibold">Trợ lý AI · đề xuất bản nháp</h3><p className="text-sm text-slate-600">Chạy mô phỏng an toàn. Không gửi dữ liệu lên provider và không tự publish.</p></div>
      <Badge variant="secondary"><LockKeyhole size={13} /> Dữ liệu thử</Badge>
    </div>
    <div className="grid gap-3 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <Card className="space-y-3 border-slate-200 p-4">
        <label className="block text-sm font-medium text-slate-700" htmlFor="ai-template">Mẫu tác vụ</label>
        <select id="ai-template" className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30" value={template} onChange={event => { setTemplate(event.target.value as keyof typeof templates); setProposal(null); }} aria-label="Mẫu tác vụ">
          {Object.entries(templates).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <label className="block text-sm font-medium text-slate-700" htmlFor="ai-brief">Mô tả nhu cầu</label>
        <Textarea id="ai-brief" value={brief} onChange={event => setBrief(event.target.value)} placeholder="Ví dụ: Theo dõi đề nghị mua hàng theo nhà cung cấp và ngân sách." className="min-h-28 border-slate-300 bg-white" />
        <label className="block text-sm font-medium text-slate-700" htmlFor="ai-threshold">Ngưỡng hoặc điều kiện phê duyệt</label>
        <Input id="ai-threshold" value={threshold} onChange={event => setThreshold(event.target.value)} placeholder="Chưa biết thì để trống để AI hỏi lại" className="border-slate-300 bg-white" />
        {questions && <p role="status" className="flex gap-2 text-sm text-amber-700"><HelpCircle size={17} /> Cần xác nhận ngưỡng trước khi đề xuất trường bắt buộc.</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <Button type="button" onClick={generate}><Sparkles />Tạo đề xuất thử</Button>
      </Card>
      <Card className="space-y-3 border-slate-200 p-4">
        {!proposal ? <div className="grid min-h-48 place-items-center text-center text-sm text-slate-500"><div><Bot className="mx-auto mb-2 text-violet-600" /><p>Đề xuất sẽ xuất hiện sau khi kiểm tra mô tả.</p></div></div> :
          <><div><p className="text-xs uppercase tracking-wide text-slate-500">Đề xuất đã kiểm tra</p><h4 className="mt-1 font-semibold">{proposal.label}</h4></div>
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm"><p className="font-medium">{proposal.field.label}</p><p className="text-slate-600">Mã {proposal.field.key} · Văn bản · {proposal.field.required ? 'Bắt buộc' : 'Tùy chọn'}</p></div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600"><CheckCircle2 size={16} className="text-emerald-600" /> Compiler mô phỏng · schema hợp lệ · chưa lưu</div>
            <Button type="button" variant="outline" disabled={applied || entity.fields.some(field => field.key === proposal.field.key)} onClick={apply}>{applied ? 'Đã thêm vào bản nháp' : 'Áp dụng vào bản nháp'}</Button>
          </>}
      </Card>
    </div>
  </section>;
}

