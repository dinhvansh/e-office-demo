'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Clock, GripVertical, KeyRound, Mail, PenLine, Plus, Trash2, UserRoundCheck } from 'lucide-react';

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

const STEP_TYPE_ICON = {
  APPROVAL: { icon: UserRoundCheck, className: 'bg-blue-50 text-blue-600' },
  INTERNAL_ELECTRONIC_SIGN: { icon: PenLine, className: 'bg-emerald-50 text-emerald-600' },
  USB_TOKEN_SIGN: { icon: KeyRound, className: 'bg-cyan-50 text-cyan-700' },
  EXTERNAL_SIGN: { icon: Mail, className: 'bg-violet-50 text-violet-600' },
} as const;

function userInitials(user: any) {
  return (user?.full_name || user?.email || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part: string) => part[0]?.toUpperCase())
    .join('');
}

function WorkflowAssigneeAvatar({ user, fetchMedia, className = 'h-7 w-7' }: { user: any; fetchMedia: (path: string) => Promise<Blob>; className?: string }) {
  const [source, setSource] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.avatar_url) return;
    let active = true;
    let objectUrl: string | null = null;
    void fetchMedia(`/users/${user.id}/avatar`)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fetchMedia, user?.avatar_url, user?.id]);

  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-100 text-[10px] font-bold text-blue-700 ${className}`}>
      {source ? (
        <Image src={source} alt="" width={36} height={36} unoptimized className="h-full w-full object-cover" />
      ) : userInitials(user)}
    </span>
  );
}

export function WorkflowCustomizer({ defaultWorkflowId, initialSteps, onCustomize, externalSigners = [], externalOrgs = [], onExternalSignerChange }: WorkflowCustomizerProps) {
  const { fetchJson, fetchMedia } = useAuth();
  const [steps, setSteps] = useState<WorkflowStepInput[]>([]);
  const [expandedStepIndex, setExpandedStepIndex] = useState<number | null>(0);
  const [dragState, setDragState] = useState<{ source: number; target: number } | null>(null);
  const [reorderAnnouncement, setReorderAnnouncement] = useState('');
  const stepsRef = useRef<WorkflowStepInput[]>([]);
  const dragSourceIndexRef = useRef<number | null>(null);
  const dragTargetIndexRef = useRef<number | null>(null);
  const initializedSourceRef = useRef<string | null>(null);

  const syncSteps = useCallback((nextSteps: WorkflowStepInput[] | null, emit = true) => {
    const normalized = (nextSteps || []).map((step, index) => normalizeStep(step, index));
    stepsRef.current = normalized;
    setSteps(normalized);
    setExpandedStepIndex((current) => {
      if (!normalized.length) return null;
      if (current === null || current >= normalized.length) return 0;
      return current;
    });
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
    setExpandedStepIndex(stepsRef.current.length);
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

  const handleReorderStep = (sourceIndex: number, targetIndex: number) => {
    if (sourceIndex === targetIndex || sourceIndex < 0 || targetIndex < 0 || targetIndex >= stepsRef.current.length) return;

    setExpandedStepIndex((current) => {
      if (current === null) return null;
      if (current === sourceIndex) return targetIndex;
      if (sourceIndex < current && current <= targetIndex) return current - 1;
      if (targetIndex <= current && current < sourceIndex) return current + 1;
      return current;
    });
    updateSteps((current) => {
      const reordered = [...current];
      const [movedStep] = reordered.splice(sourceIndex, 1);
      reordered.splice(targetIndex, 0, movedStep);
      return reordered.map((step, currentIndex) => ({ ...step, order: currentIndex + 1 }));
    });
    setReorderAnnouncement(`Đã chuyển bước đến vị trí ${targetIndex + 1}.`);
  };

  const handleDragStart = (index: number, event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragSourceIndexRef.current = index;
    dragTargetIndexRef.current = index;
    setDragState({ source: index, target: index });
  };

  const handleDragMove = (event: PointerEvent<HTMLButtonElement>) => {
    const sourceIndex = dragSourceIndexRef.current;
    if (sourceIndex === null) return;

    const elementUnderPointer = document.elementFromPoint(event.clientX, event.clientY);
    const stepElement = elementUnderPointer?.closest<HTMLElement>('[data-workflow-step-index]');
    const nextTarget = Number(stepElement?.dataset.workflowStepIndex);
    if (Number.isInteger(nextTarget) && nextTarget >= 0 && nextTarget < stepsRef.current.length) {
      dragTargetIndexRef.current = nextTarget;
      setDragState({ source: sourceIndex, target: nextTarget });
    }

    const scrollContainer = document.querySelector('main');
    if (event.clientY < 120) scrollContainer?.scrollBy({ top: -12 });
    if (event.clientY > window.innerHeight - 120) scrollContainer?.scrollBy({ top: 12 });
  };

  const finishDrag = (event: PointerEvent<HTMLButtonElement>, shouldReorder: boolean) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const sourceIndex = dragSourceIndexRef.current;
    const targetIndex = dragTargetIndexRef.current;
    dragSourceIndexRef.current = null;
    dragTargetIndexRef.current = null;
    setDragState(null);
    if (shouldReorder && sourceIndex !== null && targetIndex !== null) {
      handleReorderStep(sourceIndex, targetIndex);
    }
  };

  const handleDragKeyDown = (index: number, event: KeyboardEvent<HTMLButtonElement>) => {
    const targetIndex = event.key === 'ArrowUp'
      ? index - 1
      : event.key === 'ArrowDown'
        ? index + 1
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? stepsRef.current.length - 1
            : null;
    if (targetIndex === null) return;
    event.preventDefault();
    handleReorderStep(index, targetIndex);
  };

  const handleRemoveStep = (index: number) => {
    setExpandedStepIndex((current) => {
      if (current === null) return null;
      if (current === index) return stepsRef.current.length > 1 ? Math.min(index, stepsRef.current.length - 2) : null;
      return current > index ? current - 1 : current;
    });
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
    setExpandedStepIndex(0);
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

      <div className="space-y-0 sm:space-y-3">
        {steps.map((step, index) => {
          const hasApprover = step.step_type === 'EXTERNAL_SIGN' || !!step.assignments[0]?.user_id;
          const currentStepKey = stepKey(step, index);
          const externalSigner = externalSigners.find((signer) => signer.id === `workflow-external-${currentStepKey}`);
          const assignedUser = users.find((user: any) => user.id === step.assignments[0]?.user_id);
          const assigneeLabel = step.step_type === 'EXTERNAL_SIGN'
            ? externalSigner?.name || externalSigner?.email || 'Chưa nhập người ký bên ngoài'
            : assignedUser?.full_name || assignedUser?.email || 'Chưa chọn người xử lý';
          const isExpanded = expandedStepIndex === index;
          const StepTypeIcon = STEP_TYPE_ICON[step.step_type].icon;

          return (
            <div
              key={`${defaultWorkflowId || 'custom'}-${currentStepKey}`}
              data-workflow-step-index={index}
              className={`min-w-0 transition-opacity ${dragState?.source === index ? 'opacity-60' : ''}`}
            >
              <div
                className={`min-w-0 rounded-xl border p-3 transition-shadow sm:p-4 ${hasApprover ? WORKFLOW_STEP_UX[step.step_type].nodeClassName : 'border-amber-300 bg-amber-50'} ${isExpanded ? 'ring-1 ring-blue-400 sm:ring-0' : ''} ${dragState?.target === index && dragState.source !== index ? 'ring-2 ring-blue-500' : ''}`}
              >
                <div className="flex min-w-0 items-center gap-1 sm:hidden">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={`workflow-step-editor-${currentStepKey}`}
                    onClick={() => setExpandedStepIndex((current) => current === index ? null : index)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-sm font-semibold ${isExpanded ? 'border-blue-600 bg-blue-600 text-white' : 'border-blue-200 bg-blue-50 text-blue-700'}`}>
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${STEP_TYPE_ICON[step.step_type].className}`}>
                          <StepTypeIcon className="h-4 w-4" />
                        </span>
                        <span className="truncate text-sm font-semibold text-slate-900">{step.step_name}</span>
                      </span>
                      <span className="mt-1 flex min-w-0 items-center gap-2 text-xs text-slate-500">
                        {assignedUser && <WorkflowAssigneeAvatar user={assignedUser} fetchMedia={fetchMedia} className="h-5 w-5" />}
                        <span className="min-w-0 truncate">{assigneeLabel}</span>
                        <span aria-hidden="true">•</span>
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        <span className="shrink-0">{step.due_in_days} ngày</span>
                      </span>
                    </span>
                    {isExpanded ? <ChevronUp className="h-5 w-5 shrink-0 text-blue-600" /> : <ChevronDown className="h-5 w-5 shrink-0 text-slate-500" />}
                  </button>

                  <button
                    type="button"
                    aria-label={`Kéo để sắp xếp bước ${index + 1}. Dùng phím mũi tên lên hoặc xuống để di chuyển.`}
                    title="Giữ và kéo để đổi thứ tự"
                    onPointerDown={(event) => handleDragStart(index, event)}
                    onPointerMove={handleDragMove}
                    onPointerUp={(event) => finishDrag(event, true)}
                    onPointerCancel={(event) => finishDrag(event, false)}
                    onKeyDown={(event) => handleDragKeyDown(index, event)}
                    className="flex h-10 w-8 shrink-0 touch-none cursor-grab items-center justify-center rounded-lg text-slate-400 hover:bg-white/70 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 active:cursor-grabbing"
                  >
                    <GripVertical className="h-5 w-5" />
                  </button>
                </div>

                <div
                  id={`workflow-step-editor-${currentStepKey}`}
                  className={`${isExpanded ? 'grid' : 'hidden'} mt-4 min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-3 sm:mt-0 sm:grid sm:grid-cols-[auto_minmax(0,1fr)_auto]`}
                >
                  <div className="hidden h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700 sm:flex">
                    {index + 1}
                  </div>

                <div className="min-w-0 space-y-3">
                  <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
                    <label className="min-w-0 text-xs font-medium text-slate-600 sm:text-sm">
                      <span className="mb-1.5 block sm:hidden">Tên bước</span>
                      <input
                        type="text"
                        value={step.step_name}
                        onChange={(event) => handleUpdateStep(index, 'step_name', event.target.value)}
                        placeholder="Tên bước"
                        className="h-11 min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900"
                      />
                    </label>

                    <div className="min-w-0">
                      <span className="mb-1.5 block text-xs font-medium text-slate-600 sm:hidden">Loại bước</span>
                    <Select value={step.step_type} onValueChange={(stepType) => {
                      handleUpdateStep(index, 'step_type', stepType as WorkflowStepInput['step_type']);
                      if (stepType === 'EXTERNAL_SIGN') handleUpdateStep(index, 'assignments', [{ assignment_type: 'EXTERNAL_PLACEHOLDER', role_label: step.step_name, quantity: 1 }]);
                    }}>
                      <SelectTrigger className="h-11 min-w-0 w-full bg-white">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${STEP_TYPE_ICON[step.step_type].className}`}>
                            <StepTypeIcon className="h-4 w-4" />
                          </span>
                          <SelectValue />
                        </div>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="APPROVAL">Phê duyệt</SelectItem>
                        <SelectItem value="INTERNAL_ELECTRONIC_SIGN">Ký điện tử nội bộ</SelectItem>
                        <SelectItem value="USB_TOKEN_SIGN">Ký số bằng USB Token</SelectItem>
                        <SelectItem value="EXTERNAL_SIGN">Ký ngoài hệ thống</SelectItem>
                      </SelectContent>
                    </Select>
                    </div>
                  </div>

                  <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_140px]">
                    <div className="min-w-0">
                      <span className="mb-1.5 block text-xs font-medium text-slate-600 sm:hidden">Người xử lý</span>
                      {step.step_type === 'EXTERNAL_SIGN' ? (
                        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
                          Người ký bên ngoài sẽ được nhập khi tạo trình ký; workflow không lưu email cố định.
                        </div>
                      ) : <>
                      <SearchableSelect
                        className="min-w-0 w-full"
                        options={users.map((user: any) => ({
                          value: user.id,
                          label: user.full_name || user.email,
                          description: `${user.email}${user.position?.name ? ` · ${user.position.name}` : ''}`,
                          leading: <WorkflowAssigneeAvatar user={user} fetchMedia={fetchMedia} className="h-8 w-8" />,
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

                    <label className="min-w-0 text-xs font-medium text-slate-600">
                      <span className="mb-1.5 block sm:hidden">Thời hạn xử lý</span>
                      <span className="relative block">
                        <input
                          type="number"
                          value={step.due_in_days}
                          onChange={(event) => handleUpdateStep(index, 'due_in_days', parseInt(event.target.value, 10) || 1)}
                          min="1"
                          max="365"
                          className="h-10 min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 pr-14 text-sm font-normal text-slate-900"
                          aria-label={`Số ngày xử lý bước ${index + 1}`}
                          title="SLA của bước, tính từ lúc bước được kích hoạt"
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-normal text-slate-500">ngày</span>
                      </span>
                    </label>
                  </div>
                </div>

                <div className="flex justify-end gap-1 border-t border-slate-200/70 pt-2 sm:col-start-3 sm:row-start-1 sm:flex-col sm:border-0 sm:pt-0">
                  <button
                    type="button"
                    aria-label={`Kéo để sắp xếp bước ${index + 1}. Dùng phím mũi tên lên hoặc xuống để di chuyển.`}
                    title="Giữ và kéo để đổi thứ tự"
                    onPointerDown={(event) => handleDragStart(index, event)}
                    onPointerMove={handleDragMove}
                    onPointerUp={(event) => finishDrag(event, true)}
                    onPointerCancel={(event) => finishDrag(event, false)}
                    onKeyDown={(event) => handleDragKeyDown(index, event)}
                    className="hidden h-9 w-9 touch-none cursor-grab items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 active:cursor-grabbing sm:flex"
                  >
                    <GripVertical className="h-5 w-5" />
                  </button>
                  <Button type="button" variant="ghost" onClick={() => handleRemoveStep(index)} aria-label={`Xóa bước ${index + 1}`} className="h-9 gap-2 px-2 text-red-600 hover:bg-red-50 hover:text-red-700 sm:w-9 sm:px-0"><Trash2 className="h-4 w-4" /><span className="sm:hidden">Xóa bước</span></Button>
                </div>
              </div>

              {step.step_type === 'EXTERNAL_SIGN' && (
                <div className={`${isExpanded ? 'block' : 'hidden'} mt-4 space-y-3 border-t border-purple-200 pt-4 sm:block`}>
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

              {index < steps.length - 1 && (
                <div
                  aria-hidden="true"
                  className="mx-7 h-4 border-l-2 border-dashed border-blue-200 sm:hidden"
                />
              )}
            </div>
          );
        })}
      </div>

      <p className="sr-only" aria-live="polite">{reorderAnnouncement}</p>

      <Button type="button" variant="outline" onClick={handleAddStep} className="w-full">
        <Plus className="mr-2 h-4 w-4" />
        Thêm bước
      </Button>
    </div>
  );
}
