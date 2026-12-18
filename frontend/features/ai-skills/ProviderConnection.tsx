import { useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Check, Picker } from '@/components/ui/field-controls';
import { fieldSkill, skillKinds, type Kind } from './skills';
import type { Library, Profile } from './api';
import type { vendors } from './ProviderSettings';
import type { useSkillLibrary } from './useSkillLibrary';

type Props = { data: Library; state: ReturnType<typeof useSkillLibrary>; vendor: typeof vendors[number]; index: number; close: () => void };
function uniqueId(profiles: Profile[], prefix: string) {
  let id = prefix;
  for (let n = 2; profiles.some(x => x.id === id); n++) id = prefix + '_' + n;
  return id;
}
export function ProviderConnection({ data, state, vendor, index, close }: Props) {
  const { policy, connections: c } = data;
  const original = policy.profiles[index];
  const previous = original?.connection;
  const custom = !vendor.origin;
  const origins = (c?.origins ?? []).filter(x => !['https://api.openai.com', 'https://api.anthropic.com', 'https://generativelanguage.googleapis.com'].includes(x));
  const [origin, setOrigin] = useState(previous?.origin ?? (vendor.origin || origins[0] || ''));
  const [protocol, setProtocol] = useState<Profile['protocol']>(original?.protocol ?? vendor.protocol);
  const [model, pick] = useState(previous?.model ?? '');
  const [models, list] = useState<string[]>([]);
  const [loading, load] = useState(false);
  const [error, fail] = useState('');
  const [message, info] = useState('');
  const [remove, revoke] = useState(false);
  const [enabled, activate] = useState(previous?.enabled ?? false);
  const [typed, mark] = useState(false);
  const [simulation, simulate] = useState(!!original && !previous);
  const [purposes, select] = useState<Kind[]>(original?.purposes ?? ['APP_BRIEF_TO_DRAFT', 'APP_SCHEMA_SUGGEST']);
  const advanced = useRef<HTMLDetailsElement>(null);
  const secret = useRef<HTMLInputElement>(null);
  const saved = original && c?.configured.includes(original.id) && previous?.origin === origin && original.protocol === protocol;
  const approved = !!origin && c?.origins.includes(origin);
  const allowed = approved && c?.enabled && (c.allowed ?? c.origins).includes(origin);
  const local = origin.startsWith('http://127.0.0.1:');
  const id = original?.id ?? uniqueId(policy.profiles, vendor.id);
  const busy = loading || state.pending;
  const base = origin + (vendor.id === 'GEMINI' ? '/v1beta/openai' : '/v1');
  function reset() {
    if (secret.current) secret.current.value = '';
    mark(false); list([]); pick(''); activate(false); info(''); fail(''); revoke(false);
  }
  async function discover() {
    if (!secret.current?.value || !allowed || busy) return;
    load(true); fail(''); info('');
    try {
      const items = await state.discover(origin, protocol, secret.current.value);
      list(items); info(items.length ? 'Đã tìm thấy ' + items.length + ' model. Chọn một model bên dưới.' : 'Không có model. Bạn có thể nhập tên thủ công.');
    } catch { fail('Không tải được model. Kiểm tra khóa, địa chỉ API hoặc nhập tên model thủ công.'); }
    finally { load(false); }
  }
  async function submit(form: HTMLFormElement) {
    if (busy) return;
    fail(''); info('');
    const values = new FormData(form);
    const name = String(values.get('id')).trim().toUpperCase();
    const region = String(values.get('region')).trim().toLowerCase();
    const key = secret.current?.value ?? '';
    const budgetCents = Math.round(Number(values.get('budget')) * 100);
    if (policy.profiles.some((p, i) => p.id === name && index !== i)) return fail('Mã đã được sử dụng. Đổi mã trong phần nâng cao.');
    if (!purposes.length) return fail('Chọn ít nhất một tác vụ.');
    if (!simulation && !approved) return fail('Địa chỉ chưa được máy chủ cho phép.');
    if (enabled && !simulation && !purposes.some(fieldSkill)) return fail('Chọn tác vụ phác thảo hoặc bổ sung trường.');
    if (!simulation && !model.trim()) return fail('Chọn hoặc nhập model.');
    if (enabled && !simulation && (!allowed || !(key || saved) || remove)) return fail('Kiểm tra khóa API và quyền kết nối.');
    if (enabled && !simulation && (!region || (!local && ['local', 'pending'].includes(region)))) return fail('Nhập vùng xử lý đã được duyệt trong phần nâng cao.');
    const inputMicros = Number(values.get('input')), outputMicros = Number(values.get('output'));
    if (enabled && !simulation && (!policy.quota || budgetCents * 10000 < 4096 * (inputMicros + outputMicros)))
      return fail('Hạn mức chưa đủ cho một yêu cầu. Kiểm tra số lượt và tăng ngân sách trong phần nâng cao.');
    const next: Profile = { id: name, protocol, region: region || 'pending', purposes, retention: 'none',
      connection: simulation ? undefined : { origin, model: model.trim(), enabled, inputMicros, outputMicros } };
    const profiles = [...policy.profiles];
    profiles[index < 0 ? profiles.length : index] = next;
    try {
      await state.configure({ ...policy, profiles, budgetCents }, !simulation && (remove || key) ? [{ id: name, key: remove ? null : key }] : []);
      close();
    } catch (e) { fail((e as Error).message); if (secret.current) secret.current.value = ''; mark(false); activate(false); }
  }
  return <form className="min-w-0 space-y-4 text-sm" onSubmit={e => { e.preventDefault(); void submit(e.currentTarget); }}>
    <fieldset className="min-w-0 space-y-3" disabled={busy}>
      {!simulation && <>
        {custom && origins.length ? <div>Địa chỉ API<Picker label="Địa chỉ API" items={Object.fromEntries(origins.map(o => [o, o + '/v1']))}
          value={origin} change={v => { reset(); setOrigin(v); }} /></div> :
          <div className="break-all rounded-lg bg-slate-50 p-3 text-slate-600">{origin ? base : 'Chưa có gateway được duyệt. Thêm tên miền HTTPS vào AI_PROVIDER_ORIGINS trên máy chủ.'}</div>}
        {!approved && origin && <p className="text-amber-800">Máy chủ chưa cho phép địa chỉ này.</p>}
        {approved && !allowed && <p className="text-amber-800">Máy chủ chưa cho phép gọi dịch vụ này. Bạn có thể nhập model và lưu trước.</p>}
        {saved && <p className="text-xs text-slate-600">Nhập lại khóa nếu cần tải danh sách model. Đổi địa chỉ hoặc giao thức sẽ xóa khóa cũ khi lưu.</p>}
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 basis-48">Khóa API {saved && '· Đã lưu'}
            <Input ref={secret} type="password" autoComplete="new-password" minLength={8} maxLength={1024} disabled={!approved || !c?.vault || remove}
              placeholder={saved ? 'Để trống để giữ khóa' : 'Nhập khóa API'} onChange={e => { mark(!!e.target.value); activate(false); list([]); info(''); fail(''); }} /></label>
          <Button type="button" variant="outline" disabled={!allowed || !typed || remove || busy} onClick={discover}><RefreshCw className={loading ? 'animate-spin' : ''} />{loading ? 'Đang tải…' : 'Tải model'}</Button>
        </div>
        {!c?.vault && <p role="alert">Máy chủ chưa cấu hình kho khóa.</p>}
        {saved && <Check label="Xóa khóa khi lưu" value={remove} change={v => { revoke(v); activate(false); }} />}
        {message && <p role="status" className="text-emerald-700">{message}</p>}
        {models.length > 0 ? <div>Model<Picker label="Model" value={model} items={Object.fromEntries(models.map(x => [x, x]))}
          change={v => { pick(v); activate(false); }} placeholder="Chọn model" />
          <Button type="button" variant="link" size="sm" onClick={() => list([])}>Nhập thủ công</Button></div> :
          <label className="block">Model<Input value={model} onChange={e => { pick(e.target.value); activate(false); }} placeholder="Nhập tên model hoặc tải danh sách" maxLength={128} /></label>}
      </>}
      {!simulation && <Check label="Bật kết nối cho môi trường này" value={enabled} disabled={!enabled && (!allowed || remove || (!typed && !saved))}
        change={v => { activate(v); if (v && advanced.current) advanced.current.open = true; }} />}
      {enabled && !policy.budgetCents && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">Đặt ngân sách ngày để bắt đầu. Với đơn giá mẫu, cần tối thiểu 0,01 USD cho một lượt.</p>}
      <details ref={advanced} className="rounded-xl border p-3" open={simulation || undefined}>
        <summary className="cursor-pointer font-medium">Cài đặt nâng cao · Hạn mức và tác vụ</summary>
        <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
          <label>Mã cấu hình<Input name="id" required readOnly={!!original} defaultValue={id} pattern="[A-Za-z][A-Za-z0-9_]{1,31}" /></label>
          <label>Vùng xử lý<Input name="region" required={enabled} key={origin} defaultValue={original?.region ?? (local || simulation ? 'local' : '')} placeholder="Nhập vùng đã duyệt" pattern="[a-z0-9\-]{2,32}" /></label>
          {custom && <div>Giao thức<Picker label="Giao thức" value={protocol} items={{ chat: 'Chat Completions', messages: 'Messages' }}
            change={v => { reset(); setProtocol(v as Profile['protocol']); }} /></div>}
          <label>Ngân sách ngày (USD)<Input name="budget" type="number" required min={0} max={10000} step="0.01" defaultValue={policy.budgetCents / 100} /></label>
          <label>Đầu vào (USD / triệu token)<Input name="input" type="number" required min={1} max={1000000} defaultValue={previous?.inputMicros ?? 1} /></label>
          <label>Đầu ra (USD / triệu token)<Input name="output" type="number" required min={1} max={1000000} defaultValue={previous?.outputMicros ?? 1} /></label>
        </div>
        <p className="my-2 text-xs text-slate-600">Xác nhận đơn giá, vùng xử lý và chính sách không lưu dữ liệu trước khi bật. Ngân sách dùng chung cho môi trường.</p>
        {(Object.keys(skillKinds) as Kind[]).filter(k => simulation || fieldSkill(k) || purposes.includes(k)).map(k =>
          <Check key={k} label={skillKinds[k]} value={purposes.includes(k)} change={v => { activate(false); select(v ? [...purposes, k] : purposes.filter(x => x !== k)); }} />)}
        {!previous && <Check label="Chỉ mô phỏng tại chỗ" value={simulation} change={v => { reset(); simulate(v); }} />}
      </details>
    </fieldset>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <div className="flex justify-end border-t pt-3"><Button disabled={busy || (!simulation && !approved)}>{state.pending ? 'Đang lưu…' : 'Lưu cấu hình AI'}</Button></div>
  </form>;
}
