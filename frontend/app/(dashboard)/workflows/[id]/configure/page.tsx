"use client";

import type { SourceContext } from '@/features/workflows/model/previewVariables';
import { usePreviewNodes } from '@/features/workflows/hooks/usePreviewNodes';
import { PreviewNodeLibrary } from '@/features/workflows/components/PreviewNodeLibrary';
import { WorkflowRehearsal } from '@/features/workflows/components/WorkflowRehearsal';
import { reviewProblem } from '@/features/workflows/model/rehearsal';
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useWorkflowData, useWorkflowMutations } from "@/features/workflows/hooks/useWorkflowData";
import { useDynamicFormCapabilities } from "@/components/dynamic-forms/use-dynamic-form-capabilities";
import { WorkflowWizardNav } from "@/features/workflows/components/WorkflowWizardNav";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  Focus,
  GitBranch,
  Plus,
  Save,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { FormWorkflowPlanEditor } from "@/components/dynamic-forms/form-workflow-plan-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { WorkflowCanvas } from "@/features/workflows/components/WorkflowCanvas";
import { useCanvasViewport } from "@/features/workflows/components/useCanvasViewport";
import { typeTheme } from "@/features/workflows/components/stepTheme";
import { StepProperties } from "@/features/workflows/components/StepProperties";
import { BlockProperties } from "@/features/workflows/components/BlockProperties";
import {
  emptyAssignment,
  validBlockPolicy,
  validStep,
  type Step,
  type CompletionMode,
  type FlowLayoutMode,
  type WorkflowBlock,
  type WizardStep,
  type WorkflowMetadata,
} from "@/features/workflows/model/configuration";
import { cn } from "@/lib/utils";
import {
  WORKFLOW_STEP_UX,
  type WorkflowRuntimeStepType,
} from "@/lib/workflow-runtime-ux";

const stepTypes: WorkflowRuntimeStepType[] = [
  "APPROVAL",
  "INTERNAL_ELECTRONIC_SIGN",
  "USB_TOKEN_SIGN",
  "EXTERNAL_SIGN",
];
export default function ConfigureWorkflowPage() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const requestedReleaseId = Number(searchParams.get("releaseId"));
  const { fetchMedia, hasPermission } = useAuth();
  const canReadPlans = hasPermission(['document_type_release:read', 'form_definition:read', 'form_workflow_plan:read']);
  const { capabilities } = useDynamicFormCapabilities(canReadPlans);
  const [pickedRelease, setPickedRelease] = useState<number | null>(null);
  const conditionsEnabled = canReadPlans && capabilities.dynamic_forms === true && capabilities.form_workflow_conditions === true;
  const releaseContextId = conditionsEnabled ? pickedRelease ?? requestedReleaseId : 0;
  const workflowId = Number(id);
  const router = useRouter();
  const { flow, isLoading, isError, refetch, isFetching, users, departments, positions, documentTypes, releaseContext } = useWorkflowData(workflowId, conditionsEnabled);
  const drafts = (conditionsEnabled && Array.isArray(releaseContext) ? releaseContext : []).filter(release => release.base_workflow_id === workflowId &&
    release.status === "DRAFT" && Boolean(release.form_schema_version_id));
  const activeRelease = drafts.find(release => release.id === releaseContextId);
  const previewNodes = usePreviewNodes(workflowId);
  const [sampleSource, setSampleSource] = useState<SourceContext>();
  const previewSource = activeRelease && sampleSource?.version === activeRelease.form_schema_version_id ? sampleSource : undefined;
  const [stage, setStage] = useState<WizardStep>(1);
  const [selected, setSelected] = useState<Step | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<number | null>(null);
  const [blockDraft, setBlockDraft] = useState<WorkflowBlock | null>(null);
  const [metadata, setMetadata] = useState<WorkflowMetadata | null>(null);
  const [layoutPreference, setLayoutPreference] = useState<FlowLayoutMode | null>(null);
  const [insertAt, setInsertAt] = useState<number | null>(null);
  const viewport = useCanvasViewport(stage === 2);
  const [activationConfirmed, setActivationConfirmed] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [activationOpen, setActivationOpen] = useState(false);
  const [pendingLayoutMode, setPendingLayoutMode] = useState<Exclude<FlowLayoutMode, "HYBRID"> | null>(null);
  const [pendingDeletion, setPendingDeletion] = useState<
    | { kind: "step"; id: number; name: string }
    | { kind: "block"; id: number; name: string }
    | null
  >(null);

  const steps = useMemo(
    () =>
      [...(flow?.steps || [])].sort(
        (a, b) => (a.step_order || 0) - (b.step_order || 0),
      ),
    [flow],
  );
  const blocks = useMemo(() => {
    const stepById = new Map(steps.map((step) => [step.id, step]));
    if (flow?.blocks?.length) {
      return [...flow.blocks]
        .sort((a, b) => a.block_order - b.block_order)
        .map((block) => ({
          ...block,
          steps: [...block.steps]
            .sort((a, b) => (a.order_in_block || 0) - (b.order_in_block || 0))
            .map((step) => stepById.get(step.id) || step),
        }));
    }
    return steps.map((step, index) => ({
      id: -(index + 1),
      block_order: index + 1,
      name: step.step_name,
      completion_mode: "ALL" as CompletionMode,
      minimum_required: null,
      steps: [step],
    }));
  }, [flow, steps]);
  const selectedBlock =
    blockDraft || blocks.find((block) => block.id === selectedBlockId) || null;
  const inferredFlowLayoutMode: FlowLayoutMode =
    blocks.length === 1 && (blocks[0]?.steps.length || 0) > 1
      ? "PARALLEL"
      : blocks.some((block) => block.steps.length > 1)
        ? "HYBRID"
        : "SEQUENTIAL";
  const flowLayoutMode = steps.length <= 1 && layoutPreference
    ? layoutPreference
    : inferredFlowLayoutMode;
  const flowType = {
    SEQUENTIAL: "Tuần tự",
    PARALLEL: "Song song",
    HYBRID: "Kết hợp",
  }[flowLayoutMode];
  const firstBlock = blocks[0];
  const workflowCompletionSummary = {
    SEQUENTIAL: "Lần lượt hoàn thành từng khối",
    PARALLEL: firstBlock?.completion_mode === "ANY" ? "Một bước bất kỳ hoàn tất"
      : firstBlock?.completion_mode === "MINIMUM_N" ? `Tối thiểu ${firstBlock.minimum_required} bước` : "Tất cả bước hoàn tất",
    HYBRID: "Theo chính sách của từng khối",
  }[flowLayoutMode];
  const problem = reviewProblem(blocks, flow?.review?.steps);
  const allValid =
    blocks.length > 0 &&
    blocks.every((block) => block.steps.length > 0 && validBlockPolicy(block)) &&
    steps.every(validStep);
  const meta: WorkflowMetadata = metadata || {
    name: flow?.name || "",
    description: flow?.description || "",
    document_type_id: flow?.document_type_id || flow?.document_type?.id || null,
    allow_workflow_override: flow?.allow_workflow_override ?? false,
  };
  const stepChanged = selected && (!selected.id || JSON.stringify(selected) !== JSON.stringify(steps.find(step => step.id === selected.id)));
  const dirty = Boolean(metadata || stepChanged || blockDraft);
  const [pendingSwitch, setPendingSwitch] = useState<(() => void) | null>(null);
  function switchSelection(change: () => void) {
    if (saving) return;
    if (stepChanged || blockDraft) setPendingSwitch(() => change);
    else change();
  }
  const code = `WF-PR-${String(workflowId).padStart(3, "0")}`;

  const {
    saveMetadata, applyLayoutMode, saveStep, activate, createBlock, saveBlock,
    move, moveBlock, moveStepInBlock, remove,
  } = useWorkflowMutations(workflowId, steps, blocks, {
    metadataSaved: (snapshot) => setMetadata(current => current === snapshot ? null : current),
    layoutApplied: (preference) => {
      setSelected(null);
      setSelectedBlockId(null);
      setBlockDraft(null);
      setLayoutPreference(preference);
    },
    stepSaved: (snapshot) => {
      setSelected(current => current === snapshot ? null : current);
      setInsertAt(null);
    },
    activated: () => router.push("/workflows"),
    blockCreated: (id) => {
      setSelected(null);
      setSelectedBlockId(id);
      revealProperties();
      setBlockDraft(null);
    },
    blockSaved: (snapshot) => setBlockDraft(current => current === snapshot ? null : current),
    removed: (kind) => {
      if (kind === "step") setSelected(null);
      else {
        setSelectedBlockId(null);
        setBlockDraft(null);
      }
    },
  });
  const saving = saveMetadata.isPending || saveStep.isPending || saveBlock.isPending || remove.isPending || createBlock.isPending || applyLayoutMode.isPending || activate.isPending;

  function chooseLayoutMode(mode: FlowLayoutMode) {
    if (mode === flowLayoutMode) return;
    if (stepChanged || blockDraft) {
      toast.info("Hãy lưu thay đổi trong phần thiết kế trước khi đổi loại luồng.");
      return;
    }
    if (mode === "HYBRID") {
      setLayoutPreference(steps.length <= 1 ? mode : null);
      setStage(2);
      toast.info("Hãy chia các bước vào từng khối trên màn hình thiết kế luồng.");
      return;
    }
    if (steps.length === 0) {
      setLayoutPreference(mode);
      setStage(2);
      toast.info("Hãy thêm ít nhất một bước trước khi chọn cách vận hành.");
      return;
    }
    setPendingLayoutMode(mode);
  }
  function revealProperties() {
    window.requestAnimationFrame(() => {
      const panel = document.getElementById("workflow-properties");
      if (!panel) return;
      panel.scrollTop = 0;
      if (window.innerWidth < 1024) panel.scrollIntoView({ block: "start" });
    });
  }
  function addStep(
    type: WorkflowRuntimeStepType,
    at = steps.length,
    blockId?: number,
  ) {
    switchSelection(() => {
    setBlockDraft(null);
    revealProperties();
    setInsertAt(at);
    setSelected({
      step_name: WORKFLOW_STEP_UX[type].label,
      step_type: type,
      assignments: [emptyAssignment(type)],
      due_in_days: 3,
      description: "",
      is_required: true,
      workflow_block_id: blockId,
      completion_mode: "ALL",
      minimum_required: null,
    });
    });
  }
  function getActorDetails(step: Step) {
    const assignment = step.assignments[0];
    if (!assignment)
      return {
        primary: "Chưa phân công",
        secondary: "Cần cấu hình người thực hiện",
      };
    if (assignment.assignment_type === "USER") {
      const assignedUser = users.find((item) => item.id === assignment.user_id);
      return {
        primary:
          assignedUser?.full_name ||
          step.approver_name ||
          assignedUser?.email ||
          "Người dùng chưa xác định",
        secondary:
          [
            assignedUser?.email || step.approver_email,
            assignedUser?.position?.name,
          ]
            .filter(Boolean)
            .join(" · ") || "Người dùng cụ thể",
      };
    }
    if (assignment.assignment_type === "DEPARTMENT") {
      const department = departments.find(
        (item) => item.id === assignment.department_id,
      );
      const managerName = department?.manager?.full_name || step.approver_name;
      return {
        primary: department
          ? `Trưởng phòng ${department.name}`
          : "Trưởng phòng ban",
        secondary: managerName
          ? `Người phụ trách hiện tại: ${managerName}`
          : "Xác định trưởng phòng khi tạo trình ký",
      };
    }
    if (assignment.assignment_type === "POSITION") {
      const position = positions.find(
        (item) => item.id === assignment.position_id,
      );
      return {
        primary: position?.name || "Chức danh chưa xác định",
        secondary: "Phân công theo chức danh",
      };
    }
    if (assignment.assignment_type === "MANAGER") {
      return {
        primary: "Quản lý trực tiếp",
        secondary: "Xác định theo người tạo khi trình ký",
      };
    }
    return {
      primary: assignment.role_label || "Người ký bên ngoài",
      secondary: "Thông tin được điền khi tạo trình ký",
    };
  }
  async function persistPendingChanges() {
    if (metadata) await saveMetadata.mutateAsync(metadata);
    if (selected && stepChanged) await saveStep.mutateAsync({ selected, insertAt });
    if (blockDraft) await saveBlock.mutateAsync(blockDraft);
  }
  async function saveDraft() {
    try {
      await persistPendingChanges();
    } catch {
      // Mutation callbacks keep local state and show the actionable error.
    }
  }
  async function openPreview() {
    try {
      await persistPendingChanges();
      setActivationConfirmed(false);
      await refetch();
      setStage(3);
    } catch {
      // Keep the user in the editor when pending changes cannot be saved.
    }
  }
  function canOpenStage(nextStage: WizardStep) {
    if (saving) return false;
    if (nextStage <= stage) return true;
    if (nextStage === 2) return Boolean(meta.name.trim());
    return allValid;
  }
  async function continueToNextStage() {
    if (stage === 1) {
      if (metadata) saveMetadata.mutate(meta, { onSuccess: () => setStage(2) });
      else setStage(2);
      return;
    }
    await openPreview();
  }
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);
  if (isLoading)
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        Đang tải Workflow Studio…
      </div>
    );
  if (isError || !flow)
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4">
        <p className="text-red-600">Không thể tải quy trình.</p>
        <Button onClick={() => router.push("/workflows")}>
          Quay lại danh sách
        </Button>
      </div>
    );

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <header className="sticky top-0 z-40 flex min-h-[78px] flex-col justify-between gap-2 border-b bg-white px-3 py-2 shadow-sm lg:flex-row lg:items-center lg:gap-4 lg:px-5 lg:py-0">
        <div className="flex min-w-0 items-center gap-1 sm:gap-4">
          <Button variant="ghost" className="max-sm:px-1" disabled={saving} onClick={() => dirty ? setLeaveOpen(true) : router.push("/workflows")}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Quay lại
          </Button>
          <span className="hidden h-7 w-px bg-slate-200 sm:inline" />
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h1 className="truncate text-lg font-semibold">{flow.name}</h1>
              <span className="shrink-0 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
                {flow.is_active ? "Đang hoạt động" : "Bản nháp"}
              </span>
            </div>
            <p className="text-xs text-slate-500">Mã: {code}</p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:justify-end max-sm:[&>button]:px-1 max-sm:[&>button>svg]:hidden">
          <Button
            variant="outline"
            onClick={() => void openPreview()}
            disabled={saving}
          >
            <Focus className="mr-2 h-4 w-4" />
            Xem trước
          </Button>
          <Button
            variant="outline"
            onClick={() => void saveDraft()}
            disabled={saving}
          >
            <Save className="mr-2 h-4 w-4" />
            Lưu nháp
          </Button>
          {stage === 3 ? (
            <Button
              onClick={() => setActivationOpen(true)}
              disabled={!!problem || isFetching || !allValid || !activationConfirmed || activate.isPending || dirty}
            >
              Kích hoạt
            </Button>
          ) : (
            <Button
              onClick={() => void continueToNextStage()}
              disabled={
                stage === 1
                  ? !meta.name.trim() || saving
                  : !allValid || saving
              }
            >
              Tiếp tục <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          )}
        </div>
      </header>

      <WorkflowWizardNav stage={stage} canOpen={canOpenStage} onSelect={(nextStage) => {
        if (nextStage === 3 && stage !== 3) void openPreview();
        else if (nextStage === 2 && stage === 1 && metadata) void continueToNextStage();
        else setStage(nextStage); }} />
      {conditionsEnabled && flow.document_type_id && !requestedReleaseId && !activeRelease && drafts.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-b bg-slate-50 px-5 py-3">
          <Label htmlFor="workflow-release">Điều kiện theo biểu mẫu</Label>
          <Select value="" onValueChange={value => setPickedRelease(Number(value))}>
            <SelectTrigger id="workflow-release" className="w-60"><SelectValue placeholder="Chọn phiên bản nháp" /></SelectTrigger>
            <SelectContent>{drafts.map(draft => <SelectItem key={draft.id} value={String(draft.id)}>
              Bản nháp v{draft.version_no} · #{draft.id}
            </SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}
      {flow.document_type_id && activeRelease && (
        <details id="workflow-conditions" className="min-w-0 scroll-mt-40 border-b bg-slate-50" open={Boolean(pickedRelease)}>
          <summary className="cursor-pointer px-6 py-3 text-sm font-semibold text-blue-800">
            Điều kiện xử lý theo biểu mẫu · Phiên bản #{releaseContextId}
          </summary>
          <div className="mx-auto max-w-[1600px] p-2 md:p-5">
            <FormWorkflowPlanEditor onPreviewSample={setSampleSource} embedded key={activeRelease.id} documentTypeId={flow.document_type_id} releases={[activeRelease]} />
          </div>
        </details>
      )}

      {stage === 1 && (
        <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-start gap-5 p-3 md:p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <section className="rounded-xl border bg-white p-6">
            <h2 className="font-semibold">Thông tin chung</h2>
            <p className="mt-1 text-sm text-slate-500">
              Đặt tên và chọn cách các bước được thực hiện.
            </p>
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="name">
                  Tên quy trình <b className="text-red-500">*</b>
                </Label>
                <div className="relative">
                  <Input
                    id="name"
                    className="pr-16"
                    maxLength={100}
                    value={meta.name}
                    onChange={(e) =>
                      setMetadata({ ...meta, name: e.target.value })
                    }
                  />
                  <span className="absolute right-3 top-2.5 text-xs text-slate-400">
                    {meta.name.length}/100
                  </span>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="workflow-type">Loại tài liệu áp dụng</Label>
                <Select
                  value={
                    meta.document_type_id
                      ? String(meta.document_type_id)
                      : "none"
                  }
                  onValueChange={(value) => {
                    const documentTypeId =
                      value === "none" ? null : Number(value);
                    const documentType = documentTypes.find(
                      (item) => item.id === documentTypeId,
                    );
                    setMetadata({
                      ...meta,
                      document_type_id: documentTypeId,
                      allow_workflow_override:
                        documentType?.default_workflow_id === workflowId
                          ? (documentType.allow_workflow_override ?? false)
                          : false,
                    });
                  }}
                >
                  <SelectTrigger id="workflow-type">
                    <SelectValue placeholder="Chọn loại tài liệu" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">
                      Không áp dụng loại tài liệu
                    </SelectItem>
                    {documentTypes.map((item) => (
                      <SelectItem key={item.id} value={String(item.id)}>
                        {item.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="description">Mô tả quy trình</Label>
                <Textarea
                  id="description"
                  rows={2}
                  maxLength={500}
                  value={meta.description}
                  onChange={(e) =>
                    setMetadata({ ...meta, description: e.target.value })
                  }
                />
              </div>
              <div className="space-y-3 md:col-span-2">
                <div>
                  <Label>Cách vận hành của luồng</Label>
                  <p className="mt-1 text-xs text-slate-500">
                    Chọn cách các bước được kích hoạt. Chính sách người xử lý của từng bước vẫn được giữ nguyên.
                  </p>
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  {([
                    {
                      mode: "SEQUENTIAL" as const,
                      title: "Tuần tự",
                      description: "Người sau nhận việc khi khối trước đã hoàn tất.",
                    },
                    {
                      mode: "PARALLEL" as const,
                      title: "Song song",
                      description: "Các bước bắt đầu cùng lúc và đều cần hoàn tất.",
                    },
                    {
                      mode: "HYBRID" as const,
                      title: "Kết hợp",
                      description: "Nhiều khối nối tiếp, bên trong mỗi khối có thể chạy song song.",
                    },
                  ]).map((option) => {
                    const active = flowLayoutMode === option.mode;
                    return (
                      <button
                        key={option.mode}
                        type="button"
                        aria-label={`Chọn loại luồng ${option.title}`}
                        aria-pressed={active}
                        disabled={saving}
                        onClick={() => chooseLayoutMode(option.mode)}
                        className={cn(
                          "rounded-xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 disabled:cursor-wait disabled:opacity-60",
                          active
                            ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500"
                            : "border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/40",
                        )}
                      >
                        <span className="flex items-center justify-between gap-3">
                          <span className="font-semibold text-slate-900">{option.title}</span>
                          <span
                            className={cn(
                              "flex h-5 w-5 items-center justify-center rounded-full border",
                              active
                                ? "border-blue-600 bg-blue-600 text-white"
                                : "border-slate-300 text-transparent",
                            )}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        </span>
                        <span className="mt-2 block text-xs leading-5 text-slate-500">
                          {option.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <label
                className={`md:col-span-2 flex items-start gap-3 rounded-xl border p-4 ${meta.document_type_id ? "cursor-pointer border-blue-200 bg-blue-50/60" : "cursor-not-allowed border-slate-200 bg-slate-50 opacity-70"}`}
              >
                <input
                  type="checkbox"
                  checked={meta.allow_workflow_override}
                  disabled={!meta.document_type_id}
                  onChange={(event) =>
                    setMetadata({
                      ...meta,
                      allow_workflow_override: event.target.checked,
                    })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-2 focus:ring-blue-500/20"
                />
                <span>
                  <span className="block text-sm font-semibold text-slate-800">
                    Cho phép chỉnh sửa luồng khi tạo trình ký
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-slate-500">
                    Thay đổi chỉ áp dụng cho lần trình ký đó. Chọn loại tài liệu để bật tùy chọn này.
                  </span>
                </span>
              </label>
            </div>
          </section>
          <aside className="rounded-xl border bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Tóm tắt quy trình</h2>
              <span className="rounded-full bg-blue-50 p-3 text-blue-600">
                <FileText className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-5 divide-y text-sm">
              {[
                ["Trạng thái", flow.is_active ? "Đang hoạt động" : "Bản nháp"],
                ["Số bước hiện tại", String(steps.length)],
                ["Loại luồng", flowType],
                ["Cách hoàn thành", workflowCompletionSummary],
                ["Số khối xử lý", String(blocks.length)],
                [
                  "Ngày tạo",
                  flow.created_at
                    ? new Date(flow.created_at).toLocaleString("vi-VN")
                    : "—",
                ],
                [
                  "Cập nhật lần cuối",
                  flow.updated_at
                    ? new Date(flow.updated_at).toLocaleString("vi-VN")
                    : "—",
                ],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-3">
                  <span className="text-slate-500">{label}</span>
                  <b className="text-right font-medium">{value}</b>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {stage === 2 && (
        <div className="grid min-h-0 grid-cols-1 lg:h-[max(520px,calc(100dvh-156px))] lg:grid-cols-[220px_minmax(0,1fr)_340px] xl:grid-cols-[236px_minmax(0,1fr)_370px]">
          <aside className="min-h-0 border-r bg-white p-4 lg:overflow-y-auto">
            <h2 className="text-lg font-semibold">Thêm bước</h2>
            <p className="mt-1 text-xs text-slate-500">
              Chọn bước để thêm vào sơ đồ.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-1">
              {activeRelease && flow.document_type_id && (
                <Button variant="outline" className="justify-start text-violet-700" onClick={() => {
                  const panel = document.getElementById("workflow-conditions");
                  if (panel instanceof HTMLDetailsElement) {
                    panel.open = true;
                    panel.querySelector("summary")?.focus({ preventScroll: true });
                    panel.scrollIntoView({ block: "start" });
                  }
                }}>
                  <GitBranch className="mr-2 h-4 w-4" />Điều kiện biểu mẫu
                </Button>
              )}
              {stepTypes.map((type) => {
                const theme = typeTheme(type);
                const Icon = theme.icon;
                return (
                  <button
                    key={type}
                    onClick={() =>
                      addStep(
                        type,
                        steps.length,
                        selectedBlockId ||
                          (flowLayoutMode === "PARALLEL" ? blocks[0]?.id : undefined),
                      )
                    }
                    className="flex w-full items-center gap-2 rounded-lg border p-2 text-left transition hover:border-blue-300 hover:bg-blue-50/40"
                  >
                    <span className={`rounded-lg border p-2 ${theme.box}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <span>
                      <b className="block text-sm">
                        {WORKFLOW_STEP_UX[type].label}
                      </b>
                      <small className="sr-only">
                        {type}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
            <Button
              variant="outline"
              className="mt-5 w-full border-dashed"
              onClick={() => switchSelection(() => createBlock.mutate())}
              disabled={saving}
            >
              <Plus className="mr-2 h-4 w-4" />
              Thêm khối song song
            </Button>
            <div className="mt-4 text-xs leading-5 text-slate-500">
              Chọn một khối rồi thêm nhiều bước để chạy song song. Các khối vẫn
              chạy lần lượt từ trái sang phải.
            </div>
            <PreviewNodeLibrary source={previewSource} workflowId={workflowId} blocks={blocks} selectedId={selectedBlockId} controller={previewNodes} />
          </aside>
          <WorkflowCanvas
            previewNodes={previewNodes.nodes}
            editPreview={previewNodes.edit}
            viewport={viewport}
            blocks={blocks}
            steps={steps}
            actor={step => getActorDetails(step).primary}
            selectedBlockId={selectedBlockId}
            selectedStepId={selected?.id}
            selectBlock={(block) => switchSelection(() => {
              setSelected(null);
              revealProperties();
              setSelectedBlockId(block.id);
              setBlockDraft(null);
            })}
            selectStep={(blockId, step) => switchSelection(() => {
              revealProperties();
              setSelectedBlockId(blockId);
              setBlockDraft(null);
              setSelected(step);
            })}
            addBranch={(blockId) => addStep("APPROVAL", steps.length, blockId)}
            moveBlock={flow.blocks?.length ? moveBlock : move}
            moveStepInBlock={moveStepInBlock}
          />
          <aside inert={saving} aria-busy={saving} className="min-h-0 scroll-mt-32 border-l bg-white p-4 lg:overflow-y-auto" id="workflow-properties">
            {selected ? (
              <StepProperties
                selected={selected} steps={steps} blocks={blocks} stepTypes={stepTypes}
                sources={{ users, departments, positions, fetchMedia }}
                setSelected={step => step ? setSelected(step) : switchSelection(() => setSelected(null))} saving={saving}
                save={() => saveStep.mutate({ selected, insertAt })}
                remove={() => {
                  if (selected.id) setPendingDeletion({ kind: "step", id: selected.id, name: selected.step_name });
                }}
              />
            ) : selectedBlock ? (
              <BlockProperties
                selectedBlock={selectedBlock} setBlockDraft={setBlockDraft}
                saving={saving} save={() => saveBlock.mutate(selectedBlock)}
                close={() => switchSelection(() => { setSelectedBlockId(null); setBlockDraft(null); })}
                remove={() => setPendingDeletion({ kind: "block", id: selectedBlock.id, name: selectedBlock.name })}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-center text-sm text-slate-500">
                Chọn một bước trên sơ đồ
                <br />
                hoặc thêm bước mới để cấu hình.
              </div>
            )}
          </aside>
        </div>
      )}

      {stage === 3 && (
        <div className="mx-auto grid w-full max-w-[1440px] items-start gap-5 p-3 sm:p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <WorkflowRehearsal
            source={previewSource}
            previewNodes={previewNodes.nodes}
            key={JSON.stringify([blocks, flow.review])}
            blocks={blocks} review={flow.review?.steps ?? []} problem={problem}
            actor={step => {
              const actor = getActorDetails(step);
              return { name: actor.primary, detail: actor.secondary };
            }}
            refreshing={isFetching}
            retry={() => { setActivationConfirmed(false); void refetch(); }}
            edit={(block, step) => {
              setActivationConfirmed(false);
              revealProperties();
              setSelectedBlockId(block.id);
              setBlockDraft(null);
              setSelected(step ?? null);
              setStage(2);
            }}
          />
          <main className="min-w-0 space-y-4">
            <div className="space-y-2 rounded-xl border bg-white p-5">
              <h3 className="font-semibold [overflow-wrap:anywhere]">{flow.name}</h3>
              {activeRelease?.form_workflow_plan_version_id && <p className="text-sm text-amber-800">Đây là luồng gốc. Mở phần điều kiện theo biểu mẫu để thử từng nhánh với dữ liệu mẫu.</p>}
              <p className="text-sm text-slate-600">{flowType} · {blocks.length} khối · {steps.length} bước</p>
              <p className="text-sm text-slate-600">{flow.document_type?.name || "Chưa gán loại văn bản"}</p>
              <Button variant="outline" onClick={() => setStage(2)}>Chỉnh sửa luồng</Button>
            </div>
            <section className="flex flex-col justify-between gap-5 rounded-xl border border-blue-200 bg-blue-50/50 p-5">
              <div className="flex items-start gap-4">
                <span className="rounded-xl bg-blue-100 p-3 text-blue-600">
                  <ShieldCheck className="h-6 w-6" />
                </span>
                <div>
                  <h3 className="font-semibold">Xác nhận kích hoạt workflow</h3>
                  <p className="mt-1 text-sm text-slate-600">
                    {problem ? "Hãy sửa lỗi trước khi kích hoạt." : "Quy trình áp dụng cho các yêu cầu mới. Những yêu cầu đang chạy giữ nguyên các bước."}
                  </p>
                </div>
              </div>
              <label className="flex max-w-md gap-3 text-sm">
                <input
                  type="checkbox"
                  disabled={!!problem || isFetching || !allValid}
                  checked={activationConfirmed}
                  onChange={(e) => setActivationConfirmed(e.target.checked)}
                />
                Tôi đã kiểm tra và xác nhận thông tin chính xác. Tôi muốn kích
                hoạt quy trình này.
              </label>
            </section>
          </main>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingSwitch)} onOpenChange={open => { if (!open) setPendingSwitch(null); }}
        title="Bỏ thay đổi chưa lưu?" description="Bạn có thể ở lại để lưu trước khi chuyển sang mục khác."
        confirmText="Bỏ thay đổi" cancelText="Ở lại" variant="warning" icon="warning"
        onConfirm={() => { pendingSwitch?.(); setPendingSwitch(null); }}
      />
      <ConfirmDialog
        open={leaveOpen} onOpenChange={setLeaveOpen}
        title="Rời quy trình?" description="Các thay đổi chưa lưu sẽ bị mất."
        confirmText="Bỏ thay đổi" cancelText="Ở lại" variant="warning" icon="warning"
        onConfirm={() => router.push("/workflows")}
      />
      <ConfirmDialog
        open={pendingLayoutMode !== null}
        onOpenChange={(open) => {
          if (!open) setPendingLayoutMode(null);
        }}
        onConfirm={() => {
          if (pendingLayoutMode) applyLayoutMode.mutate(pendingLayoutMode);
        }}
        title={pendingLayoutMode === "PARALLEL" ? "Chuyển sang luồng song song?" : "Chuyển sang luồng tuần tự?"}
        description={pendingLayoutMode === "PARALLEL"
          ? "Tất cả bước sẽ được gom vào một khối Tất cả và nhận việc cùng lúc. Người xử lý của từng bước vẫn được giữ nguyên."
          : "Mỗi bước sẽ được tách thành một khối riêng. Người sau chỉ nhận việc khi khối trước đã hoàn tất."}
        confirmText="Chuyển loại luồng"
        cancelText="Giữ nguyên"
        variant="warning"
        icon="warning"
      />

      <ConfirmDialog
        open={pendingDeletion !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeletion(null);
        }}
        onConfirm={() => {
          if (pendingDeletion && !remove.isPending) remove.mutate(pendingDeletion);
        }}
        title={pendingDeletion?.kind === "block" ? "Xóa khối xử lý?" : "Xóa bước xử lý?"}
        description={pendingDeletion?.kind === "block"
          ? `Khối “${pendingDeletion.name}” và toàn bộ bước bên trong sẽ bị xóa.`
          : `Bước “${pendingDeletion?.name || ""}” sẽ bị xóa khỏi quy trình.`}
        confirmText="Xóa"
        cancelText="Hủy bỏ"
        variant="danger"
        icon="trash"
      />

      <ConfirmDialog
        open={activationOpen}
        onOpenChange={setActivationOpen}
        onConfirm={() => { if (activationConfirmed && !problem && !isFetching && allValid && !dirty && !activate.isPending) activate.mutate(); }}
        title="Kích hoạt quy trình?"
        description="Các yêu cầu mới có thể sử dụng quy trình này."
        confirmText="Kích hoạt"
        variant="warning"
        icon="warning"
      />
    </div>
  );
}
