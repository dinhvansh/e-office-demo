'use client';

import '@/features/admin/admin-table.css';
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
type StatusFilter = 'all' | 'draft' | 'active' | 'paused' | 'invalid';

const PAGE_SIZE = 10;

function workflowStatus(workflow: WorkflowItem) {
  if (!workflow.steps.length) return { key: 'invalid' as const, label: 'Cần cấu hình', className: 'border-red-200 bg-red-50 text-red-700' };
  if (workflow.is_active) return { key: 'active' as const, label: 'Đang hoạt động', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
  return { key: 'draft' as const, label: 'Bản nháp', className: 'border-slate-200 bg-slate-50 text-slate-600' };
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
  const documentTypeByWorkflow = useMemo(() => {
    const map = new Map<number, DocumentType>();
    documentTypes.forEach((type) => { if (type.default_workflow_id) map.set(type.default_workflow_id, type); });
    return map;
  }, [documentTypes]);
  const documentTypesByWorkflow = useMemo(() => {
    const map = new Map<number, DocumentType[]>();
    documentTypes.forEach((type) => {
      if (!type.default_workflow_id) return;
      map.set(type.default_workflow_id, [...(map.get(type.default_workflow_id) || []), type]);
    });
    return map;
  }, [documentTypes]);

  const filtered = useMemo(() => workflows.filter((workflow) => {
    const type = workflow.document_type || documentTypeByWorkflow.get(workflow.id);
    const text = `${workflow.name} ${workflow.description || ''} ${type?.name || ''} ${type?.code || ''}`.toLowerCase();
    const matchesSearch = !search.trim() || text.includes(search.trim().toLowerCase());
    const matchesType = documentType === 'all' || String(type?.id) === documentType;
    const current = workflowStatus(workflow).key;
    const matchesStatus = status === 'all' || current === status || (status === 'paused' && current === 'draft');
    return matchesSearch && matchesType && matchesStatus;
  }), [documentType, documentTypeByWorkflow, search, status, workflows]);

  const counts = useMemo(() => ({
    all: workflows.length,
    draft: workflows.filter((item) => workflowStatus(item).key === 'draft').length,
    active: workflows.filter((item) => workflowStatus(item).key === 'active').length,
    paused: workflows.filter((item) => workflowStatus(item).key === 'draft').length,
    invalid: workflows.filter((item) => workflowStatus(item).key === 'invalid').length,
  }), [workflows]);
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

    <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
      <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input aria-label="Tìm quy trình" className="pl-10" placeholder="Tìm theo tên, mã quy trình..." value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></div>
        <Select value={documentType} onValueChange={(value) => { setDocumentType(value); setPage(1); }}><SelectTrigger aria-label="Loại văn bản" className="w-full lg:w-56"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Loại văn bản</SelectItem>{documentTypes.map((type) => <SelectItem key={type.id} value={String(type.id)}>{type.name}</SelectItem>)}</SelectContent></Select>
        <Button variant="outline" onClick={clearFilters}><RotateCcw className="mr-2 h-4 w-4" />Xóa bộ lọc</Button>
      </div>
      <div className="flex flex-wrap gap-1 border-t px-3 py-2">
        {([{key:'all',label:'Tất cả'},{key:'draft',label:'Bản nháp'},{key:'active',label:'Đang hoạt động'},{key:'paused',label:'Tạm dừng'},{key:'invalid',label:'Không hợp lệ'}] as const).map((item) => <button aria-pressed={status === item.key} key={item.key} onClick={() => { setStatus(item.key); setPage(1); }} className={`whitespace-nowrap border-b-2 px-2 py-2 text-sm font-medium ${status === item.key ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-600 hover:text-slate-950'}`}>{item.label} <span className="ml-1 text-slate-400">({counts[item.key]})</span></button>)}
      </div>
    </section>

    <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
      {isLoading ? (
        <div className="divide-y">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-16 animate-pulse bg-slate-50" />)}</div>
      ) : isError ? (
        <div className="flex flex-col items-center gap-3 py-16"><AlertTriangle className="h-8 w-8 text-amber-500" /><p>Không thể tải danh sách quy trình.</p><Button variant="outline" onClick={() => void refetch()}>Thử lại</Button></div>
      ) : rows.length === 0 ? (
        <div className="py-20 text-center"><Workflow className="mx-auto h-10 w-10 text-slate-300" /><h2 className="mt-4 font-semibold">Không có quy trình phù hợp</h2><p className="mt-1 text-sm text-slate-500">Thay đổi bộ lọc hoặc tạo quy trình mới.</p></div>
      ) : (
        <div className="overflow-x-auto">
          <div className="admin-table-panel">
            <table className="w-full table-fixed">
            <colgroup><col className="w-[21%]" /><col className="w-[17%]" /><col /><col className="w-44" /><col className="w-40" /></colgroup>
            <thead className="border-b bg-slate-50/80 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr><th className="px-5 py-4">Tên quy trình</th><th className="px-5 py-4">Loại văn bản</th><th className="px-5 py-4">Cấu trúc</th><th className="px-5 py-4">Trạng thái</th><th className="px-5 py-4 text-right">Thao tác</th></tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((workflow) => {
                const current = workflowStatus(workflow);
                const assignedTypes = workflow.document_type
                  ? [workflow.document_type]
                  : documentTypesByWorkflow.get(workflow.id) || [];
                const type = assignedTypes[0] || documentTypeByWorkflow.get(workflow.id);
                return (
                  <tr key={workflow.id} {...rowNavigation(() => setPreview(workflow))} className="cursor-pointer hover:bg-slate-50/70">
                    <td data-label="Tên quy trình" className="px-5 py-4">
                      <span className="block text-xs text-blue-600">WF-PR-{String(workflow.id).padStart(3, '0')}</span>
                      <button className="text-left font-medium hover:text-blue-600" onClick={() => setPreview(workflow)}>{workflow.name}</button><p className="mt-1 truncate text-xs text-slate-500">{workflow.description || 'Không có mô tả'}</p></td>
                    <td data-label="Loại văn bản" className="px-5 py-4 text-sm text-slate-600">{assignedTypes.length ? <div className="space-y-1">{assignedTypes.map((item) => <span key={item.id} className="block"><span>{item.name}</span>{item.code && <span className="ml-1 text-xs text-slate-400">{item.code}</span>}</span>)}<Link href="/document-types" className="text-xs text-blue-600 hover:underline">Chỉnh gán</Link></div> : 'Chưa gán loại văn bản'}</td>
                    <td data-label="Cấu trúc" className="px-5 py-4"><WorkflowListFlowSummary workflowId={workflow.id} workflowName={workflow.name} steps={workflow.steps.map((step) => ({ id: step.id, label: step.step_name, stepType: step.step_type, assignmentLabel: getWorkflowAssignmentLabel(step) }))} blocks={workflow.blocks} documentTypeName={type?.name} onViewFlow={() => setPreview(workflow)} /></td>
                    <td data-label="Trạng thái" className="px-5 py-4"><Badge variant="outline" className={current.className}>● {current.label}</Badge>
                      <p className="mt-2 text-xs text-slate-500">Cập nhật {workflow.updated_at ? new Date(workflow.updated_at).toLocaleDateString('vi-VN') : '—'}</p>
                    </td>
                    <td className="px-3 py-4">
                      <div className="flex flex-wrap justify-end gap-1">
                        {canUpdate && <Button variant="ghost" size="icon" aria-label={`Sửa ${workflow.name}`} onClick={() => router.push(`/workflows/${workflow.id}/configure`)}><Edit3 className="h-4 w-4" /></Button>}
                        {canCreate && <Button variant="ghost" size="icon" aria-label={`Nhân bản ${workflow.name}`} onClick={(event) => { dialogOpener.current = event.currentTarget; setSourceMode('clone'); clone.mutate(workflow); }}><Copy className="h-4 w-4" /></Button>}
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`Thêm thao tác cho ${workflow.name}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {canUpdate && <DropdownMenuItem onClick={() => toggleActive.mutate({ id: workflow.id, active: !workflow.is_active })}>{workflow.is_active ? 'Tạm dừng' : 'Kích hoạt'}</DropdownMenuItem>}
                            <DropdownMenuItem onSelect={() => window.setTimeout(() => setPreview(workflow), 0)}>Xem chi tiết</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => window.setTimeout(() => setPreview(workflow), 0)}>Cấu hình bước xử lý</DropdownMenuItem>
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
        </div>
      )}
      <div className="flex flex-col justify-between gap-4 border-t px-5 py-4 text-sm text-slate-500 sm:flex-row sm:items-center"><span>Hiển thị {filtered.length ? (safePage-1)*PAGE_SIZE+1 : 0}–{Math.min(safePage*PAGE_SIZE,filtered.length)} của {filtered.length} kết quả</span><div className="flex items-center gap-2"><Button variant="outline" size="icon" aria-label="Trang trước" disabled={safePage<=1} onClick={() => setPage(safePage-1)}><ChevronLeft className="h-4 w-4" /></Button><span className="rounded-md bg-blue-600 px-3 py-2 text-white">{safePage}</span><span>/ {totalPages}</span><Button variant="outline" size="icon" aria-label="Trang sau" disabled={safePage>=totalPages} onClick={() => setPage(safePage+1)}><ChevronRight className="h-4 w-4" /></Button></div></div>
    </section>

    <Dialog open={createOpen} onOpenChange={setCreateOpen}><DialogContent
      onCloseAutoFocus={(event) => {
        // The source picker takes focus when replacing the creation dialog.
        if (sourceMode) event.preventDefault();
        else restoreOpener(event);
      }}
      className="max-w-[920px] overflow-y-auto rounded-2xl p-0"
    ><DialogHeader className="border-b px-7 py-6"><DialogTitle className="text-2xl">Tạo quy trình mới</DialogTitle><p className="pt-1 text-slate-500">Chọn cách bắt đầu phù hợp với nhu cầu của bạn.</p></DialogHeader><div className="grid gap-4 p-7 md:grid-cols-3"><CreateCard color="blue" icon={Plus} title="Tạo từ đầu" description="Tự thiết lập từng bước phê duyệt" onClick={() => createDraft.mutate()} /><CreateCard color="violet" icon={FileText} title="Dùng mẫu có sẵn" description="Chọn quy trình mẫu và tùy chỉnh" onClick={() => openSource('template')} /><CreateCard color="emerald" icon={Copy} title="Nhân bản quy trình" description="Sao chép từ flow đang sử dụng" onClick={() => openSource('clone')} /></div><DialogFooter className="border-t px-7 py-5"><Button variant="outline" onClick={() => setCreateOpen(false)}>Đóng</Button></DialogFooter></DialogContent></Dialog>

    <Dialog open={Boolean(sourceMode)} onOpenChange={(open) => { if (!open) setSourceMode(null); }}><DialogContent onCloseAutoFocus={restoreOpener} className="max-w-xl"><DialogHeader><DialogTitle>{sourceMode === 'template' ? 'Chọn mẫu quy trình' : 'Chọn quy trình để nhân bản'}</DialogTitle><p className="text-sm text-slate-500">Bản mới là draft độc lập; không sao chép runtime, task hoặc lịch sử.</p></DialogHeader><Input aria-label="Tìm quy trình nguồn" placeholder="Tìm theo tên hoặc mô tả..." value={sourceSearch} onChange={(event) => setSourceSearch(event.target.value)} /><div className="max-h-[55vh] space-y-2 overflow-y-auto">{sourceRows.map((workflow) => <button key={workflow.id} disabled={clone.isPending} onClick={() => clone.mutate(workflow)} className="flex w-full items-center justify-between rounded-lg border p-4 text-left hover:border-blue-300 hover:bg-blue-50"><span><b>{workflow.name}</b><small className="mt-1 block text-slate-500">{workflow.steps.length} bước · {workflow.steps.slice(0,3).map((step)=>WORKFLOW_STEP_UX[step.step_type].shortLabel).join(' → ') || 'Chưa cấu hình'}</small></span><ChevronRight className="h-4 w-4" /></button>)}</div></DialogContent></Dialog>

    <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
      <DialogContent className="max-h-[94vh] w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-[calc(100vw-3rem)] xl:max-w-7xl">
        <DialogHeader>
          <DialogTitle>Luồng xử lý: {preview?.name}</DialogTitle>
          <p className="text-sm text-slate-500">WF-PR-{String(preview?.id || 0).padStart(3, '0')} · {preview?.steps.length || 0} bước</p>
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
  return <button type="button" onClick={onClick} className="group rounded-xl border p-5 text-left transition hover:border-blue-300 hover:shadow-sm"><span className={`mb-5 flex h-12 w-12 items-center justify-center rounded-xl border ${palette}`}><Icon className="h-6 w-6" /></span><b className="block text-lg">{title}</b><span className="mt-2 block min-h-12 text-sm leading-6 text-slate-500">{description}</span><span className="mt-5 inline-flex items-center font-semibold text-blue-600">Chọn <ChevronRight className="ml-1 h-4 w-4" /></span></button>;
}
