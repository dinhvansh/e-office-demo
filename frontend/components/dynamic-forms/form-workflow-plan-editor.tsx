'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Braces, CheckCircle2, GitBranch, Plus, Save, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/components/providers/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';


import { PlanCanvas } from './plan-canvas';
import { PlanSample } from './plan-sample';
import { catalog, operators, type Field, type WorkflowBlock, type Workflow, type Release, type FormVersion, type Operand,
  type ConditionRow, type ConditionGroup, type StepPolicy, type BlockAction, type PlanDefinition, type PlanVersion, type TestResult } from './plan-model';

const operatorMap: Record<string, string[]> = {
  TEXT: ['EQ', 'NE', 'CONTAINS', 'STARTS_WITH', 'ENDS_WITH', 'IS_EMPTY'],
  LONG_TEXT: ['EQ', 'NE', 'CONTAINS', 'STARTS_WITH', 'ENDS_WITH', 'IS_EMPTY'],
  NUMBER: ['EQ', 'NE', 'GT', 'GTE', 'LT', 'LTE', 'BETWEEN'],
  MONEY: ['EQ', 'NE', 'GT', 'GTE', 'LT', 'LTE', 'BETWEEN'],
  DATE: ['EQ', 'BEFORE', 'AFTER', 'BETWEEN'],
  DATETIME: ['EQ', 'BEFORE', 'AFTER', 'BETWEEN'],
  BOOLEAN: ['IS_TRUE', 'IS_FALSE'],
  CHOICE: ['EQ', 'NE', 'IN', 'NOT_IN', 'IS_EMPTY'],
  MULTI_CHOICE: ['CONTAINS', 'IN', 'NOT_IN', 'IS_EMPTY'],
  REFERENCE: ['EQ', 'NE', 'IN', 'NOT_IN', 'IS_EMPTY'],
  USER: ['EQ', 'IN', 'IS_EMPTY'],
  DEPARTMENT: ['EQ', 'IN', 'IS_EMPTY'],
  POSITION: ['EQ', 'IN', 'IS_EMPTY'],
  ARRAY: ['ANY_ROW_MATCHES', 'ALL_ROWS_MATCH', 'COUNT'],
};
const noRightOperand = new Set(['IS_EMPTY', 'IS_TRUE', 'IS_FALSE', 'ANY_ROW_MATCHES', 'ALL_ROWS_MATCH']);
const emptyGroup = (): ConditionGroup => ({ kind: 'GROUP', connector: 'AND', items: [] });
const emptyDefinition = (): PlanDefinition => ({ version: 1, actions: [] });
const compatible = (left: string, right: string) => left === right || [left, right].every((type) => ['NUMBER', 'MONEY'].includes(type)) || [left, right].every((type) => ['DATE', 'DATETIME'].includes(type));

function defaultConstant(type: string, operator: string): unknown {
  if (operator === 'BETWEEN') return type === 'NUMBER' || type === 'MONEY' ? [0, 0] : ['', ''];
  if (operator === 'IN' || operator === 'NOT_IN') return [];
  if (type === 'NUMBER' || type === 'MONEY' || type === 'ARRAY') return 0;
  return '';
}

function constantText(value: unknown) {
  return Array.isArray(value) ? value.join(', ') : value === null || value === undefined ? '' : String(value);
}

function parseConstant(value: string, type: string, operator: string): unknown {
  const list = operator === 'BETWEEN' || operator === 'IN' || operator === 'NOT_IN';
  const values = list ? value.split(',').map((item) => item.trim()).filter(Boolean) : [value];
  const parsed = values.map((item) => ['NUMBER', 'MONEY', 'ARRAY'].includes(type) ? Number(item) : item);
  return list ? parsed : parsed[0];
}

function ConditionGroupEditor({ group, fields, onChange, depth = 0 }: { group: ConditionGroup; fields: Field[]; onChange: (group: ConditionGroup) => void; depth?: number }) {
  const updateItem = (index: number, item: ConditionRow | ConditionGroup) => onChange({ ...group, items: group.items.map((current, itemIndex) => itemIndex === index ? item : current) });
  const removeItem = (index: number) => onChange({ ...group, items: group.items.filter((_, itemIndex) => itemIndex !== index) });
  const addRow = () => {
    const field = fields.find(item => depth || !item.key.includes('[]'));
    if (!field) return;
    const operator = operatorMap[field.type]?.[0] ?? 'EQ';
    onChange({ ...group, items: [...group.items, { kind: 'ROW', left: { field: field.key }, operator, ...(!noRightOperand.has(operator) ? { right: { kind: 'CONSTANT', value: defaultConstant(field.type, operator) } as Operand } : {}) }] });
  };

  return <div className={`space-y-3 rounded-xl border p-3 ${depth ? 'border-blue-200 bg-blue-50/60' : 'border-slate-200 bg-slate-50'}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">Nhóm {depth + 1}</Badge><Select value={group.connector} onValueChange={(connector: 'AND' | 'OR') => onChange({ ...group, connector })}><SelectTrigger className="h-8 w-36 bg-white"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="AND">Tất cả đúng</SelectItem><SelectItem value="OR">Ít nhất một đúng</SelectItem></SelectContent></Select></div>
      <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={addRow} disabled={!fields.length}><Plus className="mr-1 h-3.5 w-3.5" />Thêm điều kiện</Button>{depth < 4 && <Button type="button" size="sm" variant="outline" onClick={() => onChange({ ...group, items: [...group.items, emptyGroup()] })}><Plus className="mr-1 h-3.5 w-3.5" />Nhóm</Button>}</div>
    </div>
    {!group.items.length && <p className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-sm text-slate-500">Thêm ít nhất một dòng điều kiện.</p>}
    {group.items.map((item, index) => item.kind === 'GROUP' ? <div key={`group-${index}`} className="space-y-2"><ConditionGroupEditor group={item} fields={fields} depth={depth + 1} onChange={(next) => updateItem(index, next)} /><Button type="button" size="sm" variant="ghost" className="text-red-600" onClick={() => removeItem(index)}><Trash2 className="mr-1 h-3.5 w-3.5" />Xóa nhóm</Button></div> : <ConditionRowEditor key={`row-${index}`} row={item} fields={fields} onChange={(next) => updateItem(index, next)} onRemove={() => removeItem(index)} />)}
  </div>;
}

function ConditionRowEditor({ row, fields, onChange, onRemove }: { row: ConditionRow; fields: Field[]; onChange: (row: ConditionRow) => void; onRemove: () => void }) {
  const field = fields.find((item) => item.key === row.left.field);
  const selectable = fields.filter(item => !item.key.includes('[]') || fields.every(candidate => candidate.key.includes('[]')));
  const availableOperators = operatorMap[field?.type ?? 'TEXT'] ?? ['EQ'];
  const rightKind = row.right?.kind ?? 'CONSTANT';
  const rightFields = selectable.filter((candidate) => field && compatible(field.type, candidate.type) && candidate.key !== field.key);
  const changeField = (key: string) => {
    const nextField = fields.find((item) => item.key === key)!;
    const operator = operatorMap[nextField.type]?.[0] ?? 'EQ';
    onChange({ kind: 'ROW', left: { field: key }, operator, ...(!noRightOperand.has(operator) ? { right: { kind: 'CONSTANT', value: defaultConstant(nextField.type, operator) } as Operand } : {}), ...(['ANY_ROW_MATCHES', 'ALL_ROWS_MATCH'].includes(operator) ? { row_condition: emptyGroup() } : {}) });
  };
  const changeOperator = (operator: string) => onChange({ ...row, operator, right: noRightOperand.has(operator) ? undefined : (['BETWEEN', 'IN', 'NOT_IN'].includes(operator) || ['BETWEEN', 'IN', 'NOT_IN'].includes(row.operator) ? undefined : row.right) ?? { kind: 'CONSTANT', value: defaultConstant(field?.type ?? 'TEXT', operator) }, row_condition: ['ANY_ROW_MATCHES', 'ALL_ROWS_MATCH'].includes(operator) ? row.row_condition ?? emptyGroup() : undefined });

  return <div className="min-w-0 space-y-3 rounded-lg border border-slate-200 bg-white p-2">
    <div className="grid gap-2 min-w-0">
      <Select value={field ? row.left.field : ""} onValueChange={changeField}><SelectTrigger aria-label="Trường biểu mẫu"><SelectValue placeholder="Chọn lại trường" /></SelectTrigger><SelectContent>{selectable.map((item) => <SelectItem key={item.key} value={item.key}>{item.label || item.key}</SelectItem>)}</SelectContent></Select>
      <Select value={row.operator} onValueChange={changeOperator}><SelectTrigger aria-label="Cách so sánh"><SelectValue /></SelectTrigger><SelectContent>{availableOperators.map((operator) => <SelectItem key={operator} value={operator}>{operators[operator] ?? operator}</SelectItem>)}</SelectContent></Select>
      {noRightOperand.has(row.operator) ? <div className="flex items-center rounded-md border border-dashed px-3 text-sm text-slate-500">Chỉ cần chọn trạng thái</div> : <div className="grid min-w-0 gap-2"><Select value={rightKind} onValueChange={(kind: 'FIELD' | 'CONSTANT') => onChange({ ...row, right: kind === 'FIELD' ? { kind, field: rightFields[0]?.key ?? '' } : { kind, value: defaultConstant(field?.type ?? 'TEXT', row.operator) } })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="CONSTANT">Giá trị cố định</SelectItem><SelectItem value="FIELD" disabled={!rightFields.length || row.operator === 'BETWEEN'}>Trường khác</SelectItem></SelectContent></Select>{row.right?.kind === 'FIELD' ? <Select value={row.right.field} onValueChange={(rightField) => onChange({ ...row, right: { kind: 'FIELD', field: rightField } })}><SelectTrigger><SelectValue placeholder="Chọn trường cùng kiểu" /></SelectTrigger><SelectContent>{rightFields.map((item) => <SelectItem key={item.key} value={item.key}>{item.label || item.key}</SelectItem>)}</SelectContent></Select> : <Input type={['NUMBER', 'MONEY', 'ARRAY'].includes(field?.type ?? '') && !['BETWEEN', 'IN', 'NOT_IN'].includes(row.operator) ? 'number' : 'text'} aria-label="Giá trị so sánh" value={constantText(row.right?.value)} placeholder={['BETWEEN', 'IN', 'NOT_IN'].includes(row.operator) ? 'Giá trị 1, Giá trị 2' : 'Giá trị'} onChange={(event) => onChange({ ...row, right: { kind: 'CONSTANT', value: parseConstant(event.target.value, field?.type ?? 'TEXT', row.operator) } })} />}</div>}
      <Button type="button" size="icon" variant="ghost" className="text-red-600" aria-label="Xóa dòng điều kiện" onClick={onRemove}><Trash2 className="h-4 w-4" /></Button>
    </div>
    {['ANY_ROW_MATCHES', 'ALL_ROWS_MATCH'].includes(row.operator) && <ConditionGroupEditor group={row.row_condition ?? emptyGroup()} fields={fields.filter((item) => item.key.startsWith(`${row.left.field}[].`))} depth={1} onChange={(row_condition) => onChange({ ...row, row_condition })} />}
  </div>;
}

function defaultStepPolicies(block: WorkflowBlock): Record<string, StepPolicy> {
  return Object.fromEntries(block.steps.map((step) => [String(step.id), { allowed_assignment_types: ['USER', 'DEPARTMENT', 'POSITION'], allowed_department_ids: [], allowed_role_codes: [], allow_self: false, minimum_assignees: 1, maximum_assignees: 1 }]));
}

function BlockActionEditor({ action, blocks, onChange }: { action: BlockAction; blocks: WorkflowBlock[]; onChange: (action: BlockAction) => void }) {
  const block = blocks.find((item) => item.id === action.source_block_id);
  const mode = action.assignment_mode ?? 'LOCKED';
  const setMode = (assignment_mode: 'LOCKED' | 'SELECT_BEFORE_SUBMIT') => onChange({ ...action, assignment_mode, assignment_policy: assignment_mode === 'SELECT_BEFORE_SUBMIT' && block ? { steps: defaultStepPolicies(block) } : undefined });
  const updatePolicy = (stepId: number, patch: Partial<StepPolicy>) => onChange({ ...action, assignment_policy: { steps: { ...(action.assignment_policy?.steps ?? {}), [String(stepId)]: { ...(action.assignment_policy?.steps[String(stepId)] ?? defaultStepPolicies(block!)[String(stepId)]), ...patch } } } });
  return <div className="space-y-3">
    <div className="grid min-w-0 gap-3"><div className="space-y-2"><Label>Khối nguồn</Label><Select value={block ? String(action.source_block_id) : ""} onValueChange={(value) => { const next = blocks.find((item) => item.id === Number(value))!; onChange({ kind: 'BLOCK', source_block_id: next.id, assignment_mode: mode, ...(mode === 'SELECT_BEFORE_SUBMIT' ? { assignment_policy: { steps: defaultStepPolicies(next) } } : {}) }); }}><SelectTrigger aria-label="Khối nguồn"><SelectValue placeholder="Chọn lại khối" /></SelectTrigger><SelectContent>{blocks.map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.block_order}. {item.name} · {item.completion_mode}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label>Người xử lý</Label><Select value={mode} onValueChange={setMode}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="LOCKED">Theo quy trình gốc</SelectItem><SelectItem value="SELECT_BEFORE_SUBMIT">Chọn trước khi gửi</SelectItem></SelectContent></Select></div></div>
    {mode === 'SELECT_BEFORE_SUBMIT' && block && <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50 p-3"><div className="flex items-center gap-2 text-sm font-semibold text-violet-800"><Users className="h-4 w-4" />Quyền chọn người theo từng bước</div>{block.steps.map((step) => { const policy = action.assignment_policy?.steps[String(step.id)] ?? defaultStepPolicies(block)[String(step.id)]; return <div key={step.id} className="grid gap-2 rounded-md bg-white p-3 min-w-0"><div><p className="text-sm font-medium">{step.step_name || step.name || `Step ${step.id}`}</p><p className="text-xs text-slate-500">USER · DEPARTMENT · POSITION</p></div><Input type="number" min={1} max={50} value={policy.minimum_assignees} aria-label="Số người tối thiểu" onChange={(event) => updatePolicy(step.id, { minimum_assignees: Number(event.target.value) })} /><Input type="number" min={policy.minimum_assignees} max={50} value={policy.maximum_assignees} aria-label="Số người tối đa" onChange={(event) => updatePolicy(step.id, { maximum_assignees: Number(event.target.value) })} /><div className="flex items-center justify-between gap-2 rounded-md border px-2"><Label className="text-xs">Cho chọn mình</Label><Switch checked={policy.allow_self} onCheckedChange={(allow_self) => updatePolicy(step.id, { allow_self })} /></div></div>; })}</div>}
  </div>;
}

export function FormWorkflowPlanEditor({ documentTypeId, releases, embedded = false, onPreviewSample }: { documentTypeId: number; releases: Release[]; embedded?: boolean; onPreviewSample?: (context: { version: number; fields: Field[]; sample: string } | undefined) => void }) {
  const { fetchJson, hasPermission, user, tenant } = useAuth();
  const canManage = hasPermission('form_workflow_plan:manage');
  const canTest = hasPermission('form_workflow_plan:test');
  const queryClient = useQueryClient();
  const drafts = useMemo(() => releases.filter((release) => release.status === 'DRAFT'), [releases]);
  const [selectedReleaseId, setSelectedReleaseId] = useState<number | null>(null);
  const release = releases.find((item) => item.id === selectedReleaseId) ?? drafts[0] ?? null;
  const [editedPlan, setEditedPlan] = useState<{ planId: number; definition: PlanDefinition } | null>(null);
  const [sample, setSample] = useState('{\n  "user_input": {},\n  "computed": {},\n  "references": {},\n  "system_context": {}\n}');
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const releaseQuery = useQuery({ queryKey: ['document-type-release', documentTypeId, release?.id, tenant?.id, user?.id], queryFn: () => fetchJson<Release>(`/document-types/${documentTypeId}/releases/${release!.id}`), enabled: Boolean(release?.id) });
  const fullRelease = releaseQuery.data ?? release;
  const workflowQuery = useQuery({ queryKey: ['workflow', fullRelease?.base_workflow_id, 'form-plan', tenant?.id, user?.id], queryFn: async () => { const response = await fetchJson<{ workflow?: Workflow } | Workflow>(`/workflows/${fullRelease!.base_workflow_id}`); return ('workflow' in response ? response.workflow : response) as Workflow; }, enabled: Boolean(fullRelease?.base_workflow_id) });
  const schemaQuery = useQuery({ queryKey: ['form-definition-version', fullRelease?.form_schema_version_id, tenant?.id, user?.id], queryFn: () => fetchJson<FormVersion>(`/form-definition-versions/${fullRelease!.form_schema_version_id}`), enabled: Boolean(fullRelease?.form_schema_version_id) });
  const planQuery = useQuery({ queryKey: ['form-workflow-plan-version', fullRelease?.form_workflow_plan_version_id, tenant?.id, user?.id], queryFn: () => fetchJson<PlanVersion>(`/form-workflow-plan-versions/${fullRelease!.form_workflow_plan_version_id}`), enabled: Boolean(fullRelease?.form_workflow_plan_version_id) });
  const definition = planQuery.data && editedPlan?.planId === planQuery.data.id ? editedPlan.definition : planQuery.data?.definition_json ?? emptyDefinition();
  const setDefinition = (next: PlanDefinition) => { setTestResult(null); if (planQuery.data && canManage) setEditedPlan({ planId: planQuery.data.id, definition: next }); };
  const blocks = useMemo(() => [...(workflowQuery.data?.blocks ?? [])].sort((a, b) => a.block_order - b.block_order), [workflowQuery.data?.blocks]);
  const fields = useMemo(() => catalog(schemaQuery.data?.compiled_schema_json), [schemaQuery.data]);
  useEffect(() => {
    onPreviewSample?.(canTest && schemaQuery.data && !schemaQuery.isError
      ? { version: schemaQuery.data.id, fields, sample } : undefined);
  }, [canTest, fields, onPreviewSample, sample, schemaQuery.data, schemaQuery.isError]);

  const createPlan = useMutation({ mutationFn: () => fetchJson<PlanVersion>(`/document-type-releases/${fullRelease!.id}/workflow-plan-versions`, { method: 'POST', body: JSON.stringify({ definition_json: definition }) }), onSuccess: async () => { toast.success('Đã tạo bản nháp điều kiện draft'); await Promise.all([queryClient.invalidateQueries({ queryKey: ['document-type-release', documentTypeId, fullRelease?.id] }), queryClient.invalidateQueries({ queryKey: ['document-type-releases', documentTypeId] })]); }, onError: (error: Error) => toast.error(error.message) });
  const savePlan = useMutation({ mutationFn: () => fetchJson<PlanVersion>(`/form-workflow-plan-versions/${planQuery.data!.id}`, { method: 'PUT', body: JSON.stringify({ expected_lock_version: planQuery.data!.lock_version, definition_json: definition }) }), onSuccess: async () => { setEditedPlan(null); toast.success('Đã lưu bản nháp'); setTestResult(null); await queryClient.invalidateQueries({ queryKey: ['form-workflow-plan-version', fullRelease?.form_workflow_plan_version_id] }); }, onError: (error: Error) => toast.error(error.message) });
  const compilePlan = useMutation({ mutationFn: async () => { const saved = await fetchJson<PlanVersion>(`/form-workflow-plan-versions/${planQuery.data!.id}`, { method: 'PUT', body: JSON.stringify({ expected_lock_version: planQuery.data!.lock_version, definition_json: definition }) }); queryClient.setQueryData(['form-workflow-plan-version', saved.id, tenant?.id, user?.id], saved); return fetchJson<PlanVersion>(`/form-workflow-plan-versions/${saved.id}/compile`, { method: 'POST', body: JSON.stringify({ expected_lock_version: saved.lock_version }) }); }, onSuccess: async () => { setEditedPlan(null); setTestResult(null); toast.success('Đã lưu và kiểm tra điều kiện'); await queryClient.invalidateQueries({ queryKey: ['form-workflow-plan-version', fullRelease?.form_workflow_plan_version_id] }); }, onError: (error: Error) => toast.error(error.message) });
  const testPlan = useMutation({ mutationFn: () => { let sample_data: unknown; try { sample_data = JSON.parse(sample); } catch { throw new Error('Dữ liệu mẫu không phải JSON hợp lệ'); } return fetchJson<TestResult>(`/form-workflow-plan-versions/${planQuery.data!.id}/test`, { method: 'POST', body: JSON.stringify({ sample_data }) }); }, onSuccess: (result) => setTestResult(result), onError: (error: Error) => toast.error(error.message) });

  const dirty = !!planQuery.data && editedPlan?.planId === planQuery.data.id &&
    JSON.stringify(editedPlan.definition) !== JSON.stringify(planQuery.data.definition_json);
  const busy = planQuery.isFetching || savePlan.isPending || compilePlan.isPending || testPlan.isPending;
  const failed = [releaseQuery, workflowQuery, schemaQuery, planQuery].find(query => query.isError);
  if (failed) return <div role="alert">Không tải được cấu hình điều kiện. <Button variant="outline" onClick={() => void failed.refetch()}>Thử lại</Button></div>;
  if (!drafts.length) return <Card><CardContent className="py-12"><EmptyState icon={GitBranch} title="Cần một phiên bản nháp" description="Tạo một bản nháp của loại văn bản để cấu hình điều kiện." /></CardContent></Card>;
  return <div className="space-y-4">
    {!embedded && <Card><CardHeader><CardTitle>Điều kiện chuyển bước</CardTitle><CardDescription>Dữ liệu biểu mẫu quyết định các khối sẽ chạy khi gửi yêu cầu.</CardDescription></CardHeader><CardContent className="grid gap-4 md:grid-cols-[220px_1fr_auto]"><div className="space-y-2"><Label>Phiên bản nháp</Label><Select value={String(fullRelease?.id ?? '')} disabled={busy || dirty} onValueChange={(value) => { setSelectedReleaseId(Number(value)); setTestResult(null); setSample('{"user_input":{},"computed":{},"references":{},"system_context":{}}'); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{drafts.map((item) => <SelectItem key={item.id} value={String(item.id)}>Bản nháp v{item.version_no}</SelectItem>)}</SelectContent></Select></div><div className="flex flex-wrap items-end gap-2 text-sm"><Badge variant="outline">{workflowQuery.data?.name ?? (fullRelease?.base_workflow_id ? 'Đang tải Workflow…' : 'Chưa pin base Workflow')}</Badge><Badge variant="outline">{fields.length} trường</Badge>{!dirty && planQuery.data?.plan_hash && <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100"><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Đã kiểm tra</Badge>}</div>{!embedded && fullRelease?.base_workflow_id && <Button variant="outline" onClick={() => window.location.assign(`/workflows/${fullRelease.base_workflow_id}/configure?releaseId=${fullRelease.id}`)}>Mở Workflow Studio</Button>}</CardContent></Card>}
    {(releaseQuery.isLoading || workflowQuery.isLoading || schemaQuery.isLoading || planQuery.isLoading) && <div className="space-y-3"><Skeleton className="h-20" /><Skeleton className="h-64" /></div>}
    {!releaseQuery.isLoading && (!fullRelease?.base_workflow_id || !fullRelease.form_schema_version_id) && <Card><CardContent className="py-10"><EmptyState icon={Braces} title="Chưa chọn đủ thông tin" description="Chọn biểu mẫu đã kiểm tra và quy trình gốc cùng loại văn bản." /></CardContent></Card>}
    {fullRelease?.base_workflow_id && fullRelease.form_schema_version_id && !workflowQuery.isLoading && !schemaQuery.isLoading && !planQuery.isLoading && <>
      {!planQuery.data ? <Card><CardContent className="py-10"><EmptyState icon={GitBranch} title="Chưa có điều kiện xử lý" description="Tạo bản nháp để sắp xếp khối và thiết lập hai nhánh Đúng và Sai." action={hasPermission('form_workflow_plan:manage') && blocks.length > 0 && fields.length > 0 ? { label: createPlan.isPending ? 'Đang tạo…' : 'Tạo bản nháp điều kiện', onClick: () => createPlan.mutate() } : undefined} /></CardContent></Card> : <>
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">{workflowQuery.data?.name} · Điều kiện v{planQuery.data.version_no}{dirty ? ' · Chưa lưu' : planQuery.data.plan_hash ? ' · Đã kiểm tra' : ''}</p><p className="text-sm text-slate-500">Mỗi đường đi chỉ được dùng một khối một lần.</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => savePlan.mutate()} disabled={!canManage || busy}><Save className="mr-2 h-4 w-4" />Lưu nháp điều kiện</Button><Button onClick={() => compilePlan.mutate()} disabled={!canManage || busy}><CheckCircle2 className="mr-2 h-4 w-4" />Lưu và kiểm tra</Button></div></div>
        <PlanCanvas key={planQuery.data.id} actions={definition.actions} blocks={blocks} fields={fields}
          disabled={!canManage || busy} result={testResult} onChange={actions => setDefinition({ version: 1, actions })}
          properties={(action, update) => action.kind === 'BLOCK'
            ? <BlockActionEditor action={action} blocks={blocks} onChange={update} />
            : <>
              <ConditionGroupEditor group={action.condition} fields={fields} onChange={condition => update({ ...action, condition })} />
              <details><summary className="cursor-pointer text-sm text-slate-600">Mã điều kiện</summary>
                <Input aria-label="Mã điều kiện" value={action.id} onChange={event => update({ ...action, id: event.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '_') })} />
              </details>
            </>} />
        <Card><CardHeader><CardTitle>Thử điều kiện theo dữ liệu mẫu</CardTitle><CardDescription>Nhập dữ liệu giả lập để xem nhánh được chọn. Thao tác này không tạo công việc.</CardDescription></CardHeader><CardContent className="space-y-3"><PlanSample fields={fields} sample={sample} disabled={busy || !canTest} onChange={value => { setSample(value); setTestResult(null); }} />{dirty && <p role="status">Lưu thay đổi trước khi thử điều kiện.</p>}<Button variant="outline" onClick={() => { setTestResult(null); testPlan.mutate(); }} disabled={!canTest || dirty || busy}><Braces className="mr-2 h-4 w-4" />Thử điều kiện</Button>{testResult && <div className="grid gap-3 md:grid-cols-2"><div className="rounded-xl border border-slate-200 p-3"><p className="text-sm font-semibold">Kết quả điều kiện</p><div className="mt-2 flex flex-wrap gap-2">{testResult.result_summary.map((item) => <Badge key={item.condition_id} className={item.result ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-100' : 'bg-amber-100 text-amber-700 hover:bg-amber-100'}>{item.condition_id}: {item.result ? 'Đúng' : 'Sai'}</Badge>)}</div></div><div className="rounded-xl border border-slate-200 p-3"><p className="text-sm font-semibold">Thứ tự thực hiện</p><p className="mt-2 text-sm text-slate-600">{testResult.resolved_block_ids.map((id) => blocks.find((block) => block.id === id)?.name ?? `Block ${id}`).join(' → ') || 'Không có block'}</p></div></div>}</CardContent></Card>
      </>}
    </>}
  </div>;
}
