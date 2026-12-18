import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Check, Picker } from '@/components/ui/field-controls';
import { skillKinds, type Kind } from './skills';
import { ProviderConnection } from './ProviderConnection';
import type { Connections, Credential, Policy, Profile } from './api';
import type { useSkillLibrary } from './useSkillLibrary';

type Props = Pick<ReturnType<typeof useSkillLibrary>, 'configure' | 'pending' | 'test'> & { connections?: Connections; policy: Policy; used: number };
export function ProviderSettings({ policy, connections, configure, pending, test, used }: Props) {
  const [draft, edit] = useState(policy);
  const [error, fail] = useState('');
  const [edited, mark] = useState(false);
  const [revision, bump] = useState(0);
  const dirty = edited || JSON.stringify(policy) !== JSON.stringify(draft);
  const change = (index: number, patch: Partial<Profile>) => edit({ ...draft,
    profiles: draft.profiles.map((p, i) => i === index ? { ...p, ...(p.connection ? { connection: { ...p.connection, enabled: false } } : {}), ...patch } : p) });
  async function commit(form: HTMLFormElement) {
    fail('');
    if (draft.profiles.some(p => !p.purposes.length)) return fail('Chọn ít nhất một tác vụ cho mỗi cấu hình.');
    if (new Set(draft.profiles.map(p => p.id)).size !== draft.profiles.length) return fail('Mã cấu hình phải khác nhau.');
    const data = new FormData(form);
    const credentials: Credential[] = [];
    draft.profiles.forEach(({ id }, i) => {
      const key = String(data.get('secret-' + i) ?? '');
      if (data.has('remove-' + i)) credentials.push({ id, key: null });
      else if (key) credentials.push({ id, key });
    });
    try { await configure(draft, credentials); } catch (e) { fail((e as Error).message); }
    finally { bump(n => n + 1); mark(false); }
  }
  return <details className="min-w-0 rounded-2xl border bg-white p-4 text-sm">
    <summary className="cursor-pointer font-medium">Nhà cung cấp và hạn mức · {policy.profiles.length} cấu hình · Đã dùng {used}/{policy.quota} lượt</summary>
    <form className="mt-3 space-y-4" onSubmit={e => { e.preventDefault(); void commit(e.currentTarget); }}>
      <p className="rounded-lg bg-slate-50 p-3">{connections?.enabled ? 'Máy chủ cho phép kết nối. Chỉ cấu hình đã bật mới gửi yêu cầu.' :
        'Kết nối ngoài đang tắt trên máy chủ. Bạn vẫn có thể chuẩn bị cấu hình.'}
        {connections && <> Hôm nay đã gọi {connections.usage.count}/{policy.quota} lượt · {(connections.usage.micros / 1e6).toFixed(6)} USD theo đơn giá đã nhập.</>}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Lượt kiểm tra đề xuất mỗi ngày (UTC)<Input type="number" min={0} max={10000} required value={draft.quota}
          onChange={e => edit({ ...draft, quota: Number(e.target.value) })} /></label>
        <label>Ngân sách dự kiến (cent USD)<Input type="number" min={0} max={1000000} required value={draft.budgetCents}
          onChange={e => edit({ ...draft, budgetCents: Number(e.target.value) })} /></label>
      </div>
      {draft.profiles.map((p, i) => <fieldset key={revision + ':' + i} disabled={pending} className="min-w-0 space-y-3 rounded-xl border p-3">
        <legend className="px-1 font-medium">Cấu hình {i + 1} · Yêu cầu nhà cung cấp không lưu dữ liệu</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <label>Mã cấu hình<Input required value={p.id} pattern="[A-Z][A-Z0-9_]{1,31}" maxLength={32} placeholder="AI_NOI_BO"
            onChange={e => change(i, { id: e.target.value.toUpperCase() })} /></label>
          <label>Vùng xử lý<Input required value={p.region} pattern="[a-z0-9\-]{2,32}" maxLength={32} placeholder="local"
            onChange={e => change(i, { region: e.target.value })} /></label>
          <div className="min-w-0">Giao thức<Picker label="Giao thức" value={p.protocol} items={{ chat: 'Chat Completions', messages: 'Messages' }}
            change={v => change(i, { protocol: v as Profile['protocol'], connection: undefined })} /></div>
        </div>
        <div className="grid sm:grid-cols-2">{(Object.keys(skillKinds) as Kind[]).map(k =>
          <Check key={k} label={skillKinds[k]} value={p.purposes.includes(k)}
            change={on => change(i, { purposes: on ? [...p.purposes, k] : p.purposes.filter(x => x !== k) })} />)}</div>
        {connections && <ProviderConnection profile={p} index={i} status={connections} original={policy.profiles.find(old => old.id === p.id)}
          change={patch => change(i, patch)} mark={() => mark(true)} />}
        <div className="flex flex-wrap gap-2">
          {p.connection?.enabled && connections?.enabled && <Button type="button" disabled={dirty || pending || test.isPending}
            onClick={() => test.mutate({ id: p.id, live: { version: policy.version,
              purpose: p.purposes.includes('APP_BRIEF_TO_DRAFT') ? 'APP_BRIEF_TO_DRAFT' : 'APP_SCHEMA_SUGGEST' } })}>Kiểm tra kết nối thật</Button>}
          <Button type="button" variant="outline" disabled={test.isPending || pending || JSON.stringify(p) !== JSON.stringify(policy.profiles[i])}
            onClick={() => test.mutate({ id: p.id })}>Kiểm tra mô phỏng</Button>
          <Button type="button" variant="ghost" onClick={() => { bump(n => n + 1); edit({ ...draft, profiles: draft.profiles.filter((_, j) => i !== j) }); }}>Bỏ cấu hình</Button>
        </div>
      </fieldset>)}
      {test.isPending && <p role="status">Đang kiểm tra…</p>}
      {test.isError && <p role="alert">Kiểm tra thất bại. Tải lại cấu hình và thử lại.</p>}
      {test.data && <p role="status">{test.data.profile} · {test.data.external ? 'Kết nối thành công' : 'Mô phỏng đạt'} · {test.data.elapsedMs} ms · {test.data.input + test.data.output} token</p>}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={draft.profiles.length >= 8 || pending}
          onClick={() => edit({ ...draft, profiles: [...draft.profiles, { id: '', protocol: 'chat', region: 'local', retention: 'none', purposes: ['APP_BRIEF_TO_DRAFT'] }] })}>Thêm nhà cung cấp</Button>
        <Button type="submit" disabled={pending || !dirty}>Lưu cấu hình AI</Button>
      </div>
    </form>
  </details>;
}
