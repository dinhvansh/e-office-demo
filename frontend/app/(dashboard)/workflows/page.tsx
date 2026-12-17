'use client';

import { useDestructiveConfirmation } from '@/components/providers/destructive-confirmation-provider';
import { rowNavigation } from '@/lib/row-navigation';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ChevronLeft, ChevronRight, Copy, Edit3, FileText, MoreHorizontal, Plus, RotateCcw, Search, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { WORKFLOW_STEP_UX, getWorkflowAssignmentLabel, type WorkflowRuntimeStepType } from '@/lib/workflow-runtime-ux';
import { WorkflowListFlowSummary } from '@/components/workflow/WorkflowListFlowSummary';
import { WorkflowPreview } from '@/components/workflow/WorkflowPreview';

type Assignment = { assignment_type: 'USER' | 'MANAGER' | 'DEPARTMENT' | 'POSITION' | 'EXTERNAL_PLACEHOLDER'; user_id?: number | null; department_id?: number | null; position_id?: number | null };
type WorkflowStep = { id: number; step_order: number; step_name: string; step_type: WorkflowRuntimeStepType; assignments: Assignment[] };
type WorkflowBlock = { id: number; block_order: number; name: string; steps: WorkflowStep[] };
type WorkflowItem = { id: number; name: string; description?: string | null; is_active: boolean; updated_at?: string; created_at?: string; document_type?: { id: number; name: string; code?: string | null } | null; steps: WorkflowStep[]; blocks?: WorkflowBlock[] };
type DocumentType = { id: number; name: string; code?: string | null; default_workflow_id?: number | null };
type StatusFilter = 'all' | 'draft' | 'active' | 'invalid';

const PAGE_SIZE = 10;

function workflowStatus(workflow: WorkflowItem) {
  if (!workflow.steps.length) return { key: 'invalid' as const, label: 'Cần cấu hình', className: 'border-red-200 bg-red-50 text-red-700' };
  if (workflow.is_active) return { key: 'active' as const, label: 'Đang hoạt động', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
  return { key: 'draft' as const, label: 'Chưa kích hoạt', className: 'border-slate-200 bg-slate-50 text-slate-600' };
}

export default function WorkflowsPage() {
  const router = useRouter();
  const confirmDestructive = useDestructiveConfirmation();
  const { fetchJson, user, tenant, permissions } = useAuth();
  const queryClient = useQueryClient();
  const canCreate = user?.role === 'super_admin' || permissions.includes('workflows:create');
  const canUpdate = user?.role === 'super_admin' || permissions.includes('workflows:update');
  const canDelete = user?.role === 'super_admin' || permissions.includes('workflows:delete');
  const [search, setSearch] = useState('');
  const [documentType, setDocumentType] = useState('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [page, setPage] = useState(1);
  const dialogOpener = useRef<HTMLButtonElement | null>(null);
  const restoreOpener = (event: Event) => {
    event.preventDefault();
    dialogOpener.current?.focus();
  };
  const [createOpen, setCreateOpen] = useState(false);
  const [sourceMode, setSourceMode] = useState<'template' | 'clone' | null>(null);
  const [sourceSearch, setSourceSearch] = useState('');
  const [preview, setPreview] = useState<WorkflowItem | null>(null);

  const { data: workflows = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['workflows', tenant?.id, user?.id],
    queryFn: async () => { const response: any = await fetchJson('/workflows'); return (response.workflows || response || []) as WorkflowItem[]; },
  });
  const { data: documentTypes = [] } = useQuery({ queryKey: ['document-types', tenant?.id, user?.id], queryFn: () => fetchJson<DocumentType[]>('/document-types') });
  const documentTypesByWorkflow = useMemo(() => {
    const map = new Map<number, DocumentType[]>();
    documentTypes.forEach((type) => {
      if (!type.default_workflow_id) return;
      map.set(type.default_workflow_id, [...(map.get(type.default_workflow_id) || []), type]);
    });
    return map;
  }, [documentTypes]);

  const assignedTo = (item: WorkflowItem) => {
    const linked = documentTypesByWorkflow.get(item.id) ?? [];
    const own = item.document_type;
    return own && !linked.some(type => type.id === own.id) ? [own, ...linked] : linked;
  };
  const term = search.trim().toLocaleLowerCase('vi');
  const filtered = workflows.filter(workflow => {
    const types = assignedTo(workflow);
    const fields = [workflow.name, workflow.description, `WF-PR-${String(workflow.id).padStart(3, '0')}`,
      ...types.flatMap(type => [type.name, type.code])];
    return (!term || fields.some(field => field?.toLocaleLowerCase('vi').includes(term))) &&
      (documentType === 'all' || types.some(type => String(type.id) === documentType)) &&
      (status === 'all' || workflowStatus(workflow).key === status);
  });
  const hasFilters = Boolean(search || documentType !== 'all' || status !== 'all');
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const rows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const createDraft = useMutation({
    mutationFn: () => fetchJson<any>('/workflows', { method: 'POST', body: JSON.stringify({ name: `Quy trình mới ${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}` }) }),
    onSuccess: (response) => { const id = response?.workflow?.id || response?.id; setCreateOpen(false); if (id) router.push(`/workflows/${id}/configure`); },
    onError: (error: any) => toast.error(error?.message || 'Không thể tạo bản nháp'),
  });
  const clone = useMutation({
    mutationFn: (source: WorkflowItem) => fetchJson<any>(`/workflows/${source.id}/clone`, { method: 'POST', body: JSON.stringify({ name: `${source.name} (${sourceMode === 'template' ? 'từ mẫu' : 'bản sao'}) ${Date.now()}` }) }),
    onSuccess: (response) => { const id = response?.workflow?.id || response?.id; setSourceMode(null); setCreateOpen(false); if (id) router.push(`/workflows/${id}/configure`); },
    onError: (error: any) => toast.error(error?.message || 'Không thể nhân bản quy trình'),
  });
  const toggleActive = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) => fetchJson(`/workflows/${id}`, { method: 'PUT', body: JSON.stringify({ is_active: active }) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['workflows'] }); toast.success('Đã cập nhật trạng thái'); },
    onError: (error: any) => toast.error(error?.message || 'Không thể cập nhật trạng thái'),
  });
  const remove = useMutation({
    mutationFn: (id: number) => fetchJson(`/workflows/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['workflows'] }); toast.success('Đã xóa quy trình'); },
    onError: (error: any) => toast.error(error?.message || 'Không thể xóa quy trình'),
  });

  const clearFilters = () => { setSearch(''); setDocumentType('all'); setStatus('all'); setPage(1); };
  const openSource = (mode: 'template' | 'clone') => { setCreateOpen(false); setSourceMode(mode); setSourceSearch(''); };
  const openConfiguration = (workflowId: number) => {
    setPreview(null);
    window.requestAnimationFrame(() => router.push(`/workflows/${workflowId}/configure`));
  };
  const sourceRows = workflows.filter((item) => `${item.name} ${item.description || ''}`.toLowerCase().includes(sourceSearch.toLowerCase()));

  return <div className="space-y-6 pb-8">
    <DashboardHeaderPortal icon={Workflow} title="Quy trình phê duyệt" mobileTitle="Quy trình"
      description="Quản lý luồng xử lý và loại văn bản được gán" iconColor="text-blue-600"
      actions={canCreate && <Button onClick={(event) => { dialogOpener.current = event.currentTarget; setCreateOpen(true); }}>
        <Plus className="mr-2 h-4 w-4" />Tạo quy trình mới
      </Button>}
    />

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="grid grid-cols-2 items-center gap-2 border-b border-slate-100 p-3 sm:p-4 lg:flex lg:gap-3">
        <div className="relative col-span-2 min-w-0 flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <Input aria-label="Tìm quy trình" className="pl-9" placeholder="Tìm quy trình, mã hoặc loại văn bản" value={search}
            onChange={event => { setSearch(event.target.value); setPage(1); }} />
        </div>
        <Select value={documentType} onValueChange={value => { setDocumentType(value); setPage(1); }}>
          <SelectTrigger aria-label="Loại văn bản" className="min-w-0 lg:w-52 [&>span]:truncate"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Loại văn bản</SelectItem>
            {documentTypes.map(type => <SelectItem key={type.id} value={String(type.id)}>{type.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={value => { setStatus(value as StatusFilter); setPage(1); }}>
          <SelectTrigger aria-label="Trạng thái" className="min-w-0 lg:w-44 [&>span]:truncate"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Mọi trạng thái</SelectItem>
            <SelectItem value="active">Đang hoạt động</SelectItem>
            <SelectItem value="draft">Chưa kích hoạt</SelectItem>
            <SelectItem value="invalid">Cần cấu hình</SelectItem>
          </SelectContent>
        </Select>
        {hasFilters && <Button variant="ghost" onClick={clearFilters} className="col-span-2 text-blue-700"><RotateCcw className="mr-2 h-4 w-4" />Xóa lọc</Button>}
      </div>
      {isLoading ? (
        <div className="divide-y">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-16 animate-pulse bg-slate-50" />)}</div>
      ) : isError ? (
        <div className="flex flex-col items-center gap-3 py-16"><AlertTriangle className="h-8 w-8 text-amber-500" /><p>Không thể tải danh sách quy trình.</p><Button variant="outline" onClick={() => void refetch()}>Thử lại</Button></div>
      ) : rows.length === 0 ? (
        <div className="py-20 text-center"><Workflow className="mx-auto h-10 w-10 text-slate-300" /><h2 className="mt-4 font-semibold">Không có quy trình phù hợp</h2><p className="mt-1 text-sm text-slate-500">Thay đổi bộ lọc hoặc tạo quy trình mới.</p></div>
      ) : (
        <div className="min-w-0">
          <table className="block w-full table-fixed text-left text-sm xl:table">
            <thead className="hidden border-b bg-slate-50 text-xs font-medium text-slate-500 xl:table-header-group">
              <tr>
                <th className="px-5 py-3 font-medium">Quy trình và loại văn bản</th>
                <th className="w-[31%] px-3 py-3 font-medium">Luồng xử lý</th>
                <th className="w-44 px-3 py-3 font-medium">Trạng thái</th>
                <th className="w-28 pr-5 text-right font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody className="block divide-y divide-slate-100 xl:table-row-group">
              {rows.map((workflow) => {
                const current = workflowStatus(workflow);
                const assignedTypes = assignedTo(workflow);
                return (
                  <tr key={workflow.id} {...rowNavigation(() => setPreview(workflow))}
                    className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 transition-colors hover:bg-blue-50/50 focus-within:bg-blue-50/50 xl:table-row xl:p-0">
                    <td className="min-w-0 xl:px-5 xl:py-4">
                      <button className="block max-w-full text-left font-semibold text-slate-900 [overflow-wrap:anywhere] hover:text-blue-700"
                        onClick={() => setPreview(workflow)}>{workflow.name}</button>
                      {assignedTypes.length ? <Link href="/document-types" aria-label="Chỉnh gán"
                        title={assignedTypes.map(type => [type.name, type.code].filter(Boolean).join(' · ')).join(', ')}
                        className="mt-1 block truncate text-xs text-slate-500 hover:text-blue-700 hover:underline">
                        {assignedTypes[0].name}{assignedTypes.length > 1 && ` +${assignedTypes.length - 1}`}
                        <span className="sr-only">{assignedTypes.map(type => [type.name, type.code].join(' ')).join(', ')}</span>
                      </Link> : <p className="mt-1 text-xs text-slate-500">Chưa gán loại văn bản</p>}
                    </td>
                    <td className="col-span-2 row-start-2 min-w-0 sm:col-span-1 xl:px-3 xl:py-4">
                      <WorkflowListFlowSummary workflowId={workflow.id} workflowName={workflow.name}
                        steps={workflow.steps.map(step => ({ id: step.id, label: step.step_name, stepType: step.step_type, assignmentLabel: getWorkflowAssignmentLabel(step) }))}
                        blocks={workflow.blocks} onViewFlow={() => setPreview(workflow)} />
                    </td>
                    <td className="col-start-1 row-start-3 sm:col-start-2 sm:row-start-2 xl:px-3 xl:py-4">
                      <Badge variant="outline" className={`border-transparent font-medium ${current.className}`}>{current.label}</Badge>
                    </td>
                    <td className="col-start-2 row-start-1 xl:pr-4">
                      <div className="flex justify-end gap-1">
                        {canUpdate && <Button variant="ghost" size="icon" aria-label={`Sửa ${workflow.name}`} onClick={() => router.push(`/workflows/${workflow.id}/configure`)}><Edit3 className="h-4 w-4" /></Button>}
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`Thêm thao tác cho ${workflow.name}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {canCreate && <DropdownMenuItem disabled={clone.isPending} onSelect={() => clone.mutate(workflow)}>
                              <Copy className="mr-2 h-4 w-4" />Nhân bản
                            </DropdownMenuItem>}
                            {canUpdate && <DropdownMenuItem onClick={() => toggleActive.mutate({ id: workflow.id, active: !workflow.is_active })}>{workflow.is_active ? 'Tạm dừng' : 'Kích hoạt'}</DropdownMenuItem>}
                            <DropdownMenuItem onSelect={() => window.setTimeout(() => setPreview(workflow), 0)}>Xem chi tiết</DropdownMenuItem>
                            {canUpdate && <DropdownMenuItem onSelect={() => openConfiguration(workflow.id)}>Cấu hình bước xử lý</DropdownMenuItem>}
                            {canDelete && <><DropdownMenuSeparator /><DropdownMenuItem className="text-red-600" onSelect={() => window.setTimeout(() => confirmDestructive({
                              title: 'Xóa quy trình', targetName: workflow.name, confirmLabel: 'Xóa quy trình',
                              description: 'Quy trình sẽ bị xóa và không thể khôi phục từ màn hình này.',
                              errorMessage: 'Không thể xóa quy trình.',
                            }, () => remove.mutateAsync(workflow.id)), 0)}>Xóa quy trình</DropdownMenuItem></>}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!isLoading && !isError && <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm text-slate-500">
        <span role="status">{filtered.length} quy trình</span>
        {totalPages > 1 && <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Trang trước" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}><ChevronLeft className="h-4 w-4" /></Button>
          <span>{safePage} / {totalPages}</span>
          <Button variant="outline" size="icon" aria-label="Trang sau" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}><ChevronRight className="h-4 w-4" /></Button>
        </div>}
      </div>}
    </section>

    <Dialog open={createOpen} onOpenChange={setCreateOpen}><DialogContent
      onCloseAutoFocus={(event) => {
        // The source picker takes focus when replacing the creation dialog.
        if (sourceMode) event.preventDefault();
        else restoreOpener(event);
      }}
      className="max-w-[560px] overflow-y-auto rounded-2xl p-0"
    ><DialogHeader className="border-b px-7 py-6"><DialogTitle className="text-2xl">Tạo quy trình mới</DialogTitle><p className="pt-1 text-slate-500">Chọn cách bắt đầu phù hợp với nhu cầu của bạn.</p></DialogHeader><div className="grid gap-3 p-4 sm:p-6"><CreateCard color="blue" icon={Plus} title="Tạo từ đầu" description="Tự thiết lập từng bước phê duyệt" onClick={() => createDraft.mutate()} /><CreateCard color="violet" icon={FileText} title="Dùng mẫu có sẵn" description="Chọn quy trình mẫu và tùy chỉnh" onClick={() => openSource('template')} /><CreateCard color="emerald" icon={Copy} title="Nhân bản quy trình" description="Tạo bản sao từ quy trình hiện có" onClick={() => openSource('clone')} /></div><DialogFooter className="border-t px-7 py-5"><Button variant="outline" onClick={() => setCreateOpen(false)}>Đóng</Button></DialogFooter></DialogContent></Dialog>

    <Dialog open={Boolean(sourceMode)} onOpenChange={(open) => { if (!open) setSourceMode(null); }}><DialogContent onCloseAutoFocus={restoreOpener} className="max-w-xl"><DialogHeader><DialogTitle>{sourceMode === 'template' ? 'Chọn mẫu quy trình' : 'Chọn quy trình để nhân bản'}</DialogTitle><p className="text-sm text-slate-500">Bản nháp mới chỉ giữ cấu hình. Các công việc và lịch sử xử lý vẫn thuộc quy trình gốc.</p></DialogHeader><Input aria-label="Tìm quy trình nguồn" placeholder="Tìm theo tên hoặc mô tả..." value={sourceSearch} onChange={(event) => setSourceSearch(event.target.value)} /><div className="max-h-[55vh] space-y-2 overflow-y-auto">{sourceRows.map((workflow) => <button key={workflow.id} disabled={clone.isPending} onClick={() => clone.mutate(workflow)} className="flex w-full items-center justify-between rounded-lg border p-4 text-left hover:border-blue-300 hover:bg-blue-50"><span><b>{workflow.name}</b><small className="mt-1 block text-slate-500">{workflow.steps.length} bước · {workflow.steps.slice(0,3).map((step)=>WORKFLOW_STEP_UX[step.step_type].shortLabel).join(' → ') || 'Chưa cấu hình'}</small></span><ChevronRight className="h-4 w-4" /></button>)}</div></DialogContent></Dialog>

    <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
      <DialogContent className="max-h-[94vh] w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-[calc(100vw-3rem)] xl:max-w-7xl">
        <DialogHeader>
          <DialogTitle>Luồng xử lý: {preview?.name}</DialogTitle>
          <p className="text-sm text-slate-500">WF-PR-{String(preview?.id || 0).padStart(3, '0')} · {preview?.steps.length || 0} bước
            {preview?.updated_at && ` · Cập nhật ${new Date(preview.updated_at).toLocaleString('vi-VN')}`}</p>
          {preview?.description && <p className="text-sm text-slate-600">{preview.description}</p>}
          {preview && assignedTo(preview).length > 0 && <p className="text-sm text-slate-600">Loại văn bản · {assignedTo(preview).map(type => [type.name, type.code].filter(Boolean).join(' – ')).join(', ')}</p>}
        </DialogHeader>
        <div className="min-h-0 min-w-0 overflow-y-auto pr-1">
          {preview && <WorkflowPreview workflowId={preview.id} />}
        </div>
        <DialogFooter>{canUpdate && preview && <Button onClick={() => openConfiguration(preview.id)}>Cấu hình quy trình</Button>}</DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}

function CreateCard({ color, icon: Icon, title, description, onClick }: { color: 'blue'|'violet'|'emerald'; icon: typeof Plus; title: string; description: string; onClick: () => void }) {
  const palette = color === 'blue' ? 'border-blue-200 bg-blue-50 text-blue-600' : color === 'violet' ? 'border-violet-200 bg-violet-50 text-violet-600' : 'border-emerald-200 bg-emerald-50 text-emerald-600';
  return <button type="button" onClick={onClick}
    className="group flex items-center gap-3 rounded-xl border p-4 text-left transition hover:border-blue-300 hover:bg-slate-50">
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${palette}`}><Icon className="h-5 w-5" /></span>
    <span className="min-w-0 flex-1"><b className="block text-sm">{title}</b><span className="mt-1 block text-xs text-slate-500">{description}</span></span>
    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-blue-600" />
  </button>;
}
