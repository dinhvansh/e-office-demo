import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Check, Picker } from '@/components/ui/field-controls';
import { skillKinds, type Kind } from './skills';
import type { Policy, Profile } from './api';
import type { useSkillLibrary } from './useSkillLibrary';

type Props = Pick<ReturnType<typeof useSkillLibrary>, 'save' | 'pending' | 'test'> & { policy: Policy; used: number };
export function ProviderSettings({ policy, save, pending, test, used }: Props) {
  const [draft, edit] = useState(policy);
  const [error, fail] = useState('');
  const change = (index: number, patch: Partial<Profile>) => edit({ ...draft,
    profiles: draft.profiles.map((p, i) => i === index ? { ...p, ...patch } : p) });
  async function commit() {
    fail('');
    if (draft.profiles.some(p => !p.purposes.length)) return fail('Chọn ít nhất một tác vụ cho mỗi cấu hình.');
    if (new Set(draft.profiles.map(p => p.id)).size !== draft.profiles.length) return fail('Mã cấu hình phải khác nhau.');
    try { await save(draft); } catch (e) { fail((e as Error).message); }
  }
  return <details className="min-w-0 rounded-2xl border bg-white p-4 text-sm">
    <summary className="cursor-pointer font-medium">Nhà cung cấp và hạn mức · {policy.profiles.length} cấu hình · Đã dùng {used}/{policy.quota} lượt</summary>
    <form className="mt-3 space-y-4" onSubmit={e => { e.preventDefault(); void commit(); }}>
      <p className="rounded-lg bg-amber-50 p-3 text-amber-900">Kết nối ngoài đang tắt. Chỉ kiểm tra định dạng bằng dữ liệu mô phỏng. Chi phí hiện tại 0 USD. Không nhập khóa API.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Lượt kiểm tra đề xuất mỗi ngày (UTC)<Input type="number" min={0} max={10000} required value={draft.quota}
          onChange={e => edit({ ...draft, quota: Number(e.target.value) })} /></label>
        <label>Ngân sách dự kiến (cent USD)<Input type="number" min={0} max={1000000} required value={draft.budgetCents}
          onChange={e => edit({ ...draft, budgetCents: Number(e.target.value) })} /></label>
      </div>
      {draft.profiles.map((p, i) => <fieldset key={i} className="min-w-0 space-y-3 rounded-xl border p-3">
        <legend className="px-1 font-medium">Cấu hình {i + 1} · Không lưu dữ liệu tại nhà cung cấp</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <label>Mã cấu hình<Input required value={p.id} pattern="[A-Z][A-Z0-9_]{1,31}" maxLength={32} placeholder="AI_NOI_BO"
            onChange={e => change(i, { id: e.target.value.toUpperCase() })} /></label>
          <label>Vùng xử lý<Input required value={p.region} pattern="[a-z0-9\-]{2,32}" maxLength={32} placeholder="local"
            onChange={e => change(i, { region: e.target.value })} /></label>
          <div className="min-w-0">Giao thức<Picker label="Giao thức" value={p.protocol} items={{ chat: 'Chat Completions', messages: 'Messages' }}
            change={v => change(i, { protocol: v as Profile['protocol'] })} /></div>
        </div>
        <div className="grid sm:grid-cols-2">{(Object.keys(skillKinds) as Kind[]).map(k =>
          <Check key={k} label={skillKinds[k]} value={p.purposes.includes(k)}
            change={on => change(i, { purposes: on ? [...p.purposes, k] : p.purposes.filter(x => x !== k) })} />)}</div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={test.isPending || pending || JSON.stringify(p) !== JSON.stringify(policy.profiles[i])}
            onClick={() => test.mutate(p.id)}>Kiểm tra mô phỏng</Button>
          <Button type="button" variant="ghost" onClick={() => edit({ ...draft, profiles: draft.profiles.filter((_, j) => i !== j) })}>Bỏ cấu hình</Button>
        </div>
      </fieldset>)}
      {test.isPending && <p role="status">Đang kiểm tra…</p>}
      {test.isError && <p role="alert">Kiểm tra thất bại. Tải lại cấu hình và thử lại.</p>}
      {test.data && <p role="status">{test.data.profile} · Mô phỏng đạt · {test.data.elapsedMs} ms · {test.data.input + test.data.output} token mẫu</p>}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={draft.profiles.length >= 8 || pending}
          onClick={() => edit({ ...draft, profiles: [...draft.profiles, { id: '', protocol: 'chat', region: 'local', retention: 'none', purposes: ['APP_BRIEF_TO_DRAFT'] }] })}>Thêm nhà cung cấp</Button>
        <Button type="submit" disabled={pending || JSON.stringify(policy) === JSON.stringify(draft)}>Lưu cấu hình AI</Button>
      </div>
    </form>
  </details>;
}
