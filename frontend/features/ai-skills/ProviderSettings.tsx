import { useState } from 'react';
import { ArrowUpRight, Asterisk, Bot, Cable, CirclePlus, Pencil, Plus, Settings2, Sparkles, Trash2, Unplug } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ProviderConnection } from './ProviderConnection';
import type { Library, Profile } from './api';
import type { useSkillLibrary } from './useSkillLibrary';

export const vendors = [
  { title: 'OpenAI', id: 'OPENAI', origin: 'https://api.openai.com', icon: Bot, color: 'bg-emerald-50 text-emerald-700', note: 'GPT', protocol: 'chat' },
  { title: 'Claude', id: 'CLAUDE', origin: 'https://api.anthropic.com', icon: Asterisk, color: 'bg-orange-50 text-orange-700', note: 'Anthropic', protocol: 'messages' },
  { title: 'Gemini', id: 'GEMINI', origin: 'https://generativelanguage.googleapis.com', icon: Sparkles, color: 'bg-blue-50 text-blue-700', note: 'Google', protocol: 'chat' },
  { title: 'API tùy chỉnh', id: 'CUSTOM', origin: '', icon: Cable, color: 'bg-violet-50 text-violet-700', note: 'Gateway nội bộ', protocol: 'chat' },
] as const;
type Props = { data: Library; state: ReturnType<typeof useSkillLibrary>; compact?: boolean };
type Edit = { index: number; vendor: number; version: number };
export function ProviderSettings({ data, state, compact }: Props) {
  const { policy, connections: c } = data;
  const { configure, pending, test } = state;
  const [edit, open] = useState<Edit | null>(null);
  const [remove, confirm] = useState<Profile | null>(null);
  const [error, fail] = useState('');
  const [notice, report] = useState('');
  const [limits, show] = useState(false);
  const [picker, choose] = useState(false);
  const full = policy.profiles.length >= 8;
  function start(vendor: number, index = -1) {
    choose(false); fail(''); report(''); test.reset(); open({ vendor, index, version: policy.version });
  }
  async function saveLimits(form: HTMLFormElement) {
    const values = new FormData(form);
    try {
      await configure({ ...policy, quota: Number(values.get('quota')), budgetCents: Math.round(Number(values.get('usd')) * 100) }, []);
      show(false); report('Đã cập nhật hạn mức.');
    } catch (e) { fail((e as Error).message); }
  }
  async function discard() {
    try {
      await configure({ ...policy, profiles: policy.profiles.filter(p => p !== remove) }, []);
      confirm(null); report('Đã xóa cấu hình và khóa liên quan.');
    } catch (e) { fail((e as Error).message); }
  }
  function availability(origin: string, note: string) {
    const approved = origin ? c?.origins.includes(origin) : c?.origins.some(o => !vendors.some(x => x.origin === o));
    if (!approved) return 'Chưa duyệt địa chỉ';
    if (origin && c?.enabled && c.allowed && !c.allowed.includes(origin)) return 'Chỉ lưu cấu hình';
    return note;
  }
  const tiles = <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
    {vendors.map(({ title, note, origin, icon: Icon, color }, i) => <button key={title} disabled={pending || full} onClick={() => start(i)}
      className="group relative min-w-0 rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-400 hover:bg-blue-50/50">
      <span className={'inline-flex rounded-xl p-2.5 ' + color}><Icon size={24} /></span>
      <ArrowUpRight size={17} className="absolute right-3 top-3 text-slate-400 group-hover:text-blue-600" />
      <strong className="mt-3 block text-sm">{title}</strong><span className="text-xs text-slate-500">{availability(origin, note)}</span>
    </button>)}
  </div>;
  return <section className="min-w-0 space-y-4 rounded-2xl border bg-white p-4 text-sm sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-base font-semibold">{policy.profiles.length ? 'Nhà cung cấp AI' : 'Kết nối nhà cung cấp đầu tiên'}</h2>
        <p className="mt-1 text-slate-600">{policy.profiles.length ? policy.profiles.length + ' cấu hình' : 'Chọn dịch vụ để thiết lập khóa API và model.'}</p></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => { fail(''); show(true); }}><Settings2 />Hạn mức</Button>
        {!!policy.profiles.length && <Button size="sm" disabled={full || pending} onClick={() => choose(true)}><Plus />Thêm nhà cung cấp</Button>}
      </div>
    </div>
    {!c?.enabled && <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900"><Unplug size={17} className="shrink-0" />
      Máy chủ đang tắt kết nối ngoài. Bạn có thể lưu cấu hình để dùng sau.</p>}
    {!policy.profiles.length && tiles}
    {policy.profiles.map((p, index) => {
      const v = vendors.findIndex(x => x.origin === p.connection?.origin);
      const vendor = vendors[v < 0 ? 3 : v];
      const live = c?.enabled && p.connection?.enabled && c.configured.includes(p.id);
      return <div key={p.id} className="flex flex-wrap items-center gap-3 border-t pt-4">
        <span className={'rounded-xl p-2.5 ' + vendor.color}><vendor.icon size={22} /></span>
        <button className="min-w-0 flex-1 basis-36 break-all text-left" onClick={() => start(v < 0 ? 3 : v, index)}>
          <strong>{p.id}</strong><span className="block text-slate-500">{p.connection?.model || 'Mô phỏng'} · {p.region}</span></button>
        <span className={live ? 'text-emerald-700' : 'text-slate-500'}>{live ? 'Đang bật' : c?.configured.includes(p.id) ? 'Đã lưu khóa' : 'Chưa kết nối'}</span>
        <div className="flex flex-wrap gap-1">
          <Button variant="outline" size="sm" disabled={pending || test.isPending} onClick={() => test.mutate({ id: p.id,
            live: live ? { version: policy.version, purpose: p.purposes.includes('APP_BRIEF_TO_DRAFT') ? 'APP_BRIEF_TO_DRAFT' : 'APP_SCHEMA_SUGGEST' } : undefined })}>
            {live ? 'Kiểm tra kết nối thật' : 'Kiểm tra mô phỏng'}</Button>
          <Button variant="ghost" size="icon" aria-label={'Sửa ' + p.id} onClick={() => start(v < 0 ? 3 : v, index)}><Pencil /></Button>
          <Button variant="ghost" size="icon" aria-label={'Xóa ' + p.id} onClick={() => { fail(''); confirm(p); }}><Trash2 /></Button>
        </div>
      </div>;
    })}
    {test.isPending ? <p role="status">Đang kiểm tra…</p> : test.isError ? <p role="alert">Kiểm tra thất bại. Xem lại model, khóa và hạn mức.</p> :
      test.data ? <p role="status">{test.data.profile} · {test.data.external ? 'Kết nối thành công' : 'Mô phỏng đạt'} · {test.data.elapsedMs} ms · {test.data.input + test.data.output} token</p> :
        notice && <p role="status" className="text-emerald-700">{notice}</p>}
    {!compact && <div className="flex flex-wrap gap-2 border-t pt-3 text-xs text-slate-600"><CirclePlus size={15} />
      Đã kiểm tra {data.used}/{policy.quota} đề xuất hôm nay · Ngân sách {policy.budgetCents / 100} USD/ngày</div>}
    <Dialog open={!!edit || !!remove || limits || picker} onOpenChange={on => {
      if (!on && !pending) { open(null); confirm(null); show(false); choose(false); }
    }}>
      <DialogContent className="min-w-0 gap-4 p-4 sm:p-6">
        <DialogHeader className="pr-10 text-left">
          <DialogTitle>{edit ? vendors[edit.vendor].title : remove ? 'Xóa ' + remove.id + '?' : limits ? 'Hạn mức mỗi ngày' : 'Thêm nhà cung cấp'}</DialogTitle>
          <DialogDescription>{edit ? 'Thiết lập kết nối cho môi trường đang chọn.' : remove ? 'Khóa API đã lưu cũng sẽ bị xóa.' :
            limits ? 'Bộ đếm bắt đầu lại lúc 00:00 UTC. Ngân sách bằng 0 sẽ chặn lượt gọi thật.' : 'Chọn dịch vụ bạn muốn kết nối.'}</DialogDescription>
        </DialogHeader>
        {picker && tiles}
        {edit && (edit.version === policy.version ? <ProviderConnection data={data} state={state} vendor={vendors[edit.vendor]}
          index={edit.index} close={() => { open(null); report('Đã lưu cấu hình AI.'); }} /> :
          <p role="alert">Cấu hình đã thay đổi. Đóng cửa sổ và mở lại.</p>)}
        {limits && <form className="grid gap-4 text-sm" onSubmit={e => { e.preventDefault(); void saveLimits(e.currentTarget); }}>
          <label>Số lượt tối đa<Input name="quota" type="number" min={0} max={10000} required defaultValue={policy.quota} /></label>
          <label>Ngân sách (USD)<Input name="usd" type="number" min={0} max={10000} step="0.01" required defaultValue={policy.budgetCents / 100} /></label>
          <Button disabled={pending}>Lưu hạn mức</Button></form>}
        {remove && <Button variant="destructive" disabled={pending || !policy.profiles.includes(remove)} onClick={discard}>Xóa cấu hình</Button>}
        {error && <p role="alert">{error}</p>}
      </DialogContent>
    </Dialog>
  </section>;
}
