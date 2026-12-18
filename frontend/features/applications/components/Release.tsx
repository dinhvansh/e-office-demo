import { useState } from 'react';
import { CheckCircle2, History, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDestructiveConfirmation } from '@/components/providers/destructive-confirmation-provider';
import { roles, type Workspace, type Role } from '../model/types';
import type { Command } from '../api/studio';
import { Picker, Labelled } from './Controls';

type Props = { data: Workspace; pending: boolean; submit: (cmd: Command) => Promise<unknown> };

export function Release({ data, pending, submit, dirty, userId }: Props & { dirty: boolean; userId?: number }) {
  const confirm = useDestructiveConfirmation();
  const { app, draft, diff, releases } = data;
  const canReview = app.role === 'REVIEWER';
  const publish = app.role === 'PUBLISHER';
  const author = userId === draft?.author_id;
  const action = publish ? 'Xuất bản' : 'Xác nhận kiểm tra';
  const blocked = !draft || dirty || author || !userId || diff?.compatible === false ||
    (publish ? !draft.reviewer_id || draft.reviewer_id === userId : !!draft.reviewer_id);
  return <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
    <section className="min-w-0 space-y-4 rounded-2xl border bg-white p-4">
      <div className="flex flex-wrap items-center gap-2"><ShieldCheck size={18} className="text-blue-600" /><h3 className="font-semibold">Điều kiện xuất bản</h3>
        <Badge variant="secondary">{!draft ? 'Chưa có bản nháp' : draft.reviewer_id ? 'Đã kiểm tra' : 'Chờ kiểm tra'}</Badge></div>
      {dirty && <p className="text-sm text-amber-700" role="status">Lưu chỉnh sửa để so sánh. Thông tin bên dưới thuộc phiên bản đã lưu.</p>}
      {draft && <>
        <dl className="space-y-2 text-sm">
          <div><dt className="text-slate-500">Bản nháp {draft.lock_version} · Người soạn #{draft.author_id}</dt>
            <dd className="mt-1 break-all rounded-lg bg-slate-50 p-3 font-mono text-xs">{draft.hash}</dd></div>
          <div><dt className="text-slate-500">Người kiểm tra</dt><dd>{draft.reviewer_id ? '#' + draft.reviewer_id : 'Cần người khác kiểm tra bản đã lưu.'}</dd></div>
        </dl>
        {data.aiProof && data.aiProof.outputHash === draft.hash && <details className="min-w-0 rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Đề xuất đã kiểm tra · Tương thích</summary>
          <div className="mt-2 space-y-1 break-all">
            <p>{data.aiProof.taskId} · v{data.aiProof.version} · {data.aiProof.profile} · Chính sách v{data.aiProof.policyVersion}</p>
            <p>Thêm vào {data.aiProof.entity} · {data.aiProof.fields.join(', ')}</p>
            <p>Đầu vào · {data.aiProof.inputHash}</p><p>Đầu ra · {data.aiProof.outputHash}</p>
            <p>Chi phí · {data.aiProof.costCents} cent USD</p>
          </div>
        </details>}
        <details className="min-w-0 rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Xem cấu hình đã lưu</summary>
          <pre tabIndex={0} className="mt-2 max-h-80 overflow-auto rounded-lg bg-slate-50 p-3 text-xs">{JSON.stringify(draft.manifest, null, 2)}</pre>
        </details>
        <h4 className="font-medium">Thay đổi so với bản đang dùng</h4>
        {!diff?.compatible && diff && <p role="alert" className="text-sm text-red-600">Thay đổi không tương thích. Hãy tạo bản nháp tương thích trước khi xuất bản.</p>}
        {diff?.changes.length ? <ul className="divide-y">{diff.changes.map((change, i) => <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <span className="min-w-0 break-all">{change.path}</span><Badge variant={change.breaking ? 'destructive' : 'secondary'}>{change.kind}</Badge>
        </li>)}</ul> : <p className="text-sm text-slate-500">{app.active_release_id ? 'Không có thay đổi.' : 'Lần phát hành đầu tiên.'}</p>}
        {(canReview || publish) && <div className="space-y-2">
          {author && <p className="text-sm text-amber-700">Người soạn không thể duyệt hoặc xuất bản chính bản nháp này.</p>}
          <Button disabled={pending || blocked} onClick={() => confirm({ title: action + ' ứng dụng?', targetName: app.name,
            description: 'Bản nháp ' + draft.lock_version + ' · ' + draft.hash.slice(0, 12) + (publish ? '. Phiên bản mới sẽ được áp dụng cho hồ sơ mới.' : '. Chỉ xác nhận sau khi đối chiếu cấu hình.'),
            confirmLabel: action, destructive: false }, () => submit({ action: publish ? 'publish' : 'review', body: { hash: draft.hash, lock_version: draft.lock_version } }))}>
            <CheckCircle2 />{action}</Button>
        </div>}
      </>}
    </section>
    <aside className="min-w-0 space-y-3 rounded-2xl border bg-white p-4">
      <h3 className="flex items-center gap-2 font-semibold"><History size={16} />Lịch sử phát hành</h3>
      {!releases.length && <p className="text-sm text-slate-500">Chưa có phiên bản.</p>}
      {releases.map(row => <div key={row.id} className="space-y-2 border-t pt-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">Phiên bản {row.version}
          {row.id === app.active_release_id && <Badge variant="secondary">Đang dùng</Badge>}</div>
        <p className="break-all font-mono text-xs text-slate-500">{row.hash}</p>
        {['OWNER', 'BUILDER'].includes(app.role) && row.id !== app.active_release_id &&
          <Button size="sm" variant="outline" disabled={pending || dirty} onClick={() => confirm({ title: 'Khôi phục thành bản nháp?',
            targetName: 'Phiên bản ' + row.version, description: 'Thay thế bản nháp hiện tại. Phiên bản đang dùng vẫn giữ nguyên cho đến khi được duyệt và xuất bản lại.',
            confirmLabel: 'Tạo bản nháp' }, () => submit({ action: 'rollback', body: {
              release_id: row.id, active_release_id: app.active_release_id, lock_version: draft?.lock_version ?? 0 } }))}>Khôi phục bản nháp</Button>}
      </div>)}
    </aside>
  </div>;
}

export function Members({ data, pending, submit }: Props) {
  const [id, setId] = useState('');
  const [role, setRole] = useState<Role | 'NONE'>('USER');
  const confirm = useDestructiveConfirmation();
  const choices = Object.fromEntries(Object.entries(roles).filter(([key]) => key !== 'OWNER'));
  const target = Number(id);
  const edit = data.members.find(item => item.user_id === target);
  return <section className="space-y-4 rounded-2xl border bg-white p-4">
    <h3 className="font-semibold">Thành viên trong môi trường này</h3>
    <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
      <Labelled label="Mã người dùng"><Input aria-label="Mã người dùng" inputMode="numeric" value={id} onChange={e => setId(e.target.value)} /></Labelled>
      <Labelled label="Vai trò"><Picker label="Vai trò" value={role} items={{ ...choices, NONE: 'Thu hồi quyền' }} change={key => setRole(key as Role | 'NONE')} /></Labelled>
      <Button disabled={pending || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(target) || target === data.app.owner_id ||
        role === edit?.role || (!edit && role === 'NONE')}
        onClick={() => confirm({ title: 'Cập nhật quyền thành viên?', targetName: '#' + id,
          description: data.app.name + ' · ' + data.app.environment + ' · ' + (role === 'NONE' ? 'Thu hồi quyền' : roles[role]),
          confirmLabel: 'Xác nhận', destructive: role === 'NONE' }, async () => {
          await submit({ action: 'members', body: { user_id: target, role } }); setId('');
        })}>Cập nhật quyền</Button>
    </div>
    <ul className="divide-y">{data.members.map(member => <li key={member.user_id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
      <span className="mr-auto">#{member.user_id}</span><Badge variant="secondary">{roles[member.role]}</Badge>
      {member.role !== 'OWNER' && <Button variant="ghost" size="sm" onClick={() => { setId(String(member.user_id)); setRole(member.role); }}>Đổi quyền</Button>}
    </li>)}</ul>
  </section>;
}
