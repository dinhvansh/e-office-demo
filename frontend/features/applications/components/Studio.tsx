import { useEffect, useState } from 'react';
import { Download, RotateCcw, Save, Upload } from 'lucide-react';
import { useDestructiveConfirmation } from '@/components/providers/destructive-confirmation-provider';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Dialog, DialogTrigger, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { reason, type useWorkspace } from '../hooks/useStudio';
import { issues } from '../model/layout';
import type { Manifest, Workspace } from '../model/types';
import { Picker } from './Controls';
import { FormCanvas } from './FormCanvas';
import { DataPanel, Views } from './Views';
import { Preview } from './Preview';
import { Dependencies } from './Dependencies';
import { AIAssistant } from './AIAssistant';
import { Members, Release } from './Release';

type Props = { startAI?: boolean; data: Workspace; session: ReturnType<typeof useWorkspace>; setDirty: (dirty: boolean) => void };
export function Studio({ data, session, setDirty, startAI }: Props) {
  const { draft, active, app } = data;
  const { action, download, userId, workspace } = session;
  const allowAssistant = app.environment === 'DEV' || app.environment === 'TEST';
  const editor = ['OWNER', 'BUILDER'].includes(app.role);
  const [working, setWorking] = useState<{ manifest: Manifest; version: number; activeId: string | null } | null>(null);
  const [entityKey, select] = useState('');
  const [tab, setTab] = useState(editor ? startAI && allowAssistant ? 'ai' : 'form' : 'release');
  const [importing, showImport] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [invalid, setInvalid] = useState(false);
  const confirm = useDestructiveConfirmation();
  const manifest = working?.manifest ?? draft?.manifest ?? active;
  const entity = manifest?.entities.find(item => item.key === entityKey) ?? manifest?.entities[0];
  const version = draft?.lock_version ?? 0;
  const stale = !!working && (working.version !== version || working.activeId !== app.active_release_id);
  const draftConflict = action.variables?.action === 'draft' && (action.error as { status?: number } | null)?.status === 409;
  const errors = manifest ? issues(manifest) : [];
  const dirty = !!working;
  const update = (next: Manifest) => {
    if (!editor || action.isPending) return;
    setWorking({ manifest: next, version: working?.version ?? version, activeId: working ? working.activeId : app.active_release_id });
    setDirty(true);
  };
  const reset = () => { setWorking(null); setDirty(false); action.reset(); };
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);
  const loadFile = async () => {
    if (!file || file.size > 1_048_576) { setInvalid(true); return; }
    try {
      const raw: unknown = JSON.parse(await file.text());
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error();
      const imported = { ...raw, code: app.code } as Manifest;
      action.mutate({ action: 'draft', body: { manifest: imported, lock_version: version, active_release_id: app.active_release_id } }, {
        onSuccess: () => { showImport(false); setFile(null); reset(); },
      });
    } catch { setInvalid(true); }
  };
  const tabs = [
    ...(editor && manifest ? [['form', 'Biểu mẫu'], ['data', 'Dữ liệu'], ['views', 'Menu và báo cáo'], ['dependencies', 'Văn bản và ERP'], ...(allowAssistant ? [['ai', 'Trợ lý AI']] : [])] : []),
    ...(manifest ? [['preview', 'Xem trước']] : []), ['release', 'Phát hành'],
    ...(app.role === 'OWNER' ? [['members', 'Thành viên']] : []),
  ];
  const busy = action.isPending;
  const controls = { data, pending: busy, submit: action.mutateAsync };
  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-white p-3">
      <div className="mr-auto min-w-0 flex-1 basis-48">
        <h2 className="truncate text-base font-semibold">{manifest?.name ?? app.name}</h2>
        <p className="text-xs text-slate-500" role="status">{dirty ? 'Có thay đổi chưa lưu' : draft ?
          'Bản nháp ' + version + (draft.reviewer_id ? ' · Đã kiểm tra' : ' · Chờ kiểm tra') : 'Đang dùng phiên bản đã xuất bản'}</p>
      </div>
      {editor && <div className="flex max-w-full flex-wrap items-center gap-1">
        <Button size="sm" variant="ghost" disabled={busy || dirty || download.isPending || !manifest} onClick={() => download.mutate()}><Download />Xuất</Button>
        <Dialog open={importing} onOpenChange={open => { if (!busy) { showImport(open); setFile(null); setInvalid(false); action.reset(); } }}>
          <DialogTrigger asChild><Button size="sm" variant="ghost" disabled={dirty || busy}><Upload />Nhập</Button></DialogTrigger>
          <DialogContent className="min-w-0"><DialogHeader className="pr-8"><DialogTitle>Nhập cấu hình</DialogTitle>
            <DialogDescription>Chọn tệp JSON tối đa 1 MB để thay bản nháp hiện tại. Giữ nguyên mã ứng dụng. Không nhập quyền hoặc hồ sơ.</DialogDescription></DialogHeader>
            <Input aria-label="Tệp cấu hình" type="file" accept=".json,application/json" disabled={busy}
              onChange={e => { setFile(e.target.files?.[0] ?? null); setInvalid(false); }} />
            {(invalid || action.isError) && <p role="alert" className="text-sm text-red-600">{invalid ? 'Kiểm tra định dạng và kích thước tệp.' : reason(action.error)}</p>}
            <DialogFooter><Button disabled={!file || busy} onClick={() => void loadFile()}>Thay bản nháp</Button></DialogFooter>
          </DialogContent>
        </Dialog>
        <Button disabled={!working || stale || draftConflict || busy || !!errors.length} size="sm" onClick={() => working && action.mutate({
          action: 'draft', body: { lock_version: working.version, manifest: working.manifest, active_release_id: working.activeId },
        }, { onSuccess: reset })}><Save />{busy && action.variables?.action === 'draft' ? 'Đang lưu…' : 'Lưu bản nháp'}</Button>
      </div>}
    </div>
    {(stale || action.isError || download.isError || !!errors.length) && !importing &&
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="alert">
        <span className="min-w-0 flex-1">{stale ? 'Có phiên bản mới. Tải lại trước khi chỉnh sửa tiếp.' :
          action.isError || download.isError ? reason(action.error ?? download.error) : errors[0]}</span>
        {(stale || action.isError) && <Button size="sm" variant="outline" onClick={() => confirm({
          title: 'Tải lại bản đã lưu?', targetName: app.name, description: 'Các thay đổi chưa lưu sẽ bị bỏ.', confirmLabel: 'Tải lại',
        }, async () => { await workspace.refetch({ throwOnError: true }); reset(); })}><RotateCcw />Tải lại</Button>}
      </div>}
    <Tabs value={tab} onValueChange={setTab} className="min-w-0 space-y-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <TabsList aria-label="Cấu hình ứng dụng" className="max-w-full justify-start overflow-x-auto">
          {tabs.map(([key, label]) => <TabsTrigger key={key} value={key}
            onFocus={event => event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })}>{label}</TabsTrigger>)}
        </TabsList>
        {manifest && entity && manifest.entities.length > 1 && ['form', 'views', 'data', 'preview', 'ai'].includes(tab) &&
          <div className="w-full min-w-0 sm:ml-auto sm:w-48"><Picker label="Nhóm dữ liệu" value={entity.key}
            items={Object.fromEntries(manifest.entities.map(item => [item.key, item.label ?? item.key]))} change={select} /></div>}
      </div>
      {manifest && entity && <>
        {editor && <fieldset className="min-w-0" disabled={busy}>
          <TabsContent value="form"><FormCanvas key={entity.key} manifest={manifest} entity={entity} update={update} /></TabsContent>
          <TabsContent value="views"><Views key={entity.key} manifest={manifest} entity={entity} update={update} /></TabsContent>
          <TabsContent value="data"><DataPanel manifest={manifest} entity={entity} update={update} select={select} /></TabsContent>
          <TabsContent value="dependencies"><Dependencies app={app} manifest={manifest} update={update} /></TabsContent>
          {allowAssistant && <TabsContent value="ai"><AIAssistant key={JSON.stringify([app.id, app.environment, userId, app.active_release_id, version, entity.key])}
            manifest={manifest} entity={entity} update={update} app={app} version={version} dirty={dirty} blocked={busy || stale || draftConflict} /></TabsContent>}
        </fieldset>}
        <TabsContent value="preview"><Preview key={entity.key} app={app} manifest={manifest} entity={entity} /></TabsContent>
      </>}
      <TabsContent value="release"><Release {...controls} userId={userId} dirty={dirty} /></TabsContent>
      {app.role === 'OWNER' && <TabsContent value="members"><Members {...controls} /></TabsContent>}
    </Tabs>
  </div>;
}
