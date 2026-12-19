'use client';

import { useState } from 'react';
import { AppWindow, ArrowLeft, ArrowUpRight, BriefcaseBusiness, FilePlus2, LayoutGrid, Plane, Plus, Sparkles, Search, ShoppingCart, Wallet } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { useDestructiveConfirmation } from '@/components/providers/destructive-confirmation-provider';
import { DashboardHeaderPortal as PageHeader } from '@/components/ui/dashboard-header-portal';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { AsyncEmptyState, AsyncErrorState, AsyncListSkeleton } from '@/components/ui/async-state';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { environments, roles, type App, type Environment } from '../model/types';
import { starter, starters } from '../model/templates';
import { useCatalog, useWorkspace, reason } from '../hooks/useStudio';
import { Labelled, Picker } from '../components/Controls';
import { Studio } from '../components/Studio';
import { Records } from '../components/Records';

const icons = [Wallet, Plane, ShoppingCart, FilePlus2];
const colors = ['bg-blue-50 text-blue-600', 'bg-cyan-50 text-cyan-700', 'bg-orange-50 text-orange-700', 'bg-purple-50 text-purple-700'];

export function ApplicationsPage() {
  const { tenant, user } = useAuth();
  return <Applications key={String(tenant?.id) + '/' + user?.id} />;
}
function Applications() {
  const [selected, select] = useState<App | null>(null);
  const [assistant, start] = useState(false);
  return selected ? <WorkspacePage app={selected} assistant={assistant} close={() => { start(false); select(null); }} /> :
    <Catalog select={select} startAI={app => { start(true); select(app); }} />;
}
function Catalog({ select, startAI }: { select: (app: App) => void; startAI: (app: App) => void }) {
  const [ai, setAI] = useState(false);
  const { catalog, create } = useCatalog();
  const [search, setSearch] = useState('');
  const [environment, setEnvironment] = useState('ALL');
  const [sample, choose] = useState(starters[0]);
  const [name, setName] = useState(sample.name);
  const [code, setCode] = useState(sample.code);
  const [env, setEnv] = useState<Environment>('DEV');
  const [open, setOpen] = useState(false);
  const apps = catalog.data?.apps.filter(app => (environment === 'ALL' || app.environment === environment) &&
    (app.name + ' ' + app.code).toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'))) ?? [];
  const canCreate = catalog.data?.canCreate && !catalog.isError;
  const valid = /^[A-Z][A-Z0-9_]{1,79}$/.test(code);
  return <div className="min-w-0 space-y-4 pb-6">
    <PageHeader icon={LayoutGrid} title="Ứng dụng" description="Thiết kế biểu mẫu, quản lý dữ liệu và mở ứng dụng được chia sẻ" />
    {catalog.isLoading ? <AsyncListSkeleton /> : catalog.isError ?
      <AsyncErrorState message={reason(catalog.error)} onRetry={() => void catalog.refetch()} /> :
      <>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-56 sm:max-w-md"><Search size={16} className="absolute left-3 top-3 text-slate-400" />
            <Input value={search} aria-label="Tìm ứng dụng" placeholder="Tìm theo tên hoặc mã ứng dụng" className="bg-white pl-9" onChange={e => setSearch(e.target.value)} /></div>
          <div className="w-full min-w-0 flex-1 basis-36 sm:max-w-48"><Picker label="Môi trường" items={{ ALL: 'Mọi môi trường', ...environments }} value={environment} change={setEnvironment} /></div>
          {canCreate && <Button className="ml-auto" variant="outline" onClick={() => {
            setAI(true); choose(starters[3]); setName(''); setCode(''); setEnv('DEV'); setOpen(true);
          }}><Sparkles />Tạo với AI</Button>}
          {canCreate && <Dialog open={open} onOpenChange={v => { if (!create.isPending) { setOpen(v); if (!v && ai) { setAI(false); choose(starters[0]); setName(starters[0].name); setCode(starters[0].code); } create.reset(); } }}>
            <DialogTrigger asChild><Button onClick={() => setAI(false)}><Plus />Tạo ứng dụng</Button></DialogTrigger>
            <DialogContent className="min-w-0 p-4 sm:p-6">
              <DialogHeader className="pr-8 text-left"><DialogTitle>{ai ? 'Tạo ứng dụng với AI' : 'Tạo ứng dụng'}</DialogTitle>
                <DialogDescription>{ai ? 'Đặt tên để tạo bản nháp trống, sau đó mô tả yêu cầu trong Trợ lý AI. Cần kết nối đã bật trong DEV hoặc TEST.' : 'Chọn mẫu để bắt đầu. Bản nháp mới không chứa hồ sơ, quyền hoặc kết nối.'}</DialogDescription></DialogHeader>
              {!ai && <div className="grid min-w-0 gap-2 sm:grid-cols-2">{starters.map((item, i) => {
                const Icon = icons[i];
                return <button type="button" key={item.code} aria-pressed={sample === item} disabled={create.isPending}
                  className={'flex min-w-0 gap-3 rounded-xl border p-3 text-left hover:border-blue-400 ' + (sample === item ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-500' : 'bg-white')}
                  onClick={() => { choose(item); setName(item.code === 'CUSTOM' ? '' : item.name); setCode(item.code === 'CUSTOM' ? '' : item.code); }}>
                  <span className={'grid h-9 w-9 shrink-0 place-items-center rounded-lg ' + colors[i]}><Icon size={18} /></span>
                  <span className="min-w-0"><span className="block text-sm font-semibold">{item.name}</span>
                    <span className="block text-xs leading-5 text-slate-500">{item.description}</span></span>
                </button>;
              })}</div>}
              <fieldset disabled={create.isPending} className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2"><Labelled label="Tên ứng dụng *"><Input aria-label="Tên ứng dụng" value={name} maxLength={200} onChange={e => setName(e.target.value)} /></Labelled></div>
                <Labelled label="Mã ứng dụng *"><Input aria-label="Mã ứng dụng" value={code} maxLength={80} onChange={e => setCode(e.target.value.toUpperCase())} />
                  {!valid && <p role="alert" className="text-xs text-amber-700">Bắt đầu bằng chữ. Dùng 2–80 ký tự A–Z, số và dấu gạch dưới.</p>}</Labelled>
                <Labelled label="Môi trường"><Picker label="Môi trường mới" value={env} items={ai ? { DEV: environments.DEV, TEST: environments.TEST } : environments} change={v => setEnv(v as Environment)} /></Labelled>
              </fieldset>
              {create.isError && <p role="alert" className="text-sm text-red-600">{reason(create.error)}</p>}
              <DialogFooter><Button variant="outline" disabled={create.isPending} onClick={() => { setOpen(false); if (ai) { setAI(false); choose(starters[0]); setName(starters[0].name); setCode(starters[0].code); } }}>Hủy</Button>
                <Button disabled={!name.trim() || !valid || create.isPending} onClick={() => create.mutate({ code, name: name.trim(), environment: env,
                  manifest: starter(code, name.trim(), sample) }, { onSuccess: ai ? startAI : select })}>{create.isPending ? 'Đang tạo…' : ai ? 'Tạo và mở trợ lý' : 'Tạo bản nháp'}</Button></DialogFooter>
            </DialogContent>
          </Dialog>}
        </div>
        {!apps.length ? <div className="rounded-2xl border bg-white">
          <AsyncEmptyState title={search || environment !== 'ALL' ? 'Không tìm thấy ứng dụng' : 'Chưa có ứng dụng'}
            description={search || environment !== 'ALL' ? 'Thử thay đổi từ khóa hoặc môi trường.' : canCreate ? 'Chọn Tạo ứng dụng để dùng một mẫu hoặc tự thiết kế.' : 'Ứng dụng sẽ xuất hiện khi bạn được cấp quyền.'} /></div> :
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{apps.map((app, i) => <button type="button" key={app.id + app.environment}
            aria-label={'Mở ' + app.name + ' · ' + environments[app.environment]} onClick={() => select(app)}
            className="group min-w-0 space-y-4 rounded-2xl border bg-white p-4 text-left shadow-sm hover:border-blue-400 focus-visible:ring-2 focus-visible:ring-blue-600">
            <span className="flex items-center gap-3">
              <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-xl ' + colors[i % colors.length]}><AppWindow size={22} /></span>
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{app.name}</span><span className="block truncate text-xs text-slate-500">{app.code}</span></span>
              <ArrowUpRight className="shrink-0 text-slate-400 group-hover:text-blue-600" size={18} />
            </span>
            <span className="flex flex-wrap items-center gap-2"><Badge variant="secondary">{environments[app.environment]}</Badge>
              <span className="text-xs text-slate-600">{roles[app.role]}</span><span className={'ml-auto text-xs font-medium ' + (app.active_release_id ? 'text-green-700' : 'text-amber-700')}>{app.active_release_id ? 'Đang dùng' : 'Bản nháp'}</span>
            </span>
          </button>)}</div>}
      </>}
  </div>;
}

function WorkspacePage({ app, close, assistant }: { assistant: boolean; app: App; close: () => void }) {
  const session = useWorkspace(app);
  const { workspace } = session;
  const data = workspace.data;
  const [dirty, setDirty] = useState(false);
  const confirm = useDestructiveConfirmation();
  const leave = () => {
    if (!dirty) { close(); return; }
    confirm({ title: 'Bỏ thay đổi chưa lưu?', targetName: app.name, confirmLabel: 'Bỏ thay đổi',
      description: 'Các chỉnh sửa trong bản nháp chưa lưu sẽ mất.' }, async () => close());
  };
  return <div className="min-w-0 space-y-3 pb-6">
    <PageHeader icon={BriefcaseBusiness} title={data?.app.name ?? app.name} description={app.code + ' · ' + environments[app.environment]} />
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="ghost" size="sm" disabled={session.action.isPending} onClick={leave}><ArrowLeft />Ứng dụng</Button>
      <Badge variant="secondary">{environments[app.environment]}</Badge>
      {!!data && <span className="text-xs text-slate-500">{roles[data.app.role]}</span>}
    </div>
    {workspace.isPending ? <AsyncListSkeleton /> : workspace.isError || !data ?
      <AsyncErrorState message={reason(workspace.error)} onRetry={() => void workspace.refetch()} /> :
      ['USER', 'STEWARD'].includes(data.app.role) ? data.active ? <Records app={data.app} manifest={data.active} /> :
        <AsyncEmptyState title="Ứng dụng chưa xuất bản" description="Chờ phiên bản được phát hành để tạo hồ sơ." /> :
        <Studio startAI={assistant} key={data.app.role} data={data} session={session} setDirty={setDirty} />}
  </div>;
}
