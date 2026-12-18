import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Check, Picker } from '@/components/ui/field-controls';
import type { Connection, Connections, Profile } from './api';

type Props = { profile: Profile; original?: Profile; index: number; status: Connections;
  change: (patch: Partial<Profile>) => void; mark: () => void };
export function ProviderConnection({ profile: p, original, status, index, change, mark }: Props) {
  const c = p.connection;
  const origins = status.origins.filter(o => p.protocol === 'chat' ? o !== 'https://api.anthropic.com' : o !== 'https://api.openai.com');
  const saved = status.configured.includes(p.id) && original?.protocol === p.protocol && original.connection?.origin === c?.origin;
  function patch(values: Partial<Connection>) {
    if (c) change({ connection: { ...c, enabled: false, ...values } });
  }
  return <div className="min-w-0 space-y-3 rounded-xl bg-slate-50 p-3">
    <Check label="Thiết lập kết nối thật" value={!!c} change={on => change({ connection: on ?
      { origin: origins[0], model: '', inputMicros: 1, outputMicros: 1, enabled: false } : undefined })} />
    {c && <>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="min-w-0">Địa chỉ API<Picker label="Địa chỉ API" value={c.origin}
          items={Object.fromEntries(origins.map(o => [o, o + '/v1']))} change={origin => patch({ origin })} /></div>
        <label>Model<Input required maxLength={128} value={c.model} onChange={e => patch({ model: e.target.value })} /></label>
        {(['inputMicros', 'outputMicros'] as const).map(k => <label key={k}>{k === 'inputMicros' ? 'Đầu vào' : 'Đầu ra'} (USD / triệu token)
          <Input type="number" required min={1} max={1000000} value={c[k]} onChange={e => patch({ [k]: Number(e.target.value) })} /></label>)}
      </div>
      <p className="text-xs">Kiểm tra đơn giá, vùng xử lý và ngân sách trước khi bật. Đổi địa chỉ hoặc giao thức sẽ xóa khóa cũ khi lưu.</p>
      <Secret key={[p.id, p.protocol, c.origin].join('|')} saved={!!saved} index={index} status={status} mark={mark}
        enabled={c.enabled} activate={enabled => patch({ enabled })} />
    </>}
  </div>;
}

function Secret({ saved, index, status, mark, enabled, activate }: Pick<Props, 'index' | 'status' | 'mark'> &
  { saved: boolean; enabled: boolean; activate: (on: boolean) => void }) {
  const [remove, setRemove] = useState(false);
  const [typed, setTyped] = useState(false);
  return <>
    <label className="block">Khóa API {saved && '· Đã lưu'}
      <Input type="password" name={'secret-' + index} autoComplete="new-password" minLength={8} maxLength={1024}
        disabled={!status.vault || remove} placeholder={saved ? 'Để trống để giữ khóa hiện tại' : 'Nhập khóa API'}
        onChange={e => { mark(); setTyped(!!e.target.value); activate(false); }} /></label>
    {!status.vault && <p role="alert">Máy chủ chưa cấu hình kho khóa.</p>}
    {saved && <label><input name={'remove-' + index} type="checkbox" checked={remove}
      onChange={e => { mark(); setRemove(e.target.checked); activate(false); }} /> Xóa khóa khi lưu</label>}
    <Check label="Bật kết nối cho môi trường này" value={enabled} change={activate}
      disabled={!enabled && (!status.enabled || remove || (!typed && !saved))} />
  </>;
}
