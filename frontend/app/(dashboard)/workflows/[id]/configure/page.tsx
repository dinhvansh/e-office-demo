'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, GripVertical, Plus, Save, Trash2, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { WORKFLOW_STEP_UX, getWorkflowAssignmentLabel, type WorkflowAssignment, type WorkflowRuntimeStepType } from '@/lib/workflow-runtime-ux';

type Step = { id?: number; step_name: string; step_order?: number; step_type: WorkflowRuntimeStepType; assignments: WorkflowAssignment[]; due_in_days?: number };
type Flow = { id: number; name: string; description?: string | null; is_active: boolean; steps: Step[]; document_type?: { name: string; code?: string | null } | null };
type WizardStep = 1 | 2 | 3;

const stepTypes: WorkflowRuntimeStepType[] = ['APPROVAL', 'INTERNAL_ELECTRONIC_SIGN', 'USB_TOKEN_SIGN', 'EXTERNAL_SIGN'];
const assignmentTypes = ['USER', 'MANAGER', 'DEPARTMENT', 'POSITION', 'EXTERNAL_PLACEHOLDER'] as const;
const assignmentTypeLabels = { USER: 'Người dùng cụ thể', MANAGER: 'Quản lý trực tiếp', DEPARTMENT: 'Trưởng phòng ban', POSITION: 'Chức danh trong phòng ban', EXTERNAL_PLACEHOLDER: 'Người ký bên ngoài' } as const;

function emptyAssignment(stepType: WorkflowRuntimeStepType): WorkflowAssignment {
  return stepType === 'EXTERNAL_SIGN' ? { assignment_type: 'EXTERNAL_PLACEHOLDER', quantity: 1 } : { assignment_type: 'USER' };
}

function isValidStep(step: Step) {
  const assignment = step.assignments[0];
  return Boolean(step.step_name.trim() && assignment && (
    assignment.assignment_type === 'MANAGER' || assignment.assignment_type === 'EXTERNAL_PLACEHOLDER' || assignment.user_id || assignment.department_id || assignment.position_id
  ));
}

export default function ConfigureWorkflowPage() {
  const { id } = useParams<{ id: string }>();
  const workflowId = Number(id);
  const router = useRouter();
  const { fetchJson } = useAuth();
  const queryClient = useQueryClient();
  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [selected, setSelected] = useState<Step | null>(null);
  const [pendingInsertAt, setPendingInsertAt] = useState<number | null>(null);
  const [draggedStepIndex, setDraggedStepIndex] = useState<number | null>(null);
  const [activationConfirmed, setActivationConfirmed] = useState(false);
  const [activationDialogOpen, setActivationDialogOpen] = useState(false);
  const [metadata, setMetadata] = useState<{ name: string; description: string } | null>(null);
  const { data: flow, isLoading, isError } = useQuery({ queryKey: ['workflow', workflowId], enabled: Number.isInteger(workflowId), queryFn: async () => { const response: any = await fetchJson(`/workflows/${workflowId}`); return (response.workflow || response) as Flow; } });
  const { data: usersResponse = [] } = useQuery({ queryKey: ['users'], queryFn: () => fetchJson<any>('/users') });
  const { data: departmentsResponse = [] } = useQuery({ queryKey: ['departments'], queryFn: () => fetchJson<any>('/departments') });
  const { data: positionsResponse = [] } = useQuery({ queryKey: ['positions'], queryFn: () => fetchJson<any>('/positions') });
  const users = Array.isArray(usersResponse) ? usersResponse : usersResponse?.users || [];
  const departments = Array.isArray(departmentsResponse) ? departmentsResponse : departmentsResponse?.departments || [];
  const positions = Array.isArray(positionsResponse) ? positionsResponse : positionsResponse?.positions || [];
  const steps = useMemo(() => [...(flow?.steps || [])].sort((left, right) => (left.step_order || 0) - (right.step_order || 0)), [flow]);
  const allStepsValid = steps.length > 0 && steps.every(isValidStep);
  const metadataValue = metadata || { name: flow?.name || '', description: flow?.description || '' };

  const refresh = async () => { await queryClient.invalidateQueries({ queryKey: ['workflow', workflowId] }); await queryClient.invalidateQueries({ queryKey: ['workflows'] }); };

  const saveMetadata = useMutation({
    mutationFn: () => fetchJson(`/workflows/${workflowId}`, { method: 'PUT', body: JSON.stringify({ name: metadataValue.name.trim(), description: metadataValue.description.trim() }) }),
    onSuccess: async () => { setMetadata(null); await refresh(); toast.success('Đã lưu thông tin bản nháp'); },
    onError: (error: any) => toast.error(error?.message || 'Không thể lưu thông tin'),
  });
  const saveStep = useMutation({
    mutationFn: () => {
      if (!selected || !isValidStep(selected)) throw new Error('Nhập tên bước và assignment hợp lệ trước khi lưu.');
      const payload = { step_name: selected.step_name.trim(), step_type: selected.step_type, assignments: selected.assignments, due_in_days: Number(selected.due_in_days || 3) };
      return fetchJson(selected.id ? `/workflows/steps/${selected.id}` : `/workflows/${workflowId}/steps`, { method: selected.id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: async (result: any) => {
      const createdStep = result?.step || result;
      if (!selected?.id && pendingInsertAt !== null && createdStep?.id) {
        const reordered = [...steps];
        reordered.splice(pendingInsertAt, 0, createdStep);
        await fetchJson(`/workflows/${workflowId}/steps/reorder`, { method: 'POST', body: JSON.stringify({ steps: reordered.map((step, order) => ({ id: step.id, step_order: order + 1 })) }) });
      }
      setSelected(null);
      setPendingInsertAt(null);
      await refresh();
      toast.success('Đã lưu bước Runtime V2');
    },
    onError: (error: any) => toast.error(error?.message || 'Không thể lưu bước'),
  });
  const activate = useMutation({
    mutationFn: () => fetchJson(`/workflows/${workflowId}`, { method: 'PUT', body: JSON.stringify({ is_active: true }) }),
    onSuccess: async () => { await refresh(); toast.success('Đã kích hoạt quy trình'); router.push('/workflows'); },
    onError: (error: any) => toast.error(error?.message || 'Không thể kích hoạt quy trình'),
  });

  const setAssignment = (assignment: WorkflowAssignment) => selected && setSelected({ ...selected, assignments: [assignment] });
  const addStep = (stepType: WorkflowRuntimeStepType, insertAt = steps.length) => { setPendingInsertAt(insertAt); setSelected({ step_name: WORKFLOW_STEP_UX[stepType].label, step_type: stepType, assignments: [emptyAssignment(stepType)], due_in_days: 3 }); };
  const deleteStep = async () => { if (!selected?.id || !window.confirm(`Xóa bước “${selected.step_name}”?`)) return; try { await fetchJson(`/workflows/steps/${selected.id}`, { method: 'DELETE' }); setSelected(null); await refresh(); toast.success('Đã xóa bước'); } catch (error: any) { toast.error(error?.message || 'Không thể xóa bước'); } };
  const moveStep = async (index: number, direction: -1 | 1) => { const target = index + direction; if (target < 0 || target >= steps.length) return; const reordered = [...steps]; [reordered[index], reordered[target]] = [reordered[target], reordered[index]]; try { await fetchJson(`/workflows/${workflowId}/steps/reorder`, { method: 'POST', body: JSON.stringify({ steps: reordered.map((step, order) => ({ id: step.id, step_order: order + 1 })) }) }); await refresh(); } catch (error: any) { toast.error(error?.message || 'Không thể đổi thứ tự bước'); } };
  const moveStepTo = async (from: number, to: number) => { if (from === to || from < 0 || to < 0 || from >= steps.length || to >= steps.length) return; const reordered = [...steps]; const [moved] = reordered.splice(from, 1); reordered.splice(to, 0, moved); try { await fetchJson(`/workflows/${workflowId}/steps/reorder`, { method: 'POST', body: JSON.stringify({ steps: reordered.map((step, order) => ({ id: step.id, step_order: order + 1 })) }) }); await refresh(); } catch (error: any) { toast.error(error?.message || 'Không thể đổi thứ tự bước'); } };

  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => { if (!metadata && !selected) return; event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [metadata, selected]);

  if (isLoading) return <div className="p-8 text-slate-500">Đang tải cấu hình quy trình…</div>;
  if (isError || !flow) return <div className="p-8"><p className="text-red-600">Không thể tải quy trình.</p><Button className="mt-4" onClick={() => router.push('/workflows')}>Quay lại danh sách</Button></div>;

  const wizard = [{ value: 1 as const, label: 'Thông tin' }, { value: 2 as const, label: 'Thiết kế luồng' }, { value: 3 as const, label: 'Áp dụng & kích hoạt' }];
  return <div className="mx-auto max-w-[1600px] space-y-6 pb-10">
    <header className="sticky top-0 z-20 -mx-4 border-b bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6"><div className="flex flex-wrap items-center justify-between gap-3"><Button variant="ghost" onClick={() => router.push('/workflows')}><ArrowLeft className="mr-2 h-4 w-4" />Quay lại</Button><div className="min-w-0 text-center"><h1 className="truncate text-lg font-semibold text-slate-900">{flow.name}</h1><p className="text-xs text-slate-500">Tuần tự · tất cả người được gán</p></div><Badge variant="outline" className={flow.is_active ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-50 text-slate-700'}>{flow.is_active ? 'Đang hoạt động' : 'Bản nháp'}</Badge></div></header>

    <nav aria-label="Các bước cấu hình" className="grid grid-cols-3 rounded-xl border bg-white p-1">{wizard.map((item) => <button key={item.value} type="button" onClick={() => item.value < wizardStep || (item.value === 2 && metadataValue.name.trim()) ? setWizardStep(item.value) : undefined} className={`rounded-lg px-2 py-3 text-center text-sm font-medium ${wizardStep === item.value ? 'bg-blue-600 text-white shadow-sm' : item.value < wizardStep ? 'text-blue-700' : 'text-slate-500'}`}><span className="mr-1 inline-flex h-5 w-5 items-center justify-center rounded-full border text-xs">{item.value}</span>{item.label}</button>)}</nav>

    {wizardStep === 1 && <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"><div className="space-y-5 rounded-2xl border bg-white p-6"><div><h2 className="text-xl font-semibold">Thông tin quy trình</h2><p className="mt-1 text-sm text-slate-500">Lưu bản nháp trước khi thiết kế các bước xử lý.</p></div><div className="space-y-2"><Label htmlFor="workflow-name">Tên quy trình *</Label><Input id="workflow-name" value={metadataValue.name} onChange={(event) => setMetadata({ ...metadataValue, name: event.target.value })} /></div><div className="space-y-2"><Label htmlFor="workflow-description">Mô tả</Label><Textarea id="workflow-description" value={metadataValue.description} onChange={(event) => setMetadata({ ...metadataValue, description: event.target.value })} rows={5} /></div><div className="flex justify-end gap-3"><Button onClick={() => saveMetadata.mutate()} disabled={!metadataValue.name.trim() || saveMetadata.isPending}><Save className="mr-2 h-4 w-4" />Lưu bản nháp</Button><Button onClick={async () => { await saveMetadata.mutateAsync(); setWizardStep(2); }} disabled={!metadataValue.name.trim() || saveMetadata.isPending}>Tiếp tục <ChevronRight className="ml-2 h-4 w-4" /></Button></div></div><aside className="rounded-2xl border bg-slate-50 p-5"><h3 className="font-semibold">Tóm tắt quy trình</h3><dl className="mt-4 space-y-3 text-sm"><div><dt className="text-slate-500">Trạng thái</dt><dd className="font-medium">{flow.is_active ? 'Đang hoạt động' : 'Bản nháp'}</dd></div><div><dt className="text-slate-500">Số bước</dt><dd className="font-medium">{steps.length}</dd></div><div><dt className="text-slate-500">Cách thực hiện</dt><dd className="font-medium">Tuần tự</dd></div><div><dt className="text-slate-500">Hoàn tất bước</dt><dd className="font-medium">Tất cả người được gán</dd></div>{flow.document_type && <div><dt className="text-slate-500">Loại văn bản</dt><dd className="font-medium">{flow.document_type.code || flow.document_type.name}</dd></div>}</dl></aside></section>}

    {wizardStep === 2 && <section className="space-y-4"><div className="flex items-center justify-between"><div><h2 className="text-xl font-semibold">Thiết kế luồng tuần tự</h2><p className="text-sm text-slate-500">Thêm hoặc sắp xếp bốn loại bước Runtime V2; không tạo nhánh song song.</p></div><Button variant="outline" onClick={() => setWizardStep(1)}><ChevronLeft className="mr-2 h-4 w-4" />Thông tin</Button></div><div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)_360px]"><aside className="rounded-2xl border bg-white p-3"><p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Thư viện bước</p>{stepTypes.map((type) => <Button key={type} variant="ghost" className="mb-1 h-auto w-full justify-start whitespace-normal py-3 text-left" onClick={() => addStep(type)}><Plus className="mr-2 h-4 w-4 shrink-0" /><span><span className="block">{WORKFLOW_STEP_UX[type].label}</span><span className="block text-xs font-normal text-slate-500">Thêm vào luồng tuần tự</span></span></Button>)}</aside><main className="min-h-[480px] rounded-2xl border bg-slate-50 p-5"><div className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-500"><Workflow className="h-4 w-4" />Bắt đầu</div>{steps.length ? <ol className="space-y-3">{steps.map((step, index) => <li key={step.id} className="relative" draggable onDragStart={() => setDraggedStepIndex(index)} onDragOver={(event) => event.preventDefault()} onDrop={() => { if (draggedStepIndex !== null) void moveStepTo(draggedStepIndex, index); setDraggedStepIndex(null); }}><div className="flex items-center gap-3 rounded-xl border bg-white p-4 shadow-sm"><span className="rounded-full bg-blue-50 px-2 py-1 text-sm font-bold text-blue-700">{index + 1}</span><button type="button" onClick={() => setSelected(step)} className="min-w-0 flex-1 text-left"><b className="block truncate">{step.step_name}</b><span className="mt-1 block text-sm text-slate-500">{WORKFLOW_STEP_UX[step.step_type].label} · {getWorkflowAssignmentLabel(step)}</span></button>{isValidStep(step) ? <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-label="Bước hợp lệ" /> : <span className="text-xs font-medium text-amber-700">Cần cấu hình</span>}<div className="flex"><Button size="icon" variant="ghost" aria-label={`Đưa bước ${index + 1} lên`} disabled={index === 0} onClick={() => void moveStep(index, -1)}>↑</Button><Button size="icon" variant="ghost" aria-label={`Đưa bước ${index + 1} xuống`} disabled={index === steps.length - 1} onClick={() => void moveStep(index, 1)}>↓</Button><GripVertical className="my-auto h-4 w-4 cursor-grab text-slate-300" aria-label="Kéo để đổi thứ tự" /></div></div><Button size="sm" variant="ghost" className="mx-auto mt-1 flex text-xs text-blue-600" onClick={() => addStep('APPROVAL', index + 1)}><Plus className="mr-1 h-3 w-3" />Chèn bước sau vị trí {index + 1}</Button>{index < steps.length - 1 && <div className="ml-7 h-3 border-l-2 border-dashed border-blue-200" />}</li>)}</ol> : <div className="flex h-80 flex-col items-center justify-center text-center text-slate-500"><Plus className="mb-3 h-8 w-8" /><p className="font-medium">Chưa có bước xử lý</p><p className="mt-1 text-sm">Chọn một loại bước ở thư viện bên trái để bắt đầu.</p></div>}</main><aside className="rounded-2xl border bg-white p-5">{selected ? <div className="space-y-4"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Thuộc tính bước</p><h3 className="mt-1 font-semibold">{selected.id ? 'Chỉnh sửa bước' : 'Bước mới'}</h3></div><div className="space-y-2"><Label htmlFor="step-name">Tên bước *</Label><Input id="step-name" value={selected.step_name} onChange={(event) => setSelected({ ...selected, step_name: event.target.value })} /></div><div className="space-y-2"><Label>Loại bước</Label><Select value={selected.step_type} onValueChange={(value) => { const stepType = value as WorkflowRuntimeStepType; setSelected({ ...selected, step_type: stepType, assignments: [emptyAssignment(stepType)] }); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{stepTypes.map((type) => <SelectItem key={type} value={type}>{WORKFLOW_STEP_UX[type].label}</SelectItem>)}</SelectContent></Select><p className="text-xs text-slate-500">Loại bước là authority Runtime V2; không tự suy luận phương thức ký.</p></div><div className="space-y-2"><Label>Người xử lý *</Label><Select value={selected.assignments[0]?.assignment_type} onValueChange={(value) => setAssignment({ assignment_type: value as WorkflowAssignment['assignment_type'], quantity: value === 'EXTERNAL_PLACEHOLDER' ? 1 : undefined })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{assignmentTypes.filter((type) => selected.step_type === 'EXTERNAL_SIGN' ? type === 'EXTERNAL_PLACEHOLDER' : type !== 'EXTERNAL_PLACEHOLDER').map((type) => <SelectItem key={type} value={type}>{assignmentTypeLabels[type]}</SelectItem>)}</SelectContent></Select></div>{selected.assignments[0]?.assignment_type === 'USER' && <div className="space-y-2"><Label>Người dùng</Label><Select value={String(selected.assignments[0].user_id || '')} onValueChange={(value) => setAssignment({ assignment_type: 'USER', user_id: Number(value) })}><SelectTrigger><SelectValue placeholder="Chọn người dùng" /></SelectTrigger><SelectContent>{users.map((user: any) => <SelectItem key={user.id} value={String(user.id)}>{user.full_name || user.email}</SelectItem>)}</SelectContent></Select></div>}{selected.assignments[0]?.assignment_type === 'DEPARTMENT' && <div className="space-y-2"><Label>Phòng ban</Label><Select value={String(selected.assignments[0].department_id || '')} onValueChange={(value) => setAssignment({ assignment_type: 'DEPARTMENT', department_id: Number(value) })}><SelectTrigger><SelectValue placeholder="Chọn phòng ban" /></SelectTrigger><SelectContent>{departments.map((department: any) => <SelectItem key={department.id} value={String(department.id)}>{department.name}</SelectItem>)}</SelectContent></Select></div>}{selected.assignments[0]?.assignment_type === 'POSITION' && <div className="space-y-2"><Label>Chức danh</Label><Select value={String(selected.assignments[0].position_id || '')} onValueChange={(value) => setAssignment({ assignment_type: 'POSITION', position_id: Number(value) })}><SelectTrigger><SelectValue placeholder="Chọn chức danh" /></SelectTrigger><SelectContent>{positions.map((position: any) => <SelectItem key={position.id} value={String(position.id)}>{position.name}</SelectItem>)}</SelectContent></Select></div>}{selected.assignments[0]?.assignment_type === 'EXTERNAL_PLACEHOLDER' && <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">Workflow lưu placeholder. Thông tin người ký ngoài được nhập theo luồng ký, không thêm signer thủ công tại đây.</p>}<div className="space-y-2"><Label htmlFor="step-sla">SLA (ngày)</Label><Input id="step-sla" type="number" min="1" value={selected.due_in_days || 3} onChange={(event) => setSelected({ ...selected, due_in_days: Number(event.target.value) })} /></div><Button className="w-full" onClick={() => saveStep.mutate()} disabled={saveStep.isPending}>Lưu bước</Button>{selected.id && <Button className="w-full" variant="outline" onClick={() => void deleteStep()}><Trash2 className="mr-2 h-4 w-4" />Xóa bước</Button>}</div> : <div className="flex min-h-48 items-center text-sm text-slate-500">Chọn một node hoặc thêm bước để cấu hình.</div>}</aside></div><div className="flex justify-end"><Button onClick={() => setWizardStep(3)} disabled={!allStepsValid}>Tiếp tục review <ChevronRight className="ml-2 h-4 w-4" /></Button></div></section>}

    {wizardStep === 3 && <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]"><div className="rounded-2xl border bg-white p-6"><div className="flex items-start justify-between gap-4"><div><h2 className="text-xl font-semibold">Áp dụng & kích hoạt</h2><p className="mt-1 text-sm text-slate-500">Kiểm tra luồng trước khi cho phép sử dụng trong trình ký.</p></div><Button variant="outline" onClick={() => setWizardStep(2)}><ChevronLeft className="mr-2 h-4 w-4" />Sửa luồng</Button></div><ol className="mt-6 space-y-3">{steps.map((step, index) => <li key={step.id} className="flex gap-3 rounded-xl border p-4"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-bold text-blue-700">{index + 1}</span><div><p className="font-medium">{step.step_name}</p><p className="text-sm text-slate-500">{WORKFLOW_STEP_UX[step.step_type].label} · {getWorkflowAssignmentLabel(step)}</p></div><CheckCircle2 className="ml-auto h-5 w-5 text-emerald-600" /></li>)}</ol></div><aside className="rounded-2xl border bg-slate-50 p-5"><h3 className="font-semibold">Checklist kích hoạt</h3><ul className="mt-4 space-y-3 text-sm">{[{ label: 'Có ít nhất một bước xử lý', pass: steps.length > 0 }, { label: 'Mỗi bước có tên và assignment hợp lệ', pass: allStepsValid }, { label: 'Luồng chỉ chạy tuần tự', pass: true }, { label: 'Mọi bước hoàn tất theo tất cả người được gán', pass: true }].map((item) => <li key={item.label} className="flex gap-2"><CheckCircle2 className={`h-5 w-5 shrink-0 ${item.pass ? 'text-emerald-600' : 'text-slate-300'}`} />{item.label}</li>)}</ul><label className="mt-6 flex gap-2 rounded-lg border bg-white p-3 text-sm"><input type="checkbox" checked={activationConfirmed} onChange={(event) => setActivationConfirmed(event.target.checked)} />Tôi đã kiểm tra và xác nhận thông tin chính xác.</label><Button className="mt-4 w-full" disabled={!allStepsValid || !activationConfirmed || activate.isPending} onClick={() => setActivationDialogOpen(true)}>Kích hoạt quy trình</Button></aside></section>}
    <ConfirmDialog open={activationDialogOpen} onOpenChange={setActivationDialogOpen} onConfirm={() => activate.mutate()} title="Kích hoạt quy trình?" description="Quy trình sẽ sẵn sàng được dùng để tạo runtime mới. Hãy chắc chắn các bước và assignment đã chính xác." confirmText="Kích hoạt" variant="warning" icon="warning" />
  </div>;
}
