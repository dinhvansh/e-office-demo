'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LockKeyhole, Plus, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/components/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

type AssignmentType = 'USER' | 'DEPARTMENT' | 'POSITION';
type Assignment = { assignment_type: AssignmentType; user_id?: number | null; department_id?: number | null; position_id?: number | null };
type Policy = { allowed_assignment_types: AssignmentType[]; minimum_assignees: number; maximum_assignees: number; allow_self: boolean };
type Step = { id: number; step_order: number; step_name: string; step_type: string; assignment_policy: Policy | null; assignments: Assignment[] };
type AssignmentData = { sign_request_id: number; workflow_id: number; workflow_name: string; steps: Step[] };
type User = { id: number; email: string; full_name?: string | null };
type Department = { id: number; name: string };
type Position = { id: number; name: string; code?: string | null };

const arrayData = <T,>(value: unknown, keys: string[]): T[] => {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === 'object') for (const key of keys) {
    const candidate = (value as Record<string, unknown>)[key];
    if (Array.isArray(candidate)) return candidate as T[];
  }
  return [];
};
const assignmentId = (assignment: Assignment) => assignment.user_id ?? assignment.department_id ?? assignment.position_id ?? 0;

export function PreSubmitAssignments({ signRequestId }: { signRequestId: number }) {
  const { fetchJson } = useAuth();
  const query = useQuery({ queryKey: ['pre-submit-assignments', signRequestId], queryFn: () => fetchJson<AssignmentData>(`/sign-requests/${signRequestId}/pre-submit-assignments`), retry: false });
  if (query.isLoading) return <Skeleton className="h-36 w-full" />;
  if (!query.data || query.isError) return null;
  return <PreSubmitAssignmentForm key={`${query.data.workflow_id}-${query.data.steps.map((step) => `${step.id}:${step.assignments.length}`).join('-')}`} data={query.data} />;
}

function PreSubmitAssignmentForm({ data }: { data: AssignmentData }) {
  const { fetchJson } = useAuth();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Record<number, Assignment[]>>(() => Object.fromEntries(data.steps.map((step) => [step.id, step.assignments])));
  const [picker, setPicker] = useState<Record<number, { type: AssignmentType; id: string }>>({});
  const usersQuery = useQuery({ queryKey: ['users', 'pre-submit'], queryFn: async () => arrayData<User>(await fetchJson<unknown>('/users'), ['users', 'data']) });
  const departmentsQuery = useQuery({ queryKey: ['departments', 'pre-submit'], queryFn: async () => arrayData<Department>(await fetchJson<unknown>('/departments'), ['departments', 'data']) });
  const positionsQuery = useQuery({ queryKey: ['positions', 'pre-submit'], queryFn: async () => arrayData<Position>(await fetchJson<unknown>('/positions'), ['positions', 'data']) });
  const editable = data.steps.filter((step) => step.assignment_policy);
  const save = useMutation({
    mutationFn: () => fetchJson(`/sign-requests/${data.sign_request_id}/pre-submit-assignments`, {
      method: 'PUT',
      body: JSON.stringify({ assignments: editable.map((step) => ({ workflow_step_id: step.id, assignments: values[step.id] ?? [] })) }),
    }),
    onSuccess: async () => {
      toast.success('Đã cập nhật người xử lý trước khi submit');
      await queryClient.invalidateQueries({ queryKey: ['pre-submit-assignments', data.sign_request_id] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const label = (assignment: Assignment) => {
    if (assignment.assignment_type === 'USER') { const user = usersQuery.data?.find((item) => item.id === assignment.user_id); return user?.full_name || user?.email || `User #${assignment.user_id}`; }
    if (assignment.assignment_type === 'DEPARTMENT') return departmentsQuery.data?.find((item) => item.id === assignment.department_id)?.name || `Phòng ban #${assignment.department_id}`;
    return positionsQuery.data?.find((item) => item.id === assignment.position_id)?.name || `Chức danh #${assignment.position_id}`;
  };
  const options = (type: AssignmentType) => type === 'USER' ? (usersQuery.data ?? []).map((item) => ({ id: item.id, label: item.full_name || item.email })) : type === 'DEPARTMENT' ? (departmentsQuery.data ?? []).map((item) => ({ id: item.id, label: item.name })) : (positionsQuery.data ?? []).map((item) => ({ id: item.id, label: `${item.name}${item.code ? ` (${item.code})` : ''}` }));
  const add = (step: Step) => {
    const selected = picker[step.id];
    if (!selected?.id) return;
    const id = Number(selected.id);
    const assignment: Assignment = selected.type === 'USER' ? { assignment_type: 'USER', user_id: id } : selected.type === 'DEPARTMENT' ? { assignment_type: 'DEPARTMENT', department_id: id } : { assignment_type: 'POSITION', position_id: id };
    const current = values[step.id] ?? [];
    if (current.some((item) => item.assignment_type === assignment.assignment_type && assignmentId(item) === id)) return toast.error('Đối tượng này đã được chọn');
    if (current.length >= step.assignment_policy!.maximum_assignees) return toast.error(`Tối đa ${step.assignment_policy!.maximum_assignees} người xử lý`);
    setValues((state) => ({ ...state, [step.id]: [...current, assignment] }));
    setPicker((state) => ({ ...state, [step.id]: { ...selected, id: '' } }));
  };
  const valid = editable.every((step) => { const count = values[step.id]?.length ?? 0; return count >= step.assignment_policy!.minimum_assignees && count <= step.assignment_policy!.maximum_assignees; });

  return <Card className="border-violet-200">
    <CardHeader><CardTitle className="flex items-center gap-2"><Users className="h-5 w-5 text-violet-600" />Người xử lý trước khi submit</CardTitle><CardDescription>Workflow đã được resolve từ Form Plan “{data.workflow_name}”. Chỉ các bước có policy cho phép mới chỉnh được.</CardDescription></CardHeader>
    <CardContent className="space-y-3">
      {data.steps.map((step) => {
        const policy = step.assignment_policy;
        const selected = picker[step.id] ?? { type: policy?.allowed_assignment_types[0] ?? 'USER', id: '' };
        return <div key={step.id} className={`space-y-3 rounded-xl border p-3 ${policy ? 'border-violet-200 bg-violet-50/50' : 'border-slate-200 bg-slate-50'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-medium">{step.step_order}. {step.step_name}</p><p className="text-xs text-slate-500">{step.step_type}</p></div>{policy ? <Badge className="bg-violet-100 text-violet-700 hover:bg-violet-100">Chọn trước submit · {policy.minimum_assignees}–{policy.maximum_assignees}</Badge> : <Badge variant="outline"><LockKeyhole className="mr-1 h-3 w-3" />Khóa theo Workflow</Badge>}</div>
          <div className="flex flex-wrap gap-2">{(values[step.id] ?? []).map((assignment, index) => <Badge key={`${assignment.assignment_type}-${assignmentId(assignment)}-${index}`} variant="outline" className="gap-1 bg-white py-1.5">{assignment.assignment_type} · {label(assignment)}{policy && <button type="button" aria-label={`Bỏ ${label(assignment)}`} onClick={() => setValues((state) => ({ ...state, [step.id]: (state[step.id] ?? []).filter((_, itemIndex) => itemIndex !== index) }))}><Trash2 className="h-3 w-3 text-red-600" /></button>}</Badge>)}</div>
          {policy && <div className="grid gap-2 md:grid-cols-[160px_1fr_auto]"><Select value={selected.type} onValueChange={(type: AssignmentType) => setPicker((state) => ({ ...state, [step.id]: { type, id: '' } }))}><SelectTrigger className="bg-white"><SelectValue /></SelectTrigger><SelectContent>{policy.allowed_assignment_types.map((type) => <SelectItem key={type} value={type}>{type === 'USER' ? 'Người dùng' : type === 'DEPARTMENT' ? 'Phòng ban' : 'Chức danh'}</SelectItem>)}</SelectContent></Select><Select value={selected.id} onValueChange={(id) => setPicker((state) => ({ ...state, [step.id]: { ...selected, id } }))}><SelectTrigger className="bg-white"><SelectValue placeholder="Chọn đối tượng hợp lệ" /></SelectTrigger><SelectContent>{options(selected.type).map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.label}</SelectItem>)}</SelectContent></Select><Button type="button" variant="outline" onClick={() => add(step)} disabled={!selected.id}><Plus className="mr-1 h-4 w-4" />Thêm</Button></div>}
        </div>;
      })}
      {editable.length > 0 && <div className="flex justify-end"><Button onClick={() => save.mutate()} disabled={!valid || save.isPending}>{save.isPending ? 'Đang lưu…' : 'Lưu người xử lý'}</Button></div>}
    </CardContent>
  </Card>;
}
