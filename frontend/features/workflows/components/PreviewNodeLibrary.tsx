import { Globe, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { PreviewNode, usePreviewNodes } from '../hooks/usePreviewNodes';
import { VariableInput } from './VariableInput';
import { simulateNodes, type Simulation, type SourceContext } from '../model/previewVariables';
import type { WorkflowBlock } from '../model/configuration';

const types = { https: { icon: Globe, name: 'Gọi API (HTTPS)' }, email: { icon: Mail, name: 'Gửi email' } };
export function PreviewNodeLibrary({ source, workflowId, blocks, selectedId, controller }: {
  source?: SourceContext; workflowId: number; blocks: WorkflowBlock[]; selectedId: number | null; controller: ReturnType<typeof usePreviewNodes>;
}) {
  const { draft, nodes, edit, apply, remove, close } = controller;
  const available = blocks.filter(block => block.id > 0);
  const anchor = available.find(block => block.id === selectedId) ?? available.at(-1);
  const https = draft?.kind === 'https';
  const editing = nodes.some(node => node.id === draft?.id);
  const withBody = draft && (!https || !['GET', 'DELETE'].includes(draft.method));
  const candidate = !draft ? nodes : editing ? nodes.map(n => n.id === draft.id ? draft : n) : [...nodes, draft];
  const simulated = simulateNodes(blocks, candidate, source);
  const preview = draft && simulated.get(draft.id);
  const users = draft ? nodes.filter(node => node.id !== draft.id && [node.subject, node.body].some(text => text.includes('api.' + draft.id + '.'))) : [];
  const invalidDependent = users.find(n => simulated.get(n.id)?.error);
  const error = (() => {
    if (!draft) return '';
    if (!available.some(block => block.id === draft.blockId)) return 'Chọn khối đã lưu để đặt bước này.';
    if (https) {
      try {
        const url = new URL(draft.destination);
        if (url.protocol !== 'https:' || url.username || url.password) return 'Dùng URL HTTPS không chứa thông tin đăng nhập.';
      } catch { return 'Nhập địa chỉ bắt đầu bằng https://'; }
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.destination) || !draft.subject.trim() || !draft.body.trim()) {
      return 'Nhập địa chỉ email, tiêu đề và nội dung thư.';
    }
    if (preview?.error) return preview.error;
    if (invalidDependent) return 'Thay đổi làm mất dữ liệu của bước ' + (invalidDependent.name || invalidDependent.destination) + '. Hãy sửa liên kết trước.';
    return '';
  })();
  return <section className="mt-4 space-y-2 border-t pt-3">
    <h3 className="text-sm font-semibold">Tự động hóa · Mô phỏng</h3>
    {(['https', 'email'] as const).map(kind => {
      const { icon: Icon, name } = types[kind];
      return <Button key={kind} variant="outline" className="w-full justify-start gap-2" disabled={!anchor}
        onClick={() => anchor && edit({ id: controller.nextId(), workflowId, blockId: anchor.id, kind, name: '', response: '{}', method: 'GET', destination: '', subject: '', body: '' })}>
        <Icon className="h-4 w-4 text-blue-600" />{name}
      </Button>;
    })}
    <p className="text-xs leading-5 text-slate-600">{anchor ? 'Chỉ dùng trong phiên chạy thử. Không lưu cùng quy trình.' : 'Cần một khối đã lưu để thử.'}</p>
    {nodes.filter(node => !available.some(block => block.id === node.blockId)).map(node =>
      <Button key={node.id} variant="outline" className="h-auto whitespace-normal" onClick={() => edit(node)}>{types[node.kind].name} · Chọn lại khối</Button>)}
    {draft && <Dialog open onOpenChange={open => { if (!open) close(); }}>
      <DialogContent className="max-w-2xl gap-3 [&>*]:min-w-0">
        <DialogHeader><DialogTitle>{types[draft.kind].name}</DialogTitle>
          <DialogDescription>Chỉ mô phỏng sau khi khối hoàn tất. Không nhập khóa, mật khẩu hoặc dữ liệu thật.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1 text-sm font-medium">Đặt sau khối
          <Select value={available.some(block => block.id === draft.blockId) ? String(draft.blockId) : ''} onValueChange={value => edit({ ...draft, blockId: Number(value) })}>
            <SelectTrigger aria-label="Đặt sau khối"><SelectValue placeholder="Chọn khối" /></SelectTrigger>
            <SelectContent>{available.map(block => <SelectItem key={block.id} value={String(block.id)}>{block.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {https && <label className="text-sm font-medium">Tên bước API
          <Input value={draft.name} placeholder="Ví dụ · Lấy ngân sách" maxLength={70} onChange={e => edit({ ...draft, name: e.target.value })} /></label>}
        {https && <Select value={draft.method} onValueChange={method => edit({ ...draft, method })}>
          <SelectTrigger aria-label="Phương thức HTTP"><SelectValue /></SelectTrigger>
          <SelectContent>{['GET','POST','PUT','PATCH','DELETE'].map(method => <SelectItem key={method} value={method}>{method}</SelectItem>)}</SelectContent>
        </Select>}
        <label className="text-sm font-medium">{https ? 'URL HTTPS' : 'Email người nhận'}
          <Input type={https ? 'url' : 'email'} autoComplete="off" placeholder={https ? 'https://example.com/api' : 'travel@example.com'} value={draft.destination}
            onChange={event => edit({ ...draft, destination: event.target.value.trim() })} /></label>
        {!https && <VariableInput label="Tiêu đề thư" singleLine variables={preview?.variables ?? []}
          value={draft.subject} onChange={subject => edit({ ...draft, subject })} />}
        {withBody && <VariableInput label={https ? 'Nội dung yêu cầu (JSON, tùy chọn)' : 'Nội dung thư'} json={https}
          variables={preview?.variables ?? []} value={draft.body} onChange={body => edit({ ...draft, body })} />}
        {https && <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-semibold">Phản hồi mẫu cho bước sau</summary>
          <p className="my-2 text-xs text-slate-600">Nhập JSON mẫu để các bước sau chọn được từng trường. Mã phản hồi giả lập là 200.</p>
          <Textarea aria-label="Phản hồi mẫu" className="font-mono text-xs" value={draft.response}
            onChange={event => edit({ ...draft, response: event.target.value })} />
        </details>}
        {preview && !preview.error && (preview.body || preview.subject) && <section className="rounded-lg border bg-slate-50 p-3 text-sm">
          <h4 className="font-semibold">Xem trước sau khi thay biến</h4>
          {preview.subject && <p className="mt-1 [overflow-wrap:anywhere]">{preview.subject}</p>}
          <pre data-testid="resolved-body" className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap text-xs [overflow-wrap:anywhere]">{https && preview.body ? JSON.stringify(JSON.parse(preview.body), null, 2) : preview.body}</pre>
        </section>}
        {error && (draft.destination || preview?.error) && <p role="alert" className="text-sm text-red-700">{preview?.error || error}</p>}
        {!!users.length && <p className="text-xs text-slate-600">Đang cấp dữ liệu cho {users.map(n => n.name || n.destination).join(', ')}. Gỡ liên kết trước khi xóa.</p>}
        <DialogFooter>
          {editing && <Button variant="ghost" disabled={!!users.length} onClick={() => remove(draft.id)}>Xóa bước thử</Button>}
          <Button variant="outline" onClick={close}>Hủy</Button>
          <Button disabled={!!error} onClick={() => apply({ ...draft, body: withBody ? draft.body : '' })}>{editing ? 'Cập nhật' : 'Thêm vào bản thử'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>}
  </section>;
}

export function PreviewNodeCard({ node, edit, ready, simulation }: { node: PreviewNode; simulation?: Simulation; edit?: (node: PreviewNode) => void; ready?: boolean }) {
  const { icon: Icon, name } = types[node.kind];
  const detail = node.kind === 'https' ? node.method + ' ' + node.destination : node.destination + ' · ' + (ready && simulation ? simulation.subject : node.subject);
  const content = <><span className="flex items-center gap-2 font-semibold text-blue-800"><Icon size={16} />{node.name || name}</span>
    <span className="mt-1 block text-xs text-slate-600 [overflow-wrap:anywhere]">{detail}</span></>;
  return edit ? <button className="ml-3 w-48 rounded-xl border-2 border-dashed border-blue-300 bg-white p-3 text-left text-sm" onClick={() => edit(node)}>
    {content}<span className="text-xs text-blue-700">Chỉ mô phỏng · Sửa</span>
  </button> : <div className="mt-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm">
    {content}<p role="status" className="mt-1">{ready ? simulation?.error || 'Đã mô phỏng · Không gửi thật' : 'Chờ khối hoàn tất'}</p>
    {ready && !simulation?.error && simulation?.body && <pre className="mt-2 whitespace-pre-wrap text-xs [overflow-wrap:anywhere]">{simulation.body}</pre>}
  </div>;
}
