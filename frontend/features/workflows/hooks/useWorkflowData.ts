"use client";

import { loadStudioWorkflow } from '../api/workflow';
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import {
  validBlockPolicy, validStep, type DocumentType, type Flow, type FlowLayoutMode,
  type Step, type WorkflowBlock, type WorkflowDepartment, type WorkflowMetadata,
  type WorkflowPosition, type WorkflowUser,
} from "../model/configuration";

export function useWorkflowData(workflowId: number, conditionsEnabled: boolean) {
  const { fetchJson, user, tenant } = useAuth();
  const {
    data: flow,
    isLoading,
    isError, refetch, isFetching,
  } = useQuery({
    queryKey: ["workflow", workflowId, tenant?.id, user?.id],
    enabled: Number.isInteger(workflowId),
    queryFn: () => loadStudioWorkflow(fetchJson, workflowId),
  });
  const { data: users = [] } = useQuery({
    queryKey: ["workflow-assignees", workflowId, tenant?.id, user?.id],
    queryFn: () => fetchJson<WorkflowUser[]>("/users/active"),
  });
  const { data: departmentsResponse = [] } = useQuery({
    queryKey: ["departments", tenant?.id, user?.id],
    queryFn: () => fetchJson<WorkflowDepartment[] | { departments: WorkflowDepartment[] }>("/departments"),
  });
  const { data: positionsResponse = [] } = useQuery({
    queryKey: ["positions", tenant?.id, user?.id],
    queryFn: () => fetchJson<WorkflowPosition[] | { positions: WorkflowPosition[] }>("/positions"),
  });
  const { data: documentTypes = [] } = useQuery({
    queryKey: ["document-types", tenant?.id, user?.id],
    queryFn: () => fetchJson<DocumentType[]>("/document-types"),
  });
  const { data: releaseContext = [] } = useQuery({
    queryKey: ["document-type-releases", flow?.document_type_id, tenant?.id, user?.id],
    queryFn: () => fetchJson<Array<{ id: number; version_no: number; status: "DRAFT" | "PUBLISHED" | "RETIRED"; lock_version: number; base_workflow_id?: number | null; form_schema_version_id?: number | null; form_workflow_plan_version_id?: number | null }>>(`/document-types/${flow!.document_type_id}/releases`),
    enabled: conditionsEnabled && Boolean(flow?.document_type_id),
  });
  const departments = (
    Array.isArray(departmentsResponse)
      ? departmentsResponse
      : departmentsResponse?.departments || []
  );
  const positions = (
    Array.isArray(positionsResponse)
      ? positionsResponse
      : positionsResponse?.positions || []
  );
  return { flow, isLoading, isError, refetch, isFetching, users, departments, positions, documentTypes, releaseContext };
}

type Callbacks = {
  metadataSaved: (meta: WorkflowMetadata) => void;
  layoutApplied: (mode: FlowLayoutMode | null) => void;
  stepSaved: (snapshot: Step) => void;
  activated: () => void;
  blockCreated: (id: number) => void;
  blockSaved: (snapshot: WorkflowBlock) => void;
  removed: (kind: "step" | "block") => void;
};

export function useWorkflowMutations(workflowId: number, steps: Step[], blocks: WorkflowBlock[], callbacks: Callbacks) {
  const { fetchJson, user, tenant } = useAuth();
  const queryClient = useQueryClient();
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["workflow", workflowId] });
    await queryClient.invalidateQueries({ queryKey: ["workflows"] });
  };
  const saveMetadata = useMutation({
    mutationFn: (meta: WorkflowMetadata) =>
      fetchJson(`/workflows/${workflowId}`, {
        method: "PUT",
        body: JSON.stringify({
          name: meta.name.trim(),
          description: meta.description.trim(),
          document_type_id: meta.document_type_id ?? null,
          allow_workflow_override: meta.allow_workflow_override,
        }),
      }),
    onSuccess: async (_, meta) => {
      callbacks.metadataSaved(meta);
      await queryClient.invalidateQueries({ queryKey: ["document-types"] });
      await refresh();
      toast.success("Đã lưu bản nháp");
    },
    onError: (e: Error) => toast.error(e instanceof Error ? e.message : "Không thể lưu thông tin"),
  });
  const applyLayoutMode = useMutation({
    mutationFn: (mode: Exclude<FlowLayoutMode, "HYBRID">) =>
      fetchJson<Flow | { workflow: Flow }>(`/workflows/${workflowId}/layout-mode`, {
        method: "POST",
        body: JSON.stringify({ mode }),
      }),
    onSuccess: async (result, mode) => {
      const workflow = "workflow" in result ? result.workflow : result;
      if (workflow?.id) {
        queryClient.setQueryData(["workflow", workflowId, tenant?.id, user?.id], workflow);
      }
      callbacks.layoutApplied((workflow?.steps?.length || 0) <= 1 ? mode : null);
      await refresh();
      toast.success("Đã cập nhật cách vận hành của luồng");
    },
    onError: (error: Error) =>
      toast.error(error instanceof Error ? error.message : "Không thể đổi cách vận hành của luồng"),
  });

  const saveStep = useMutation({
    mutationFn: ({ selected }: { selected: Step; insertAt: number | null }) => {
      if (!selected || !validStep(selected))
        throw new Error("Nhập tên bước và người xử lý hợp lệ.");
      return fetchJson<Step | { step: Step }>(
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
    onSuccess: async (result, { selected, insertAt }) => {
      const created = "step" in result ? result.step : result;
      if (!selected?.id && insertAt !== null && insertAt < steps.length && created?.id) {
        const next = [...steps];
        next.splice(insertAt, 0, created);
        try {
          await reorder(next);
        } catch {
          // Creation already committed. A second POST would duplicate the step.
          callbacks.stepSaved(selected);
          await refresh();
          throw new Error("Đã tạo bước nhưng chưa đổi được thứ tự. Hãy sắp xếp lại bước.");
        }
      }
      callbacks.stepSaved(selected);
      await refresh();
      toast.success("Đã lưu bước");
    },
    onError: (e: Error) => toast.error(e instanceof Error ? e.message : "Không thể lưu bước"),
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
      callbacks.activated();
    },
    onError: (e: Error) => toast.error(e instanceof Error ? e.message : "Không thể kích hoạt"),
  });
  const createBlock = useMutation({
    mutationFn: () =>
      fetchJson<WorkflowBlock | { block: WorkflowBlock }>(`/workflows/${workflowId}/blocks`, {
        method: "POST",
        body: JSON.stringify({
          name: `Khối ${blocks.length + 1}`,
          completion_mode: "ALL",
        }),
      }),
    onSuccess: async (result) => {
      const block = "block" in result ? result.block : result;
      callbacks.blockCreated(block.id);
      await refresh();
      toast.success("Đã thêm khối xử lý");
    },
    onError: (error: Error) =>
      toast.error(error instanceof Error ? error.message : "Không thể thêm khối"),
  });
  const saveBlock = useMutation({
    mutationFn: (block: WorkflowBlock) => {
      if (block.id <= 0 || !block.name.trim() || !block.steps.length) throw new Error("Cần tên khối và ít nhất một bước đã lưu.");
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
    onSuccess: async (_, block) => {
      callbacks.blockSaved(block);
      await refresh();
      toast.success("Đã lưu chính sách khối");
    },
    onError: (error: Error) =>
      toast.error(error instanceof Error ? error.message : "Không thể lưu khối"),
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
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Không thể đổi thứ tự");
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
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể đổi thứ tự khối");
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
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể đổi thứ tự nhánh");
    }
  }
  const remove = useMutation({
    mutationFn: ({ kind, id }: { kind: "step" | "block"; id: number }) => {
      if (!Number.isInteger(id) || id <= 0) throw new Error("Không thể xóa mục chưa lưu.");
      return fetchJson(`/workflows/${kind === "step" ? "steps" : "blocks"}/${id}`, { method: "DELETE" });
    },
    onSuccess: async (_, { kind }) => {
      callbacks.removed(kind);
      await refresh();
      toast.success(kind === "step" ? "Đã xóa bước" : "Đã xóa khối");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return { saveMetadata, applyLayoutMode, saveStep, activate, createBlock, saveBlock, move, moveBlock, moveStepInBlock, remove };
}
