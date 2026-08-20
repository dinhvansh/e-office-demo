'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Clock, Plus, Trash2, User } from 'lucide-react';

import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { WORKFLOW_STEP_UX } from '@/lib/workflow-runtime-ux';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface WorkflowStepInput {
  client_key?: string;
  step_name: string;
  step_type: 'APPROVAL' | 'INTERNAL_ELECTRONIC_SIGN' | 'USB_TOKEN_SIGN' | 'EXTERNAL_SIGN';
  assignments: Array<{ assignment_type: 'USER' | 'EXTERNAL_PLACEHOLDER'; user_id?: number | null; role_label?: string | null; quantity?: number | null }>;
  due_in_days: number;
  order: number;
}

interface WorkflowCustomizerProps {
  defaultWorkflowId?: number | null;
  initialSteps?: WorkflowStepInput[] | null;
  onCustomize: (steps: WorkflowStepInput[] | null) => void;
  externalSigners?: Array<{ id: string; type: 'manual' | 'external'; email: string; name: string; externalOrgId?: number }>;
  externalOrgs?: any[];
  onExternalSignerChange?: (stepKey: string, patch: { type?: 'manual' | 'external'; email?: string; name?: string; externalOrgId?: number | undefined }) => void;
}

function stepKey(step: any, index: number) {
  return step.client_key || (step.id ? `workflow-step-${step.id}` : `workflow-step-order-${index + 1}`);
}

function normalizeTemplateStep(step: any, index: number): WorkflowStepInput {
  return {
    client_key: stepKey(step, index),
    step_name: step.step_name || `Bước ${index + 1}`,
    assignments: step.assignments || [],
    step_type: step.step_type,
    due_in_days: step.due_in_days || 3,
    order: index + 1,
  };
}

function normalizeStep(step: Partial<WorkflowStepInput>, index: number): WorkflowStepInput {
  return {
    client_key: step.client_key || stepKey(step, index),
    step_name: step.step_name || `Bước ${index + 1}`,
    assignments: step.assignments || [],
    step_type: step.step_type || 'APPROVAL',
    due_in_days: typeof step.due_in_days === 'number' && step.due_in_days > 0 ? step.due_in_days : 3,
    order: typeof step.order === 'number' && step.order > 0 ? step.order : index + 1,
  };
}

function areStepsEqual(left: WorkflowStepInput[] | null | undefined, right: WorkflowStepInput[] | null | undefined) {
  return JSON.stringify(left || []) === JSON.stringify(right || []);
}

export function WorkflowCustomizer({ defaultWorkflowId, initialSteps, onCustomize, externalSigners = [], externalOrgs = [], onExternalSignerChange }: WorkflowCustomizerProps) {
  const { fetchJson } = useAuth();
  const [steps, setSteps] = useState<WorkflowStepInput[]>([]);
  const stepsRef = useRef<WorkflowStepInput[]>([]);
  const initializedSourceRef = useRef<string | null>(null);

  const syncSteps = useCallback((nextSteps: WorkflowStepInput[] | null, emit = true) => {
    const normalized = (nextSteps || []).map((step, index) => normalizeStep(step, index));
    stepsRef.current = normalized;
    setSteps(normalized);
    if (emit) {
      onCustomize(normalized.length ? normalized : null);
    }
  }, [onCustomize]);

  const updateSteps = useCallback((updater: (current: WorkflowStepInput[]) => WorkflowStepInput[] | null) => {
    const nextSteps = updater(stepsRef.current);
    syncSteps(nextSteps);
  }, [syncSteps]);

  const { data: workflowData, isLoading: isLoadingWorkflow, isFetched: isWorkflowFetched } = useQuery({
    queryKey: ['workflow', defaultWorkflowId, 'customizer'],
    enabled: !!defaultWorkflowId,
    queryFn: async () => {
      const data: any = await fetchJson(`/workflows/${defaultWorkflowId}`);
      return data?.workflow || data;
    },
  });

  const { data: usersData } = useQuery({
    queryKey: ['users', 'active'],
    queryFn: () => fetchJson<any>('/users/active'),
  });

  const users = (usersData as any[]) || [];
  const templateSteps = useMemo(
    () => ((workflowData?.steps || []) as any[]).map((step, index) => normalizeTemplateStep(step, index)),
    [workflowData]
  );
  const restoredSteps = useMemo(
    () => (initialSteps?.length ? initialSteps.map((step, index) => normalizeStep(step, index)) : null),
    [initialSteps]
  );

  useEffect(() => {
    const sourceKey = `${defaultWorkflowId || 'custom'}:${restoredSteps?.length ? 'restored' : 'template'}`;
    if (initializedSourceRef.current === sourceKey) return;

    // Wait for the workflow request before initializing the template source.
    // Otherwise the empty first render prevents the fetched default steps from loading.
    if (defaultWorkflowId && !restoredSteps?.length && !isWorkflowFetched) return;

    const timer = window.setTimeout(() => {
      if (restoredSteps?.length) {
        if (!areStepsEqual(stepsRef.current, restoredSteps)) syncSteps(restoredSteps, false);
        initializedSourceRef.current = sourceKey;
        return;
      }

      if (!templateSteps.length) {
        if (stepsRef.current.length > 0) syncSteps(null);
        initializedSourceRef.current = sourceKey;
        return;
      }

      syncSteps(templateSteps);
      initializedSourceRef.current = sourceKey;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [defaultWorkflowId, isWorkflowFetched, restoredSteps, syncSteps, templateSteps]);

  const handleAddStep = () => {
    updateSteps((current) => [
      ...current,
      {
        client_key: `workflow-step-new-${crypto.randomUUID()}`,
        step_name: `Bước ${current.length + 1}`,
        step_type: 'APPROVAL',
        assignments: [],
        due_in_days: 3,
        order: current.length + 1,
      },
    ]);
  };

  const handleMoveStep = (index: number, direction: -1 | 1) => {
    updateSteps((current) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= current.length) return current;
      const reordered = [...current];
      [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];
      return reordered.map((step, currentIndex) => ({ ...step, order: currentIndex + 1 }));
    });
  };

  const handleRemoveStep = (index: number) => {
    updateSteps((current) =>
      current
        .filter((_, currentIndex) => currentIndex !== index)
        .map((step, currentIndex) => ({
          ...step,
          order: currentIndex + 1,
        }))
    );
  };

  const handleUpdateStep = (index: number, field: keyof WorkflowStepInput, value: any) => {
    updateSteps((current) =>
      current.map((step, currentIndex) =>
        currentIndex === index
          ? {
              ...step,
              [field]: value,
            }
          : step
      )
    );
  };

  const handleReset = () => {
    if (templateSteps.length) {
      syncSteps(templateSteps);
      return;
    }
    syncSteps(restoredSteps, false);
  };

  if (isLoadingWorkflow && !restoredSteps?.length) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
        Đang tải workflow mặc định...
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-slate-900">Quy trình đang áp dụng</h4>
          <p className="mt-1 text-xs text-slate-600">
            Đây là workflow đang được áp vào tài liệu này. Nếu loại văn bản cho phép tùy chỉnh, anh sửa trực tiếp ngay trên danh sách bước bên dưới.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={handleReset} className="w-full shrink-0 sm:w-auto">
          Dùng lại mặc định
        </Button>
      </div>

      {steps.some((step) => step.step_type !== 'EXTERNAL_SIGN' && !step.assignments[0]?.user_id) && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
          Còn bước chưa chọn người phụ trách. Vui lòng chọn đủ người phê duyệt hoặc người ký trước khi sang editor.
        </div>
      )}

      <div className="space-y-3">
        {steps.map((step, index) => {
          const hasApprover = step.step_type === 'EXTERNAL_SIGN' || !!step.assignments[0]?.user_id;
          const currentStepKey = stepKey(step, index);
          const externalSigner = externalSigners.find((signer) => signer.id === `workflow-external-${currentStepKey}`);

          return (
            <div
              key={`${defaultWorkflowId || 'custom'}-${index}`}
              className={`min-w-0 rounded-xl border p-3 sm:p-4 ${hasApprover ? WORKFLOW_STEP_UX[step.step_type].nodeClassName : 'border-amber-300 bg-amber-50'}`}
            >
              <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700">
                  {index + 1}
                </div>

                <div className="min-w-0 space-y-3">
                  <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
                    <input
                      type="text"
                      value={step.step_name}
                      onChange={(event) => handleUpdateStep(index, 'step_name', event.target.value)}
                      placeholder="Tên bước"
                      className="h-11 min-w-0 w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />

                    <Select value={step.step_type} onValueChange={(stepType) => {
                      handleUpdateStep(index, 'step_type', stepType as WorkflowStepInput['step_type']);
                      if (stepType === 'EXTERNAL_SIGN') handleUpdateStep(index, 'assignments', [{ assignment_type: 'EXTERNAL_PLACEHOLDER', role_label: step.step_name, quantity: 1 }]);
                    }}>
                      <SelectTrigger className="h-11 min-w-0 w-full bg-white"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="APPROVAL">Phê duyệt</SelectItem>
                        <SelectItem value="INTERNAL_ELECTRONIC_SIGN">Ký điện tử nội bộ</SelectItem>
                        <SelectItem value="USB_TOKEN_SIGN">Ký số bằng USB Token</SelectItem>
                        <SelectItem value="EXTERNAL_SIGN">Ký ngoài hệ thống</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_120px_auto]">
                    <div className="min-w-0">
                      {step.step_type === 'EXTERNAL_SIGN' ? (
                        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
                          Người ký bên ngoài sẽ được nhập khi tạo trình ký; workflow không lưu email cố định.
                        </div>
                      ) : <>
                      <SearchableSelect
                        className="min-w-0 w-full"
                        options={users.map((user: any) => ({
                          value: user.id,
                          label: `${user.full_name || user.email}${user.full_name ? ` (${user.email})` : ''}`,
                        }))}
                        value={step.assignments[0]?.user_id || ''}
                        onChange={(value) =>
                          handleUpdateStep(index, 'assignments', [{ assignment_type: 'USER', user_id: typeof value === 'string' ? parseInt(value, 10) : value, role_label: step.step_name }])
                        }
                        placeholder={step.step_type === 'APPROVAL' ? '-- Chọn người phê duyệt --' : '-- Chọn người ký --'}
                      />
                      {!hasApprover && (
                        <p className="mt-1 text-xs text-amber-700">
                          Chưa chọn {step.step_type === 'APPROVAL' ? 'người phê duyệt' : 'người ký'} cho bước này.
                        </p>
                      )}
                      </>}
                    </div>

                    <input
                      type="number"
                      value={step.due_in_days}
                      onChange={(event) => handleUpdateStep(index, 'due_in_days', parseInt(event.target.value, 10) || 1)}
                      min="1"
                      max="365"
                      className="h-10 min-w-0 w-full rounded-lg border border-slate-300 px-3 text-sm"
                      aria-label={`Số ngày xử lý bước ${index + 1}`}
                      title="SLA của bước, tính từ lúc bước được kích hoạt"
                    />

                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Clock className="h-3.5 w-3.5" />
                      <span>ngày xử lý</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-slate-500">
                    <div className="flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5" />
                      <span>{WORKFLOW_STEP_UX[step.step_type].label}</span>
                    </div>
                  </div>
                </div>

                <div className="col-start-2 flex justify-end gap-1 sm:col-start-3 sm:row-start-1 sm:flex-col">
                  <Button type="button" variant="ghost" size="icon" onClick={() => handleMoveStep(index, -1)} disabled={index === 0} aria-label={`Đưa bước ${index + 1} lên`}><ArrowUp className="h-4 w-4" /></Button>
                  <Button type="button" variant="ghost" size="icon" onClick={() => handleMoveStep(index, 1)} disabled={index === steps.length - 1} aria-label={`Đưa bước ${index + 1} xuống`}><ArrowDown className="h-4 w-4" /></Button>
                  <Button type="button" variant="ghost" size="icon" onClick={() => handleRemoveStep(index)} aria-label={`Xóa bước ${index + 1}`}><Trash2 className="h-4 w-4 text-red-500" /></Button>
                </div>
              </div>

              {step.step_type === 'EXTERNAL_SIGN' && (
                <div className="mt-4 space-y-3 border-t border-purple-200 pt-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs font-medium text-slate-700">Nguồn người ký
                      <Select value={externalSigner?.type || 'manual'} onValueChange={(value) => onExternalSignerChange?.(currentStepKey, { type: value as 'manual' | 'external', externalOrgId: undefined, email: '', name: '' })}>
                        <SelectTrigger className="mt-1 h-10 bg-white"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="manual">Nhập email thủ công</SelectItem><SelectItem value="external">Chọn tổ chức bên ngoài</SelectItem></SelectContent>
                      </Select>
                    </label>
                    {externalSigner?.type === 'external' && <label className="space-y-1 text-xs font-medium text-slate-700">Tổ chức bên ngoài *
                      <Select value={externalSigner.externalOrgId?.toString() || ''} onValueChange={(value) => {
                        const org = externalOrgs.find((item: any) => item.id === Number(value));
                        if (org) onExternalSignerChange?.(currentStepKey, { externalOrgId: org.id, email: org.email || org.contact_email || '', name: org.contact_person || org.name || '' });
                      }}>
                        <SelectTrigger className="mt-1 h-10 bg-white"><SelectValue placeholder="Chọn tổ chức" /></SelectTrigger>
                        <SelectContent>{externalOrgs.map((org: any) => <SelectItem key={org.id} value={String(org.id)}>{org.name} ({org.code})</SelectItem>)}</SelectContent>
                      </Select>
                    </label>}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs font-medium text-slate-700">Email người ký *
                      <input type="email" value={externalSigner?.email || ''} onChange={(event) => onExternalSignerChange?.(currentStepKey, { email: event.target.value })} placeholder="email@example.com" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal" />
                    </label>
                    <label className="space-y-1 text-xs font-medium text-slate-700">Họ tên người ký *
                      <input value={externalSigner?.name || ''} onChange={(event) => onExternalSignerChange?.(currentStepKey, { name: event.target.value })} placeholder="Nguyễn Văn A" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal" />
                    </label>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Button type="button" variant="outline" onClick={handleAddStep} className="w-full">
        <Plus className="mr-2 h-4 w-4" />
        Thêm bước
      </Button>
    </div>
  );
}
