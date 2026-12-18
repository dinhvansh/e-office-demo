import { Activity, ArrowRight, Coins, Layers, Plug, RefreshCw, History as Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Library } from './api';
import { builtins } from './skills';

type Props = { data: Library; select?: (tab: string) => void; compact?: boolean; refresh?: () => void; busy?: boolean };
const usd = (micros: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 }).format(micros / 1e6);
export function Overview({ data, select }: Props) {
  const { connections: c, policy: p } = data;
  const active = p.profiles.filter(x => x.connection?.enabled && c?.enabled && c.configured.includes(x.id)).length;
  const cards = [
    { icon: Plug, title: 'Kết nối đang bật', value: active, caption: p.profiles.length + ' cấu hình', tab: 'providers', color: 'bg-blue-50 text-blue-700' },
    { icon: Layers, title: 'Skills đang bật', value: builtins.length + data.skills.filter(s => s.enabled).length,
      caption: data.skills.length + ' tùy chỉnh', tab: 'skills', color: 'bg-violet-50 text-violet-700' },
    { icon: Activity, title: 'Lượt gọi hôm nay', value: c?.usage.count ?? 0, caption: 'Giới hạn ' + p.quota + ' lượt', tab: 'history', color: 'bg-emerald-50 text-emerald-700' },
    { icon: Coins, title: 'Chi phí hôm nay', value: usd(c?.usage.micros ?? 0),
      caption: p.budgetCents ? 'Ngân sách ' + usd(p.budgetCents * 10000) : 'Chưa cấp ngân sách', tab: 'providers', color: 'bg-amber-50 text-amber-700' },
  ];
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map(({ icon: Icon, title, value, caption, tab, color }) =>
    <button key={title} onClick={() => select?.(tab)} className="min-w-0 rounded-2xl border bg-white p-3 text-left transition-colors hover:border-blue-300 sm:p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-600"><span className={'rounded-lg p-2 ' + color}><Icon size={17} /></span>{title}</div>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-2"><strong className="break-all text-2xl tracking-tight">{value}</strong>
        <span className="text-xs text-slate-500">{caption}</span></div>
    </button>)}</div>;
}

export function History({ data, compact, select, refresh, busy }: Props) {
  const rows = data.history ?? [];
  return <section className="rounded-2xl border bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{compact ? 'Hoạt động gần đây' : 'Nhật ký gọi AI'}</h2>
      {compact ? <Button size="sm" variant="ghost" onClick={() => select?.('history')}>Xem nhật ký <ArrowRight /></Button> :
        <Button size="sm" variant="outline" disabled={busy} onClick={refresh}><RefreshCw />Làm mới</Button>}
    </div>
    {!compact && <p className="mb-3 text-sm text-slate-500">30 lượt gần nhất trong môi trường này · Chi phí tính theo đơn giá cấu hình</p>}
    {!rows.length && <div className="mt-3 flex items-center gap-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
      <Clock size={20} className="shrink-0" />Chưa có lượt gọi AI. Kết quả kiểm tra kết nối và tạo đề xuất sẽ xuất hiện ở đây.</div>}
    {rows.slice(0, compact ? 3 : 30).map(r => <div key={r.id} className="flex flex-wrap items-center gap-3 border-t py-3 text-sm">
      <span className="min-w-0 flex-1 basis-40 break-all font-medium">{r.profile}</span>
      <span className="text-slate-500">{new Date(r.date).toLocaleString('vi-VN')}</span>
      {r.event === 'ai_completed' ? <><span>{r.tokens} token · {usd(r.micros)}</span><span className="text-emerald-700">Thành công</span></> :
        <span className="text-red-700">Thất bại</span>}
    </div>)}
  </section>;
}
