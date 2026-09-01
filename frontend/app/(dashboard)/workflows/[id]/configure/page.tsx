"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CircleUserRound,
  FileCheck2,
  FileText,
  Focus,
  GripVertical,
  Maximize2,
  MoreVertical,
  Plus,
  Redo2,
  Save,
  ShieldCheck,
  Trash2,
  Undo2,
  UserRound,
  UsersRound,
  Workflow,
  ZoomIn,
  ZoomOut,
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
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  WORKFLOW_STEP_UX,
  getWorkflowAssignmentLabel,
  type WorkflowAssignment,
  type WorkflowRuntimeStepType,
} from "@/lib/workflow-runtime-ux";

type Step = {
  id?: number;
  step_name: string;
  step_order?: number;
  step_type: WorkflowRuntimeStepType;
  assignments: WorkflowAssignment[];
  due_in_days?: number;
  description?: string | null;
  is_required?: boolean;
  approver_name?: string;
  approver_email?: string;
  workflow_block_id?: number;
  order_in_block?: number;
  completion_mode?: CompletionMode;
  minimum_required?: number | null;
};
type CompletionMode = "ALL" | "ANY" | "MINIMUM_N";
type FlowLayoutMode = "SEQUENTIAL" | "PARALLEL" | "HYBRID";
type WorkflowBlock = {
  id: number;
  block_order: number;
  name: string;
  completion_mode: CompletionMode;
  minimum_required?: number | null;
  steps: Step[];
};
type Flow = {
  id: number;
  name: string;
  description?: string | null;
  document_type_id?: number | null;
  document_type?: { id?: number; name: string; code?: string | null } | null;
  allow_workflow_override?: boolean;
  is_active: boolean;
  steps: Step[];
  blocks?: WorkflowBlock[];
  created_at?: string;
  updated_at?: string;
};
type WizardStep = 1 | 2 | 3;
type DocumentType = {
  id: number;
  name: string;
  default_workflow_id?: number | null;
  allow_workflow_override?: boolean;
};
type WorkflowMetadata = {
  name: string;
  description: string;
  document_type_id?: number | null;
  allow_workflow_override: boolean;
};
type WorkflowUser = {
  id: number;
  email: string;
  full_name?: string | null;
  avatar_url?: string | null;
  position?: { id: number; name: string; code?: string | null } | null;
};
type WorkflowDepartment = {
  id: number;
  name: string;
  manager?: { full_name?: string | null; email?: string | null } | null;
};
type WorkflowPosition = { id: number; name: string };

const stepTypes: WorkflowRuntimeStepType[] = [
  "APPROVAL",
  "INTERNAL_ELECTRONIC_SIGN",
  "USB_TOKEN_SIGN",
  "EXTERNAL_SIGN",
];
const assignmentTypes = [
  "USER",
  "MANAGER",
  "DEPARTMENT",
  "POSITION",
  "EXTERNAL_PLACEHOLDER",
] as const;
const assignmentLabels = {
  USER: "Người dùng cụ thể",
  MANAGER: "Quản lý trực tiếp",
  DEPARTMENT: "Trưởng phòng ban",
  POSITION: "Chức danh",
  EXTERNAL_PLACEHOLDER: "Người ký bên ngoài",
} as const;
const completionLabels: Record<CompletionMode, string> = {
  ALL: "Tất cả",
  ANY: "Một bất kỳ",
  MINIMUM_N: "Tối thiểu N",
};

function emptyAssignment(type: WorkflowRuntimeStepType): WorkflowAssignment {
  return type === "EXTERNAL_SIGN"
    ? { assignment_type: "EXTERNAL_PLACEHOLDER", quantity: 1 }
    : { assignment_type: "USER" };
}
function validStep(step: Step) {
  const a = step.assignments[0];
  return Boolean(
    step.step_name.trim() &&
    a &&
    (a.assignment_type === "MANAGER" ||
      a.assignment_type === "EXTERNAL_PLACEHOLDER" ||
      a.user_id ||
      a.department_id ||
      a.position_id) &&
    (step.completion_mode !== "MINIMUM_N" ||
      (Number.isInteger(step.minimum_required) &&
        Number(step.minimum_required) >= 1 &&
        Number(step.minimum_required) <= step.assignments.length)),
  );
}
function validBlockPolicy(block: WorkflowBlock) {
  return block.completion_mode !== "MINIMUM_N" || (
    Number.isInteger(block.minimum_required) &&
    Number(block.minimum_required) >= 1 &&
    Number(block.minimum_required) <= block.steps.length
  );
}
function typeTheme(type: WorkflowRuntimeStepType) {
  if (type === "APPROVAL")
    return {
      icon: UserRound,
      box: "border-blue-200 bg-blue-50 text-blue-700",
      line: "bg-blue-500",
    };
  if (type === "INTERNAL_ELECTRONIC_SIGN")
    return {
      icon: FileCheck2,
      box: "border-violet-200 bg-violet-50 text-violet-700",
      line: "bg-violet-500",
    };
  if (type === "USB_TOKEN_SIGN")
    return {
      icon: ShieldCheck,
      box: "border-emerald-200 bg-emerald-50 text-emerald-700",
      line: "bg-emerald-500",
    };
  return {
    icon: UsersRound,
    box: "border-orange-200 bg-orange-50 text-orange-700",
    line: "bg-orange-500",
  };
}

function userInitials(user: WorkflowUser) {
  return (user.full_name || user.email || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function WorkflowUserAvatar({
  user,
  fetchMedia,
}: {
  user: WorkflowUser;
  fetchMedia: (path: string) => Promise<Blob>;
}) {
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => {
    if (!user.avatar_url) return;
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
  }, [fetchMedia, user.avatar_url, user.id]);
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-100 text-xs font-bold text-blue-700">
      {source ? (
        <Image
          src={source}
          alt=""
          width={36}
          height={36}
          unoptimized
          className="h-full w-full object-cover"
        />
      ) : (
        userInitials(user)
      )}
    </span>
  );
}

function WorkflowUserCombobox({
  users,
  value,
  onChange,
  fetchMedia,
}: {
  users: WorkflowUser[];
  value?: number | null;
  onChange: (userId: number) => void;
  fetchMedia: (path: string) => Promise<Blob>;
}) {
  const [open, setOpen] = useState(false);
  const selectedUser = users.find((user) => user.id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Chọn người dùng"
          className="h-auto min-h-12 w-full justify-between px-3 py-2 font-normal"
        >
          {selectedUser ? (
            <span className="flex min-w-0 items-center gap-3 text-left">
              <WorkflowUserAvatar user={selectedUser} fetchMedia={fetchMedia} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-slate-900">
                  {selectedUser.full_name || selectedUser.email}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {selectedUser.email}
                  {selectedUser.position?.name
                    ? ` · ${selectedUser.position.name}`
                    : ""}
                </span>
              </span>
            </span>
          ) : (
            <span className="text-slate-500">Chọn người dùng</span>
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-slate-400" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        portalled={false}
        className="w-[var(--radix-popover-trigger-width)] min-w-[350px] p-0"
      >
        <Command>
          <CommandInput placeholder="Tìm theo tên hoặc email..." />
          <CommandEmpty>Không tìm thấy người dùng phù hợp.</CommandEmpty>
          <CommandGroup className="max-h-72 overflow-y-auto p-1">
            {users.map((user) => (
              <CommandItem
                key={user.id}
                value={`${user.full_name || ""} ${user.email} ${user.position?.name || ""}`}
                onSelect={() => {
                  onChange(user.id);
                  setOpen(false);
                }}
                className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2.5"
              >
                <WorkflowUserAvatar user={user} fetchMedia={fetchMedia} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900">
                    {user.full_name || user.email}
                  </span>
                  <span className="block truncate text-xs text-slate-500">
                    {user.email}
                  </span>
                  <span className="block truncate text-xs text-slate-400">
                    {user.position?.name || "Chưa có chức danh"}
                  </span>
                </span>
                <Check
                  className={cn(
                    "h-4 w-4 shrink-0 text-blue-600",
                    value === user.id ? "opacity-100" : "opacity-0",
                  )}
                />
              </CommandItem>
            ))}
          </CommandGroup>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export default function ConfigureWorkflowPage() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const releaseContextId = Number(searchParams.get("releaseId"));
  const workflowId = Number(id);
  const router = useRouter();
  const { fetchJson, fetchMedia, user } = useAuth();
  const queryClient = useQueryClient();
  const [stage, setStage] = useState<WizardStep>(1);
  const [selected, setSelected] = useState<Step | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<number | null>(null);
  const [blockDraft, setBlockDraft] = useState<WorkflowBlock | null>(null);
  const [metadata, setMetadata] = useState<WorkflowMetadata | null>(null);
  const [layoutPreference, setLayoutPreference] = useState<FlowLayoutMode | null>(null);
  const [insertAt, setInsertAt] = useState<number | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [blockDragIndex, setBlockDragIndex] = useState<number | null>(null);
  const [branchDrag, setBranchDrag] = useState<{ blockId: number; index: number } | null>(null);
  const stepReorderPointer = useRef<{ pointerId: number; from: number } | null>(
    null,
  );
  const [isCanvasPanning, setIsCanvasPanning] = useState(false);
  const [canvasOffset, setCanvasOffset] = useState({ x: 0, y: 0 });
  const canvasElement = useRef<HTMLElement | null>(null);
  const canvasPanStart = useRef<{
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [activationConfirmed, setActivationConfirmed] = useState(false);
  const [activationOpen, setActivationOpen] = useState(false);
  const [pendingLayoutMode, setPendingLayoutMode] = useState<Exclude<FlowLayoutMode, "HYBRID"> | null>(null);
  const [pendingDeletion, setPendingDeletion] = useState<
    | { kind: "step"; id: number; name: string }
    | { kind: "block"; id: number; name: string }
    | null
  >(null);

  const {
    data: flow,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["workflow", workflowId],
    enabled: Number.isInteger(workflowId),
    queryFn: async () => {
      const response: any = await fetchJson(`/workflows/${workflowId}`);
      return (response.workflow || response) as Flow;
    },
  });
  const { data: usersResponse = [] } = useQuery({
    queryKey: ["users"],
    queryFn: () => fetchJson<any>("/users"),
  });
  const { data: departmentsResponse = [] } = useQuery({
    queryKey: ["departments"],
    queryFn: () => fetchJson<any>("/departments"),
  });
  const { data: positionsResponse = [] } = useQuery({
    queryKey: ["positions"],
    queryFn: () => fetchJson<any>("/positions"),
  });
  const { data: documentTypes = [] } = useQuery({
    queryKey: ["document-types"],
    queryFn: () => fetchJson<DocumentType[]>("/document-types"),
  });
  const { data: releaseContext = [] } = useQuery({
    queryKey: ["document-type-releases", flow?.document_type_id, releaseContextId],
    queryFn: () => fetchJson<Array<{ id: number; version_no: number; status: "DRAFT" | "PUBLISHED" | "RETIRED"; lock_version: number; base_workflow_id?: number | null; form_schema_version_id?: number | null; form_workflow_plan_version_id?: number | null }>>(`/document-types/${flow!.document_type_id}/releases`),
    enabled: Number.isInteger(releaseContextId) && releaseContextId > 0 && Boolean(flow?.document_type_id),
  });
  const users = (
    Array.isArray(usersResponse) ? usersResponse : usersResponse?.users || []
  ) as WorkflowUser[];
  const departments = (
    Array.isArray(departmentsResponse)
      ? departmentsResponse
      : departmentsResponse?.departments || []
  ) as WorkflowDepartment[];
  const positions = (
    Array.isArray(positionsResponse)
      ? positionsResponse
      : positionsResponse?.positions || []
  ) as WorkflowPosition[];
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
  const workflowCompletionSummary = {
    SEQUENTIAL: "Lần lượt hoàn thành từng khối",
    PARALLEL: "Tất cả bước hoàn tất",
    HYBRID: "Theo chính sách của từng khối",
  }[flowLayoutMode];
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
  const dirty = Boolean(metadata || selected || blockDraft);
  const code = `WF-${String(workflowId).padStart(4, "0")}`;
  const minimapViewport = useMemo(() => {
    const width = Math.min(82, Math.max(30, 56 / zoom));
    const height = Math.min(76, Math.max(30, 48 / zoom));
    return {
      width,
      height,
      left: Math.min(
        100 - width,
        Math.max(0, (100 - width) / 2 - canvasOffset.x / 18),
      ),
      top: Math.min(
        100 - height,
        Math.max(0, (100 - height) / 2 - canvasOffset.y / 12),
      ),
    };
  }, [canvasOffset.x, canvasOffset.y, zoom]);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["workflow", workflowId] });
    await queryClient.invalidateQueries({ queryKey: ["workflows"] });
  };
  const saveMetadata = useMutation({
    mutationFn: () =>
      fetchJson(`/workflows/${workflowId}`, {
        method: "PUT",
        body: JSON.stringify({
          name: meta.name.trim(),
          description: meta.description.trim(),
          document_type_id: meta.document_type_id ?? null,
          allow_workflow_override: meta.allow_workflow_override,
        }),
      }),
    onSuccess: async () => {
      setMetadata(null);
      await refresh();
      toast.success("Đã lưu bản nháp");
    },
    onError: (e: any) => toast.error(e?.message || "Không thể lưu thông tin"),
  });
  const applyLayoutMode = useMutation({
    mutationFn: (mode: Exclude<FlowLayoutMode, "HYBRID">) =>
      fetchJson<any>(`/workflows/${workflowId}/layout-mode`, {
        method: "POST",
        body: JSON.stringify({ mode }),
      }),
    onSuccess: async (result: any, mode) => {
      const workflow = result?.workflow || result;
      if (workflow?.id) {
        queryClient.setQueryData(["workflow", workflowId], workflow);
      }
      setSelected(null);
      setSelectedBlockId(null);
      setBlockDraft(null);
      setLayoutPreference((workflow?.steps?.length || 0) <= 1 ? mode : null);
      await refresh();
      toast.success("Đã cập nhật cách vận hành của luồng");
    },
    onError: (error: any) =>
      toast.error(error?.message || "Không thể đổi cách vận hành của luồng"),
  });

  function chooseLayoutMode(mode: FlowLayoutMode) {
    if (mode === flowLayoutMode) return;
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
  const saveStep = useMutation({
    mutationFn: () => {
      if (!selected || !validStep(selected))
        throw new Error("Nhập tên bước và người xử lý hợp lệ.");
      return fetchJson(
        selected.id
          ? `/workflows/steps/${selected.id}`
          : `/workflows/${workflowId}/steps`,
        {
          method: selected.id ? "PUT" : "POST",
          body: JSON.stringify({
            step_name: selected.step_name.trim(),
            step_type: selected.step_type,
            assignments: selected.assignments,
            due_in_days: Number(selected.due_in_days || 3),
            description: selected.description || "",
            is_required: selected.is_required !== false,
            workflow_block_id: selected.workflow_block_id,
            order_in_block: selected.order_in_block,
            completion_mode: selected.completion_mode || "ALL",
            minimum_required:
              selected.completion_mode === "MINIMUM_N"
                ? selected.minimum_required
                : null,
          }),
        },
      );
    },
    onSuccess: async (result: any) => {
      const created = result?.step || result;
      if (!selected?.id && insertAt !== null && created?.id) {
        const next = [...steps];
        next.splice(insertAt, 0, created);
        await reorder(next);
      }
      setSelected(null);
      setInsertAt(null);
      await refresh();
      toast.success("Đã lưu bước");
    },
    onError: (e: any) => toast.error(e?.message || "Không thể lưu bước"),
  });
  const activate = useMutation({
    mutationFn: () =>
      fetchJson(`/workflows/${workflowId}`, {
        method: "PUT",
        body: JSON.stringify({ is_active: true }),
      }),
    onSuccess: async () => {
      await refresh();
      toast.success("Đã kích hoạt quy trình");
      router.push("/workflows");
    },
    onError: (e: any) => toast.error(e?.message || "Không thể kích hoạt"),
  });
  const createBlock = useMutation({
    mutationFn: () =>
      fetchJson(`/workflows/${workflowId}/blocks`, {
        method: "POST",
        body: JSON.stringify({
          name: `Khối ${blocks.length + 1}`,
          completion_mode: "ALL",
        }),
      }),
    onSuccess: async (result: any) => {
      const block = result?.block || result;
      setSelected(null);
      setSelectedBlockId(block.id);
      await refresh();
      toast.success("Đã thêm khối xử lý");
    },
    onError: (error: any) =>
      toast.error(error?.message || "Không thể thêm khối"),
  });
  const saveBlock = useMutation({
    mutationFn: (block: WorkflowBlock) => {
      if (!validBlockPolicy(block)) throw new Error("Số nhánh tối thiểu phải nằm trong số nhánh của khối.");
      return fetchJson(`/workflows/blocks/${block.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: block.name,
          completion_mode: block.completion_mode,
          minimum_required:
            block.completion_mode === "MINIMUM_N"
              ? block.minimum_required
              : null,
        }),
      });
    },
    onSuccess: async () => {
      setBlockDraft(null);
      await refresh();
      toast.success("Đã lưu chính sách khối");
    },
    onError: (error: any) =>
      toast.error(error?.message || "Không thể lưu khối"),
  });

  async function reorder(next: Step[]) {
    await fetchJson(`/workflows/${workflowId}/steps/reorder`, {
      method: "POST",
      body: JSON.stringify({
        steps: next.map((step, index) => ({
          id: step.id,
          step_order: index + 1,
        })),
      }),
    });
  }
  async function move(from: number, to: number) {
    if (from === to || to < 0 || to >= steps.length) return;
    const next = [...steps];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    try {
      await reorder(next);
      await refresh();
    } catch (e: any) {
      toast.error(e?.message || "Không thể đổi thứ tự");
    }
  }
  async function moveBlock(from: number, to: number) {
    if (from === to || to < 0 || to >= blocks.length) return;
    const next = [...blocks];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    try {
      await fetchJson(`/workflows/${workflowId}/blocks/reorder`, {
        method: "POST",
        body: JSON.stringify({
          blocks: next.map((block, index) => ({
            id: block.id,
            block_order: index + 1,
          })),
        }),
      });
      await refresh();
    } catch (error: any) {
      toast.error(error?.message || "Không thể đổi thứ tự khối");
    } finally {
      setBlockDragIndex(null);
    }
  }
  async function moveStepInBlock(block: WorkflowBlock, from: number, to: number) {
    if (from === to || to < 0 || to >= block.steps.length) return;
    const next = [...block.steps];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    try {
      await fetchJson(`/workflows/${workflowId}/blocks/${block.id}/steps/reorder`, {
        method: "POST",
        body: JSON.stringify({
          steps: next.map((step, index) => ({
            id: step.id,
            order_in_block: index + 1,
          })),
        }),
      });
      await refresh();
    } catch (error: any) {
      toast.error(error?.message || "Không thể đổi thứ tự nhánh");
    } finally {
      setBranchDrag(null);
    }
  }
  function resetStepReorder() {
    stepReorderPointer.current = null;
    setDragIndex(null);
    setDropIndex(null);
  }
  function startStepReorder(event: PointerEvent<SVGSVGElement>, index: number) {
    event.preventDefault();
    event.stopPropagation();
    stepReorderPointer.current = { pointerId: event.pointerId, from: index };
    setDragIndex(index);
    setDropIndex(index);
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function updateStepReorder(event: PointerEvent<SVGSVGElement>) {
    const active = stepReorderPointer.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-step-index]");
    if (target) setDropIndex(Number(target.dataset.stepIndex));
  }
  function finishStepReorder(event: PointerEvent<SVGSVGElement>) {
    const active = stepReorderPointer.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-step-index]");
    const to = target ? Number(target.dataset.stepIndex) : dropIndex;
    if (Number.isInteger(to) && to !== active.from)
      void move(active.from, to as number);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    resetStepReorder();
  }
  function addStep(
    type: WorkflowRuntimeStepType,
    at = steps.length,
    blockId?: number,
  ) {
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
  }
  async function removeStep(stepId: number) {
    await fetchJson(`/workflows/steps/${stepId}`, { method: "DELETE" });
    setSelected(null);
    await refresh();
  }
  async function removeBlock(blockId: number) {
    await fetchJson(`/workflows/blocks/${blockId}`, {
      method: "DELETE",
    });
    setSelectedBlockId(null);
    setBlockDraft(null);
    await refresh();
  }
  function setAssignment(assignment: WorkflowAssignment) {
    if (selected) setSelected({ ...selected, assignments: [assignment] });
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
    if (metadata) await saveMetadata.mutateAsync();
    if (selected) await saveStep.mutateAsync();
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
      setStage(3);
    } catch {
      // Keep the user in the editor when pending changes cannot be saved.
    }
  }
  function canOpenStage(nextStage: WizardStep) {
    if (nextStage <= stage) return true;
    if (nextStage === 2) return Boolean(meta.name.trim());
    return allValid;
  }
  async function continueToNextStage() {
    if (stage === 1) {
      saveMetadata.mutate(undefined, { onSuccess: () => setStage(2) });
      return;
    }
    await openPreview();
  }
  function startCanvasPan(event: PointerEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (target.closest('button, input, textarea, [role="combobox"]')) return;
    canvasPanStart.current = {
      x: event.clientX,
      y: event.clientY,
      offsetX: canvasOffset.x,
      offsetY: canvasOffset.y,
    };
    setIsCanvasPanning(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveCanvasPan(event: PointerEvent<HTMLElement>) {
    const start = canvasPanStart.current;
    if (!start) return;
    setCanvasOffset({
      x: start.offsetX + event.clientX - start.x,
      y: start.offsetY + event.clientY - start.y,
    });
  }
  function stopCanvasPan(event: PointerEvent<HTMLElement>) {
    canvasPanStart.current = null;
    setIsCanvasPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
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
  useEffect(() => {
    if (stage !== 2 || !canvasElement.current) return;
    const canvas = canvasElement.current;
    const handleWheel = (event: globalThis.WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.ctrlKey) {
        setZoom((current) =>
          Math.min(1.5, Math.max(0.5, current - event.deltaY * 0.0015)),
        );
        return;
      }
      setCanvasOffset((current) => ({
        x: current.x - event.deltaX,
        y: current.y - event.deltaY,
      }));
    };
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, [stage]);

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
      <header className="sticky top-0 z-40 flex min-h-[78px] items-center justify-between gap-4 border-b bg-white px-5 shadow-sm">
        <div className="flex min-w-0 items-center gap-4">
          <Button variant="ghost" onClick={() => router.push("/workflows")}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Quay lại
          </Button>
          <span className="text-slate-300">◆</span>
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h1 className="truncate text-lg font-semibold">{flow.name}</h1>
              <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
                {flow.is_active ? "Đang hoạt động" : "Bản nháp"}
              </span>
            </div>
            <p className="text-xs text-slate-500">Mã: {code}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" disabled aria-label="Hoàn tác">
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" disabled aria-label="Làm lại">
            <Redo2 className="h-4 w-4" />
          </Button>
          <span className="mx-1 h-8 w-px bg-slate-200" />
          <Button
            variant="outline"
            onClick={() => void openPreview()}
            disabled={saveMetadata.isPending || saveStep.isPending}
          >
            <Focus className="mr-2 h-4 w-4" />
            Xem trước
          </Button>
          <Button
            variant="outline"
            onClick={() => void saveDraft()}
            disabled={saveMetadata.isPending || saveStep.isPending}
          >
            <Save className="mr-2 h-4 w-4" />
            Lưu nháp
          </Button>
          {stage === 3 ? (
            <Button
              onClick={() => setActivationOpen(true)}
              disabled={!allValid || activate.isPending}
            >
              Kích hoạt
            </Button>
          ) : (
            <Button
              onClick={() => void continueToNextStage()}
              disabled={
                stage === 1
                  ? !meta.name.trim() || saveMetadata.isPending
                  : !allValid || saveStep.isPending
              }
            >
              Tiếp tục <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          )}
          <Button variant="ghost" size="icon">
            <MoreVertical className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <nav className="grid h-[78px] grid-cols-3 items-center border-b bg-white px-[18%]">
        {(
          [
            { n: 1, label: "Thông tin" },
            { n: 2, label: "Thiết kế luồng" },
            { n: 3, label: "Áp dụng & kích hoạt" },
          ] as const
        ).map((item, index) => {
          const enabled = canOpenStage(item.n);
          return (
            <button
              key={item.n}
              type="button"
              disabled={!enabled}
              aria-current={stage === item.n ? "step" : undefined}
              onClick={() => setStage(item.n)}
              className={`group flex items-center ${enabled ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full border text-sm ${stage === item.n ? "border-blue-600 bg-blue-600 text-white" : stage > item.n ? "border-blue-600 text-blue-600" : "border-slate-300 text-slate-500"}`}
              >
                {stage > item.n ? <Check className="h-4 w-4" /> : item.n}
              </span>
              <span
                className={`ml-3 text-sm font-medium ${stage === item.n ? "text-blue-600" : "text-slate-500"}`}
              >
                {item.label}
              </span>
              {index < 2 && <span className="mx-6 h-px flex-1 bg-slate-200" />}
            </button>
          );
        })}
      </nav>

      {Number.isInteger(releaseContextId) && releaseContextId > 0 && flow.document_type_id ? <details className="border-b bg-slate-50" open><summary className="cursor-pointer px-6 py-3 text-sm font-semibold text-blue-800">Form Workflow Plan · Release context #{releaseContextId}</summary><div className="mx-auto max-w-[1600px] p-5"><FormWorkflowPlanEditor documentTypeId={flow.document_type_id} releases={releaseContext.filter((release) => release.id === releaseContextId)} /></div></details> : null}

      {stage === 1 && (
        <div className="grid flex-1 gap-5 bg-slate-50/50 p-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section className="rounded-xl border bg-white p-6">
            <h2 className="font-semibold">Thông tin chung</h2>
            <p className="mt-1 text-sm text-slate-500">
              Cung cấp thông tin cơ bản để mô tả và quản lý quy trình.
            </p>
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="name">
                  Tên quy trình <b className="text-red-500">*</b>
                </Label>
                <div className="relative">
                  <Input
                    id="name"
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
                <Label>Mã quy trình</Label>
                <Input value={code} disabled />
                <p className="text-xs text-slate-500">
                  Mã ổn định để tra cứu và tích hợp.
                </p>
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="description">Mô tả quy trình</Label>
                <Textarea
                  id="description"
                  rows={4}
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
                      description: "Tất cả bước nhận việc cùng lúc; xong khi tất cả bước hoàn tất.",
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
                        disabled={applyLayoutMode.isPending}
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
              <div className="space-y-2">
                <Label>Loại tài liệu áp dụng</Label>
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
                  <SelectTrigger>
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
              <div className="space-y-2">
                <Label>Đơn vị sở hữu</Label>
                <Input value="Đơn vị hiện tại" disabled />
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
                    Người tạo yêu cầu được chỉnh bản snapshot của workflow;
                    template gốc không bị thay đổi. Tùy chọn này chỉ áp dụng khi
                    đã chọn loại tài liệu.
                  </span>
                </span>
              </label>
              <div className="space-y-2">
                <Label>Nhãn / Danh mục</Label>
                <Input
                  placeholder="Phê duyệt, hợp đồng, kinh doanh…"
                  disabled
                />
              </div>
              <div className="space-y-2">
                <Label>Ghi chú</Label>
                <Input placeholder="Thông tin bổ sung (nếu có)" disabled />
              </div>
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
                ["Người tạo", user?.full_name || user?.email || "—"],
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
                <div key={label} className="flex justify-between gap-4 py-4">
                  <span className="text-slate-500">{label}</span>
                  <b className="text-right font-medium">{value}</b>
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-700">
              Bạn có thể chỉnh sửa thông tin này trước khi kích hoạt quy trình.
            </div>
          </aside>
        </div>
      )}

      {stage === 2 && (
        <div className="grid min-h-0 flex-1 lg:grid-cols-[260px_minmax(0,1fr)_390px]">
          <aside className="border-r bg-white p-5">
            <h2 className="text-lg font-semibold">Thêm bước</h2>
            <p className="mt-1 text-xs text-slate-500">
              Kéo thả hoặc bấm để thêm vào canvas
            </p>
            <div className="mt-5 space-y-3">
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
                    className="flex w-full items-center gap-3 rounded-lg border p-3 text-left transition hover:border-blue-300 hover:shadow-sm"
                  >
                    <span className={`rounded-lg border p-2 ${theme.box}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <span>
                      <b className="block text-sm">
                        {WORKFLOW_STEP_UX[type].label}
                      </b>
                      <small className="text-[10px] text-slate-500">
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
              onClick={() => createBlock.mutate()}
              disabled={createBlock.isPending}
            >
              <Plus className="mr-2 h-4 w-4" />
              Thêm khối song song
            </Button>
            <div className="mt-10 rounded-lg border border-blue-100 bg-blue-50/60 p-4 text-xs leading-6 text-slate-600">
              <b className="text-blue-700">💡 Cách thiết kế</b>
              <br />
              Chọn một khối rồi thêm nhiều bước để chạy song song. Các khối vẫn
              chạy lần lượt từ trái sang phải.
            </div>
          </aside>
          <main
            ref={canvasElement}
            aria-label="Canvas quy trình"
            onPointerDown={startCanvasPan}
            onPointerMove={moveCanvasPan}
            onPointerUp={stopCanvasPan}
            onPointerCancel={stopCanvasPan}
            className={`relative min-h-[590px] touch-none overflow-hidden bg-slate-50 ${isCanvasPanning ? "cursor-grabbing select-none" : "cursor-grab"}`}
            style={{
              backgroundImage: "radial-gradient(#cbd5e1 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
          >
            <div
              className="flex min-h-full min-w-full w-max items-center justify-center px-10 py-10"
              style={{
                transform: `translate3d(${canvasOffset.x}px, ${canvasOffset.y}px, 0) scale(${zoom})`,
                transformOrigin: "center center",
              }}
            >
              {blocks.map((block, blockIndex) => (
                <div key={block.id} className="flex items-center">
                  <section
                    draggable
                    onDragStart={(event) => {
                      event.stopPropagation();
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("application/x-workflow-block", String(blockIndex));
                      setBlockDragIndex(blockIndex);
                    }}
                    onDragOver={(event) => {
                      if (blockDragIndex === null) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                    }}
                    onDrop={(event) => {
                      const raw = event.dataTransfer.getData("application/x-workflow-block");
                      if (!raw) return;
                      event.preventDefault();
                      event.stopPropagation();
                      void moveBlock(Number(raw), blockIndex);
                    }}
                    onDragEnd={() => setBlockDragIndex(null)}
                    className={`min-w-[210px] rounded-xl border-2 bg-white/90 p-3 shadow-sm transition ${blockDragIndex === blockIndex ? "scale-95 opacity-60" : ""} ${selectedBlockId === block.id ? "border-blue-500 ring-2 ring-blue-100" : "border-slate-200"}`}
                  >
                    <button
                      type="button"
                      aria-label={`Chọn khối ${block.name}`}
                      onClick={() => {
                        setSelected(null);
                        setSelectedBlockId(block.id);
                        setBlockDraft(block);
                      }}
                      className="w-full rounded-lg bg-slate-50 px-3 py-2 text-left hover:bg-slate-100"
                    >
                      <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Khối {blockIndex + 1}
                      </span>
                      <span className="mt-1 block text-sm font-semibold text-slate-800">
                        {block.name}
                      </span>
                      <span className="mt-1 block text-[11px] text-blue-700">
                        {completionLabels[block.completion_mode]}
                        {block.completion_mode === "MINIMUM_N"
                          ? ` (${block.minimum_required})`
                          : ""}
                      </span>
                    </button>
                    <div className="mt-3 space-y-2">
                      {block.steps.map((step, stepIndex) => {
                        const theme = typeTheme(step.step_type);
                        const Icon = theme.icon;
                        return (
                          <button
                            key={step.id}
                            type="button"
                            data-block-id={block.id}
                            data-branch-index={stepIndex}
                            draggable
                            onDragStart={(event) => {
                              event.stopPropagation();
                              event.dataTransfer.effectAllowed = "move";
                              event.dataTransfer.setData("application/x-workflow-branch", String(stepIndex));
                              setBranchDrag({ blockId: block.id, index: stepIndex });
                            }}
                            onDragOver={(event) => {
                              if (branchDrag?.blockId !== block.id) return;
                              event.preventDefault();
                              event.stopPropagation();
                              event.dataTransfer.dropEffect = "move";
                            }}
                            onDrop={(event) => {
                              const raw = event.dataTransfer.getData("application/x-workflow-branch");
                              if (!raw) return;
                              event.preventDefault();
                              event.stopPropagation();
                              void moveStepInBlock(block, Number(raw), stepIndex);
                            }}
                            onDragEnd={(event) => {
                              event.stopPropagation();
                              setBranchDrag(null);
                            }}
                            onClick={() => {
                              setSelectedBlockId(block.id);
                              setBlockDraft(null);
                              setSelected(step);
                            }}
                            className={`w-full rounded-lg border bg-white p-3 text-left transition hover:shadow-md ${branchDrag?.blockId === block.id && branchDrag.index === stepIndex ? "scale-95 opacity-60" : ""} ${selected?.id === step.id ? "ring-2 ring-blue-500" : ""}`}
                          >
                            <span className="flex items-center gap-2">
                              <span
                                className={`rounded-md border p-1.5 ${theme.box}`}
                              >
                                <Icon className="h-4 w-4" />
                              </span>
                              <span className="min-w-0">
                                <b className="block truncate text-xs">
                                  {step.step_name}
                                </b>
                                <small className="block truncate text-[10px] text-slate-500">
                                  {getWorkflowAssignmentLabel(step)}
                                </small>
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        addStep("APPROVAL", steps.length, block.id)
                      }
                      className="mt-3 flex w-full items-center justify-center rounded-lg border border-dashed p-2 text-xs text-slate-600 hover:border-blue-500 hover:text-blue-700"
                    >
                      <Plus className="mr-1 h-3.5 w-3.5" /> Thêm nhánh song song
                    </button>
                  </section>
                  {blockIndex < blocks.length - 1 && (
                    <div className="flex items-center">
                      <span className="h-px w-8 bg-slate-400" />
                      <ChevronRight className="-ml-1 h-4 w-4 text-slate-500" />
                    </div>
                  )}
                </div>
              ))}
              {false &&
                steps.map((step, index) => {
                  const theme = typeTheme(step.step_type);
                  const Icon = theme.icon;
                  return (
                    <div key={step.id} className="flex items-center">
                      <button
                        data-step-index={index}
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData(
                            "text/plain",
                            String(index),
                          );
                          setDragIndex(index);
                          setDropIndex(index);
                        }}
                        onDragEnter={() => setDropIndex(index)}
                        onDragOver={(event) => {
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          setDropIndex(index);
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          const from =
                            dragIndex ??
                            Number(event.dataTransfer.getData("text/plain"));
                          if (Number.isInteger(from) && from !== index)
                            void move(from, index);
                          resetStepReorder();
                        }}
                        onDragEnd={resetStepReorder}
                        onKeyDown={(event) => {
                          if (
                            event.altKey &&
                            event.key === "ArrowLeft" &&
                            index > 0
                          ) {
                            event.preventDefault();
                            void move(index, index - 1);
                          }
                          if (
                            event.altKey &&
                            event.key === "ArrowRight" &&
                            index < steps.length - 1
                          ) {
                            event.preventDefault();
                            void move(index, index + 1);
                          }
                        }}
                        onClick={() => setSelected(step)}
                        className={`relative w-[170px] cursor-pointer rounded-lg border bg-white p-4 text-left shadow-sm transition hover:shadow-md ${selected?.id === step.id ? "ring-2 ring-blue-500" : ""} ${dragIndex === index ? "scale-95 opacity-50" : ""} ${dropIndex === index && dragIndex !== null && dragIndex !== index ? "ring-2 ring-indigo-500 ring-offset-4" : ""}`}
                      >
                        <div className="flex items-start gap-2">
                          <span
                            className={`rounded-md border p-1.5 ${theme.box}`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <b className="text-sm">{index + 1}</b>
                          <GripVertical
                            aria-label={`Kéo để đổi thứ tự bước ${index + 1}`}
                            onPointerDown={(event) =>
                              startStepReorder(event, index)
                            }
                            onPointerMove={updateStepReorder}
                            onPointerUp={finishStepReorder}
                            onPointerCancel={(event) => {
                              if (
                                event.currentTarget.hasPointerCapture(
                                  event.pointerId,
                                )
                              )
                                event.currentTarget.releasePointerCapture(
                                  event.pointerId,
                                );
                              resetStepReorder();
                            }}
                            className="ml-auto h-6 w-6 cursor-grab touch-none rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 active:cursor-grabbing"
                          />
                        </div>
                        <p className="mt-3 line-clamp-2 text-sm font-semibold">
                          {step.step_name}
                        </p>
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {getWorkflowAssignmentLabel(step)}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          SLA: {step.due_in_days || 3} ngày
                        </p>
                        <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-emerald-300 bg-white p-0.5 text-emerald-600">
                          <Check className="h-3 w-3" />
                        </span>
                      </button>
                      <div className="flex items-center">
                        <span className="h-px w-6 bg-slate-400" />
                        <button
                          onClick={() => addStep("APPROVAL", index + 1)}
                          className="flex h-6 w-6 items-center justify-center rounded-full border bg-white text-slate-500 hover:border-blue-500 hover:text-blue-600"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <span className="h-px w-6 bg-slate-400" />
                        <ChevronRight className="-ml-2 h-4 w-4 text-slate-500" />
                      </div>
                    </div>
                  );
                })}
              <button
                onClick={() => addStep("APPROVAL")}
                className="hidden h-[76px] w-[76px] items-center justify-center rounded-lg border border-dashed border-slate-400 bg-white/70 hover:border-blue-500"
              >
                <Plus className="h-6 w-6" />
              </button>
            </div>
            <div className="absolute bottom-5 left-5 z-10 flex items-center rounded-lg border bg-white p-1 shadow-sm">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setZoom(Math.max(0.5, zoom - 0.1))}
              >
                <ZoomOut className="h-4 w-4" />
              </Button>
              <span className="w-14 text-center text-xs">
                {Math.round(zoom * 100)}%
              </span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setZoom(Math.min(1.5, zoom + 0.1))}
              >
                <ZoomIn className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  setZoom(1);
                  setCanvasOffset({ x: 0, y: 0 });
                }}
              >
                <Maximize2 className="h-4 w-4" />
              </Button>
            </div>
            <button
              type="button"
              aria-label="Đưa canvas về trung tâm"
              title="Bấm để đưa canvas về trung tâm"
              onClick={() => {
                setZoom(1);
                setCanvasOffset({ x: 0, y: 0 });
              }}
              className="absolute bottom-5 right-5 z-10 hidden h-28 w-56 overflow-hidden rounded-lg border bg-white/95 p-3 text-left shadow-md md:block"
            >
              <span className="absolute left-3 top-2 text-[10px] font-medium uppercase tracking-wide text-slate-500">
                Vị trí trên canvas
              </span>
              <span
                className="absolute inset-x-3 bottom-3 top-8 rounded border bg-slate-50"
                style={{
                  backgroundImage:
                    "radial-gradient(#cbd5e1 1px, transparent 1px)",
                  backgroundSize: "10px 10px",
                }}
              >
                <span className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 gap-1">
                  {steps.map((step) => (
                    <span
                      key={step.id}
                      className={`h-3 w-4 rounded-sm border ${typeTheme(step.step_type).box}`}
                    />
                  ))}
                </span>
                <span
                  className="absolute rounded border-2 border-blue-500 bg-blue-200/25 shadow-[0_0_0_1px_rgba(255,255,255,.8)_inset]"
                  style={{
                    left: `${minimapViewport.left}%`,
                    top: `${minimapViewport.top}%`,
                    width: `${minimapViewport.width}%`,
                    height: `${minimapViewport.height}%`,
                  }}
                >
                  <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-medium text-white">
                    Bạn đang ở đây
                  </span>
                </span>
              </span>
            </button>
            <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full border bg-white/90 px-3 py-1 text-[11px] text-slate-500 shadow-sm">
              Kéo khối để đổi thứ tự · Kéo nền để di chuyển · Ctrl + lăn để thu
              phóng
            </div>
          </main>
          <aside className="border-l bg-white p-5">
            {selected ? (
              <div>
                <div className="flex items-center justify-between border-b pb-4">
                  <h2 className="font-semibold">Thuộc tính bước</h2>
                  <button
                    onClick={() => setSelected(null)}
                    className="text-slate-400"
                  >
                    ×
                  </button>
                </div>
                <div className="mt-5 flex items-center gap-3">
                  <span
                    className={`rounded-lg border p-3 ${typeTheme(selected.step_type).box}`}
                  >
                    <CircleUserRound className="h-5 w-5" />
                  </span>
                  <div>
                    <b className="text-sm">
                      Bước {steps.findIndex((s) => s.id === selected.id) + 1}:{" "}
                      {selected.step_name}
                    </b>
                    <p className="text-xs text-slate-500">
                      {WORKFLOW_STEP_UX[selected.step_type].label}
                    </p>
                  </div>
                </div>
                <div className="mt-6 space-y-5">
                  <div className="space-y-2">
                    <Label>Tên bước *</Label>
                    <Input
                      maxLength={100}
                      value={selected.step_name}
                      onChange={(e) =>
                        setSelected({ ...selected, step_name: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Loại bước</Label>
                    <Select
                      value={selected.step_type}
                      onValueChange={(value) => {
                        const type = value as WorkflowRuntimeStepType;
                        setSelected({
                          ...selected,
                          step_type: type,
                          assignments: [emptyAssignment(type)],
                        });
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {stepTypes.map((type) => (
                          <SelectItem key={type} value={type}>
                            {WORKFLOW_STEP_UX[type].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs leading-5 text-slate-500">
                      Loại bước quyết định hành động trên trình ký. Chọn người
                      chỉ thay đổi người thực hiện; muốn ký lên tài liệu hãy
                      chọn Ký điện tử, USB Token hoặc Ký ngoài hệ thống.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label>Khối xử lý</Label>
                    <Select
                      value={
                        selected.workflow_block_id
                          ? String(selected.workflow_block_id)
                          : "new"
                      }
                      onValueChange={(value) =>
                        setSelected({
                          ...selected,
                          workflow_block_id:
                            value === "new" ? undefined : Number(value),
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {!selected.id && (
                          <SelectItem value="new">
                            Tạo khối tuần tự mới
                          </SelectItem>
                        )}
                        {blocks.map((block, index) => (
                          <SelectItem key={block.id} value={String(block.id)}>
                            Khối {index + 1}: {block.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Hoàn tất bước khi</Label>
                    <Select
                      value={selected.completion_mode || "ALL"}
                      onValueChange={(value) =>
                        setSelected({
                          ...selected,
                          completion_mode: value as CompletionMode,
                          minimum_required:
                            value === "MINIMUM_N"
                              ? selected.minimum_required || 1
                              : null,
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">
                          Tất cả người được gán
                        </SelectItem>
                        <SelectItem value="ANY">Một người bất kỳ</SelectItem>
                        <SelectItem value="MINIMUM_N">
                          Tối thiểu N người
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    {selected.completion_mode === "MINIMUM_N" && (
                       <Input
                         type="number"
                        min={1}
                        value={selected.minimum_required || 1}
                        onChange={(event) =>
                          setSelected({
                            ...selected,
                            minimum_required: Number(event.target.value),
                          })
                        }
                        aria-label="Số người tối thiểu"
                      />
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>Người/Phòng ban/Chức vụ xử lý *</Label>
                    <Select
                      value={selected.assignments[0]?.assignment_type}
                      onValueChange={(value) =>
                        setAssignment({
                          assignment_type:
                            value as WorkflowAssignment["assignment_type"],
                          quantity:
                            value === "EXTERNAL_PLACEHOLDER" ? 1 : undefined,
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {assignmentTypes.map((type) => (
                          <SelectItem key={type} value={type}>
                            {assignmentLabels[type]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {selected.assignments[0]?.assignment_type === "USER" && (
                      <WorkflowUserCombobox
                        users={users}
                        value={selected.assignments[0].user_id}
                        onChange={(userId) =>
                          setAssignment({
                            assignment_type: "USER",
                            user_id: userId,
                          })
                        }
                        fetchMedia={fetchMedia}
                      />
                    )}
                    {selected.assignments[0]?.assignment_type ===
                      "DEPARTMENT" && (
                      <Select
                        value={String(
                          selected.assignments[0].department_id || "",
                        )}
                        onValueChange={(value) =>
                          setAssignment({
                            assignment_type: "DEPARTMENT",
                            department_id: Number(value),
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Chọn phòng ban" />
                        </SelectTrigger>
                        <SelectContent>
                          {departments.map((x: any) => (
                            <SelectItem key={x.id} value={String(x.id)}>
                              {x.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    {selected.assignments[0]?.assignment_type ===
                      "POSITION" && (
                      <Select
                        value={String(
                          selected.assignments[0].position_id || "",
                        )}
                        onValueChange={(value) =>
                          setAssignment({
                            assignment_type: "POSITION",
                            position_id: Number(value),
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Chọn chức danh" />
                        </SelectTrigger>
                        <SelectContent>
                          {positions.map((x: any) => (
                            <SelectItem key={x.id} value={String(x.id)}>
                              {x.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>SLA (ngày)</Label>
                    <Input
                      type="number"
                      min="1"
                      value={selected.due_in_days || 3}
                      onChange={(e) =>
                        setSelected({
                          ...selected,
                          due_in_days: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Mô tả</Label>
                    <Textarea
                      rows={3}
                      maxLength={255}
                      value={selected.description || ""}
                      onChange={(e) =>
                        setSelected({
                          ...selected,
                          description: e.target.value,
                        })
                      }
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selected.is_required !== false}
                      onChange={(e) =>
                        setSelected({
                          ...selected,
                          is_required: e.target.checked,
                        })
                      }
                    />
                    Bước bắt buộc
                  </label>
                  <Button
                    className="w-full"
                    onClick={() => saveStep.mutate()}
                    disabled={saveStep.isPending}
                  >
                    Lưu bước
                  </Button>
                  {selected.id && (
                    <Button
                      variant="ghost"
                      className="w-full justify-start text-red-600"
                      onClick={() => setPendingDeletion({
                        kind: "step",
                        id: selected.id!,
                        name: selected.step_name,
                      })}
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Xóa bước
                    </Button>
                  )}
                </div>
              </div>
            ) : selectedBlock ? (
              <div>
                <div className="flex items-center justify-between border-b pb-4">
                  <div>
                    <h2 className="font-semibold">Thuộc tính khối</h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {selectedBlock.steps.length} bước chạy song song
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setSelectedBlockId(null);
                      setBlockDraft(null);
                    }}
                    className="text-slate-400"
                    aria-label="Đóng thuộc tính khối"
                  >
                    ×
                  </button>
                </div>
                <div className="mt-6 space-y-5">
                  <div className="space-y-2">
                    <Label>Tên khối</Label>
                    <Input
                      value={selectedBlock.name}
                      onChange={(event) =>
                        setBlockDraft({
                          ...selectedBlock,
                          name: event.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Hoàn tất khối khi</Label>
                    <Select
                      value={selectedBlock.completion_mode}
                      onValueChange={(value) =>
                        setBlockDraft({
                          ...selectedBlock,
                          completion_mode: value as CompletionMode,
                          minimum_required:
                            value === "MINIMUM_N"
                              ? selectedBlock.minimum_required || 1
                              : null,
                        })
                      }
                    >
                      <SelectTrigger aria-label="Chính sách hoàn tất khối">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">
                          Tất cả nhánh hoàn tất
                        </SelectItem>
                        <SelectItem value="ANY">
                          Một nhánh bất kỳ hoàn tất
                        </SelectItem>
                        <SelectItem value="MINIMUM_N">
                          Tối thiểu N nhánh hoàn tất
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {selectedBlock.completion_mode === "MINIMUM_N" && (
                    <div className="space-y-2">
                      <Label>Số nhánh tối thiểu</Label>
                      <Input
                        type="number"
                        aria-label="Số nhánh tối thiểu"
                        min={1}
                        max={Math.max(1, selectedBlock.steps.length)}
                        value={selectedBlock.minimum_required || 1}
                        onChange={(event) =>
                          setBlockDraft({
                            ...selectedBlock,
                            minimum_required: Number(event.target.value),
                          })
                        }
                      />
                    </div>
                  )}
                  {selectedBlock.completion_mode !== "ALL" && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                      Khi đủ điều kiện, các nhánh chưa hoàn tất sẽ dừng và
                      chuyển sang Bỏ qua.
                    </p>
                  )}
                  <Button
                    className="w-full"
                    onClick={() => saveBlock.mutate(selectedBlock)}
                    disabled={
                      saveBlock.isPending ||
                      !selectedBlock.name.trim() ||
                      selectedBlock.steps.length === 0 ||
                      !validBlockPolicy(selectedBlock)
                    }
                  >
                    Lưu chính sách khối
                  </Button>
                  <Button
                    variant="ghost"
                    className="w-full justify-start text-red-600"
                    onClick={() => setPendingDeletion({
                      kind: "block",
                      id: selectedBlock.id,
                      name: selectedBlock.name,
                    })}
                  >
                    <Trash2 className="mr-2 h-4 w-4" /> Xóa khối
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-center text-sm text-slate-500">
                Chọn một node hoặc thêm bước
                <br />
                để cấu hình thuộc tính.
              </div>
            )}
          </aside>
        </div>
      )}

      {stage === 3 && (
        <div className="grid flex-1 bg-slate-50/40 lg:grid-cols-[420px_minmax(0,1fr)]">
          <aside className="border-r bg-white p-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold">Xem trước quy trình</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {steps.length} bước · {blocks.length} khối · {flowType}
                </p>
              </div>
              <Button variant="outline" size="icon" onClick={() => setStage(2)}>
                <Workflow className="h-4 w-4" />
              </Button>
            </div>
            <ol className="mt-6 space-y-6">
              {steps.map((step, index) => {
                const Icon = typeTheme(step.step_type).icon;
                const actor = getActorDetails(step);
                return (
                  <li
                    key={step.id}
                    className="relative flex gap-3 before:absolute before:left-[15px] before:top-9 before:h-[calc(100%+12px)] before:w-px before:bg-slate-200 last:before:hidden"
                  >
                    <span className="z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-bold text-blue-700">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1 rounded-lg border bg-white p-4">
                      <div className="flex items-start gap-3">
                        <span
                          className={`shrink-0 rounded-md border p-2 ${typeTheme(step.step_type).box}`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <b className="block text-sm">
                            {step.step_name ||
                              WORKFLOW_STEP_UX[step.step_type].label}
                          </b>
                          <p className="mt-1 truncate text-xs font-semibold text-slate-700">
                            {actor.primary}
                          </p>
                          <p className="mt-0.5 break-words text-[11px] leading-4 text-slate-500">
                            {actor.secondary}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-1 text-[11px] text-emerald-700">
                          ✓ Hợp lệ
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
            <button
              onClick={() => setStage(2)}
              className="mt-6 w-full rounded-lg border border-dashed p-3 text-sm text-slate-600"
            >
              <Plus className="mr-2 inline h-4 w-4" />
              Thêm bước
            </button>
            <div className="mt-8 rounded-lg border border-blue-100 bg-blue-50 p-4 text-xs text-blue-700">
              Các khối chạy tuần tự; các bước trong cùng một khối chạy song song
              theo chính sách đã chọn.
            </div>
          </aside>
          <main className="space-y-5 p-6">
            <div className="grid gap-4 xl:grid-cols-4">
              <SummaryCard icon={FileText} title="Loại văn bản áp dụng">
                <b>{flow.document_type?.name || "Chưa gán"}</b>
                <p className="mt-4 text-slate-500">Định dạng</p>
                <b>PDF, DOCX</b>
              </SummaryCard>
              <SummaryCard icon={UsersRound} title="Phạm vi sử dụng">
                <p className="text-slate-500">Áp dụng cho</p>
                <b>Đơn vị hiện tại</b>
                <p className="mt-4 text-slate-500">Hiệu lực</p>
                <b>Từ khi kích hoạt</b>
              </SummaryCard>
              <SummaryCard
                icon={ShieldCheck}
                title="Cảnh báo & kiểm tra hợp lệ"
              >
                {[
                  "Thứ tự bước hợp lệ",
                  "Người thực hiện đã được phân quyền",
                  "Loại chữ ký phù hợp",
                  "Không có cấu hình thiếu",
                ].map((x) => (
                  <p key={x} className="mb-3 flex gap-2 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    {x}
                  </p>
                ))}
              </SummaryCard>
              <SummaryCard icon={CheckCircle2} title="Trạng thái workflow">
                <div className="rounded-lg bg-emerald-50 p-4 text-emerald-700">
                  <b>✓ Sẵn sàng kích hoạt</b>
                  <p className="mt-2 text-xs">
                    Workflow đã sẵn sàng để áp dụng và sử dụng.
                  </p>
                </div>
              </SummaryCard>
            </div>
            <section className="rounded-xl border bg-white p-5">
              <h3 className="font-semibold">Tóm tắt kích hoạt</h3>
              <div className="mt-4 grid gap-3 md:grid-cols-5">
                {[
                  ["Tên quy trình", flow.name],
                  ["Mã quy trình", code],
                  ["Số bước", `${steps.length} bước`],
                  ["Áp dụng cho", "Đơn vị hiện tại"],
                  ["Hiệu lực", "Từ khi kích hoạt"],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border p-4">
                    <p className="text-xs text-slate-500">{label}</p>
                    <b className="mt-2 block text-sm">{value}</b>
                  </div>
                ))}
              </div>
            </section>
            <section className="flex flex-col justify-between gap-5 rounded-xl border border-blue-200 bg-blue-50/50 p-6 md:flex-row md:items-center">
              <div className="flex gap-4">
                <span className="rounded-xl bg-blue-100 p-3 text-blue-600">
                  <ShieldCheck className="h-6 w-6" />
                </span>
                <div>
                  <h3 className="font-semibold">Xác nhận kích hoạt workflow</h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Sau khi kích hoạt, quy trình sẽ được áp dụng cho các văn bản
                    thuộc phạm vi đã chọn.
                  </p>
                </div>
              </div>
              <label className="flex max-w-md gap-3 text-sm">
                <input
                  type="checkbox"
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
          if (pendingDeletion?.kind === "step") void removeStep(pendingDeletion.id);
          if (pendingDeletion?.kind === "block") void removeBlock(pendingDeletion.id);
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
        onConfirm={() => activate.mutate()}
        title="Kích hoạt quy trình?"
        description="Quy trình sẽ sẵn sàng được sử dụng để tạo Runtime V2 mới."
        confirmText="Kích hoạt"
        variant="warning"
        icon="warning"
      />
    </div>
  );
}

function SummaryCard({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof FileText;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-white p-4">
      <div className="mb-5 flex items-center gap-3">
        <span className="rounded-lg bg-blue-50 p-2 text-blue-600">
          <Icon className="h-5 w-5" />
        </span>
        <h3 className="text-sm font-semibold">{title}</h3>
      </div>
      <div className="text-sm">{children}</div>
    </section>
  );
}
