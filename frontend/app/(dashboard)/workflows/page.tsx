'use client';

import { KeyboardEvent, MouseEvent, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Workflow, Plus, Edit, Trash2, ArrowUp, ArrowDown, Users, User, Building2, Briefcase, Settings, Search, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, MoreHorizontal, Eye, AlertTriangle, FileText, Copy } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { DashboardHeaderPortal as PageHeader } from '@/components/ui/dashboard-header-portal';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useI18n } from '@/components/providers/i18n-provider';
import { WorkflowListFlowSummary } from '@/components/workflow/WorkflowListFlowSummary';
import { WorkflowPreview } from '@/components/workflow/WorkflowPreview';
import type { DocumentType } from '@/lib/types';
import {
  getWorkflowAssignmentLabel,
  getWorkflowDisplayStatus,
  resolveWorkflowStepType,
  WORKFLOW_STEP_UX,
} from '@/lib/workflow-runtime-ux';

interface WorkflowStep {
  id: number;
  step_order: number;
  step_name: string;
  assignments: Array<{ assignment_type: 'USER' | 'MANAGER' | 'DEPARTMENT' | 'POSITION' | 'EXTERNAL_PLACEHOLDER'; user_id?: number | null; department_id?: number | null; position_id?: number | null; role_label?: string | null }>;
  step_type: 'APPROVAL' | 'INTERNAL_ELECTRONIC_SIGN' | 'USB_TOKEN_SIGN' | 'EXTERNAL_SIGN';
  approver_name?: string | null;
}

interface WorkflowData {
  id: number;
  name: string;
  description: string | null;
  is_active: boolean;
  steps: WorkflowStep[];
  document_type?: { id: number; name: string; code?: string | null } | null;
}

interface WorkflowFormData {
  name: string;
  description: string;
}

const DEFAULT_WORKFLOW_FORM_DATA: WorkflowFormData = {
  name: '',
  description: '',
};

interface StepFormData {
  step_name: string;
  assignment_type: 'specific_user' | 'department_manager' | 'position_in_department' | 'direct_manager';
  assignment_user_id: string;
  assignment_department_id: string;
  assignment_position_id: string;
  completion_policy: 'all';
  minimum_required: string;
  step_type: 'APPROVAL' | 'INTERNAL_ELECTRONIC_SIGN' | 'USB_TOKEN_SIGN' | 'EXTERNAL_SIGN';
}

const DEFAULT_STEP_FORM_DATA: StepFormData = {
  step_name: '',
  assignment_type: 'specific_user',
  assignment_user_id: '',
  assignment_department_id: '',
  assignment_position_id: '',
  completion_policy: 'all',
  minimum_required: '1',
  step_type: 'APPROVAL',
};

export default function WorkflowsPage() {
  const router = useRouter();
  const { fetchJson, user, permissions } = useAuth();
  const { t } = useI18n();
  const canCreateWorkflows = user?.role === 'super_admin' || permissions.includes('workflows:create');
  const queryClient = useQueryClient();
  
  // Workflow dialog
  const [isWorkflowDialogOpen, setIsWorkflowDialogOpen] = useState(false);
  const [isCreateChoiceOpen, setIsCreateChoiceOpen] = useState(false);
  const [createSourceMode, setCreateSourceMode] = useState<'template' | 'clone' | null>(null);
  const [createSourceSearch, setCreateSourceSearch] = useState('');
  const [editingWorkflow, setEditingWorkflow] = useState<WorkflowData | null>(null);
  const [workflowFormData, setWorkflowFormData] = useState<WorkflowFormData>(DEFAULT_WORKFLOW_FORM_DATA);
  const [previewWorkflow, setPreviewWorkflow] = useState<WorkflowData | null>(null);
  
  // Step management dialog
  const [isStepDialogOpen, setIsStepDialogOpen] = useState(false);
  const [managingWorkflow, setManagingWorkflow] = useState<WorkflowData | null>(null);
  const [editingStep, setEditingStep] = useState<WorkflowStep | null>(null);
  const [stepFormData, setStepFormData] = useState<StepFormData>(DEFAULT_STEP_FORM_DATA);

  // Confirm dialogs
  const [deleteWorkflowConfirm, setDeleteWorkflowConfirm] = useState<{ open: boolean; id: number | null }>({
    open: false,
    id: null,
  });
  const [deleteStepConfirm, setDeleteStepConfirm] = useState<{ open: boolean; workflowId: number | null; stepId: number | null }>({
    open: false,
    workflowId: null,
    stepId: null,
  });

  // Fetch workflows
  const { data: workflows, isLoading, isError: isWorkflowListError, refetch: refetchWorkflows } = useQuery({
    queryKey: ['workflows'],
    queryFn: async () => {
      const data = await fetchJson<{ workflows: WorkflowData[] }>('/workflows');
      return data.workflows;
    },
  });

  const { data: documentTypes = [] } = useQuery({
    queryKey: ['document-types'],
    queryFn: () => fetchJson<DocumentType[]>('/document-types'),
  });

  const documentTypesByWorkflow = useMemo(() => {
    const assignments = new Map<number, DocumentType[]>();
    for (const documentType of documentTypes) {
      if (!documentType.default_workflow_id) continue;
      const current = assignments.get(documentType.default_workflow_id) || [];
      current.push(documentType);
      assignments.set(documentType.default_workflow_id, current);
    }
    return assignments;
  }, [documentTypes]);

  // Fetch users for approver selection
  const { data: users } = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      const data = await fetchJson<any>('/users');
      return data || [];
    },
  });

  // Fetch positions for assignee selection
  const { data: positions } = useQuery({
    queryKey: ['positions'],
    queryFn: async () => {
      const data = await fetchJson<any>('/positions');
      return (data?.positions || []).filter((position: any) => position.is_active);
    },
  });

  // Fetch departments for approver selection
  const { data: departments } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => {
      const data = await fetchJson<any>('/departments');
      return (data || []).filter((department: any) => department.is_active);
    },
  });

  // Save workflow mutation
  const saveWorkflowMutation = useMutation({
    mutationFn: async () => {
      const url = editingWorkflow ? `/workflows/${editingWorkflow.id}` : '/workflows';
      const method = editingWorkflow ? 'PUT' : 'POST';
      return await fetchJson(url, {
        method,
        body: JSON.stringify(workflowFormData),
      });
    },
    onSuccess: () => {
      toast.success(editingWorkflow ? 'Cập nhật thành công!' : 'Tạo mới thành công!');
      setIsWorkflowDialogOpen(false);
      setEditingWorkflow(null);
      setWorkflowFormData(DEFAULT_WORKFLOW_FORM_DATA);
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
    },
    onError: (error: any) => {
      toast.error(`Lỗi: ${error?.message || 'Có lỗi xảy ra'}`);
    },
  });

  // Delete workflow mutation
  const deleteWorkflowMutation = useMutation({
    mutationFn: async (id: number) => {
      return await fetchJson(`/workflows/${id}`, { method: 'DELETE' });
    },
    onSuccess: () => {
      toast.success('Xóa thành công!');
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
    },
    onError: (error: any) => {
      toast.error(`Lỗi: ${error?.message || 'Có lỗi xảy ra'}`);
    },
  });

  // Toggle workflow active status mutation
  const toggleWorkflowMutation = useMutation({
    mutationFn: async ({ id, is_active }: { id: number; is_active: boolean }) => {
      return await fetchJson(`/workflows/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active }),
      });
    },
    onSuccess: () => {
      toast.success('Cập nhật trạng thái thành công!');
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
    },
    onError: (error: any) => {
      toast.error(`Lỗi: ${error?.message || 'Có lỗi xảy ra'}`);
    },
  });

  // Add step mutation
  const addStepMutation = useMutation({
    mutationFn: async () => {
      if (!managingWorkflow) return;

      const assignment_type = stepFormData.assignment_type === 'specific_user' ? 'USER'
        : stepFormData.assignment_type === 'department_manager' ? 'DEPARTMENT'
          : stepFormData.assignment_type === 'position_in_department' ? 'POSITION'
            : 'MANAGER';
      const payload = {
        step_name: stepFormData.step_name,
        step_type: stepFormData.step_type,
        assignments: stepFormData.step_type === 'EXTERNAL_SIGN'
          ? [{ assignment_type: 'EXTERNAL_PLACEHOLDER', role_label: stepFormData.step_name, quantity: 1 }]
          : [{
              assignment_type,
              user_id: assignment_type === 'USER' && stepFormData.assignment_user_id ? parseInt(stepFormData.assignment_user_id, 10) : undefined,
              department_id: assignment_type === 'DEPARTMENT' && stepFormData.assignment_department_id ? parseInt(stepFormData.assignment_department_id, 10) : undefined,
              position_id: assignment_type === 'POSITION' && stepFormData.assignment_position_id ? parseInt(stepFormData.assignment_position_id, 10) : undefined,
              role_label: stepFormData.step_name,
            }],
      };

      return await fetchJson(`/workflows/${managingWorkflow.id}/steps`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async (data) => {
      toast.success('Thêm bước thành công!');
      setIsStepDialogOpen(false);
      setStepFormData(DEFAULT_STEP_FORM_DATA);
      
      // Refetch and update managingWorkflow
      await queryClient.invalidateQueries({ queryKey: ['workflows'] });
      
      // Refresh managingWorkflow with updated data
      if (managingWorkflow) {
        const updatedWorkflows = queryClient.getQueryData<WorkflowData[]>(['workflows']);
        const updated = updatedWorkflows?.find(w => w.id === managingWorkflow.id);
        if (updated) {
          setManagingWorkflow(updated);
        }
      }
    },
    onError: (error: any) => {
      toast.error(`Lỗi: ${error?.message || 'Có lỗi xảy ra'}`);
    },
  });

  // Delete step mutation
  const deleteStepMutation = useMutation({
    mutationFn: async ({ workflowId, stepId }: { workflowId: number; stepId: number }) => {
      return await fetchJson(`/workflows/steps/${stepId}`, { method: 'DELETE' });
    },
    onSuccess: async (_, { stepId }) => {
      toast.success('Xóa bước thành công!');
      
      // Update managingWorkflow to remove deleted step
      if (managingWorkflow) {
        setManagingWorkflow({
          ...managingWorkflow,
          steps: managingWorkflow.steps.filter(s => s.id !== stepId),
        });
      }
      
      // Refetch workflows data
      await queryClient.invalidateQueries({ queryKey: ['workflows'] });
    },
    onError: (error: any) => {
      toast.error(`Lỗi: ${error?.message || 'Có lỗi xảy ra'}`);
    },
  });

  // Reorder step mutation
  const reorderStepMutation = useMutation({
    mutationFn: async ({ workflowId, stepId, direction }: { workflowId: number; stepId: number; direction: 'up' | 'down' }) => {
      return await fetchJson(`/workflows/${workflowId}/steps/reorder`, {
        method: 'POST',
        body: JSON.stringify({ stepId, direction }),
      });
    },
    onSuccess: async () => {
      // Refetch and update managingWorkflow
      await queryClient.invalidateQueries({ queryKey: ['workflows'] });
      
      // Refresh managingWorkflow with updated data
      if (managingWorkflow) {
        const updatedWorkflows = queryClient.getQueryData<WorkflowData[]>(['workflows']);
        const updated = updatedWorkflows?.find(w => w.id === managingWorkflow.id);
        if (updated) {
          setManagingWorkflow(updated);
        }
      }
    },
    onError: (error: any) => {
      toast.error(`Lỗi: ${error?.message || 'Có lỗi xảy ra'}`);
    },
  });

  // Handlers
  const createDraftWorkflow = async () => {
    try {
      const draftName = `Quy trình mới ${new Date().toLocaleString('sv-SE').replace(/[-: ]/g, '').slice(0, 14)}`;
      const result: any = await fetchJson('/workflows', { method: 'POST', body: JSON.stringify({ name: draftName, description: '', is_active: false, approval_mode: 'sequential' }) });
      const workflowId = result?.workflow?.id || result?.id;
      if (!workflowId) throw new Error('Không nhận được mã quy trình mới');
      router.push(`/workflows/${workflowId}/configure`);
    } catch (error: any) { toast.error(error?.message || 'Không thể tạo bản nháp quy trình'); }
  };
  const cloneWorkflowMutation = useMutation({
    mutationFn: async (source: WorkflowData) => {
      const suffix = createSourceMode === 'template' ? 'từ mẫu' : 'bản sao';
      const name = `${source.name} (${suffix}) ${new Date().toLocaleString('sv-SE').replace(/[-: ]/g, '').slice(0, 14)}`;
      return fetchJson(`/workflows/${source.id}/clone`, { method: 'POST', body: JSON.stringify({ name }) });
    },
    onSuccess: (result: any) => {
      const workflowId = result?.workflow?.id || result?.id;
      if (!workflowId) {
        toast.error('Không nhận được mã quy trình mới');
        return;
      }
      setCreateSourceMode(null);
      setIsCreateChoiceOpen(false);
      router.push(`/workflows/${workflowId}/configure`);
    },
    onError: (error: any) => toast.error(error?.message || 'Không thể tạo bản nháp từ quy trình nguồn'),
  });
  const handleCreateWorkflow = () => setIsCreateChoiceOpen(true);

  const handleEditWorkflow = (workflow: WorkflowData) => {
    setEditingWorkflow(workflow);
    setWorkflowFormData({
      name: workflow.name,
      description: workflow.description || '',
    });
    setIsWorkflowDialogOpen(true);
  };

  const handleDeleteWorkflow = (id: number) => {
    setDeleteWorkflowConfirm({ open: true, id });
  };

  const confirmDeleteWorkflow = () => {
    if (deleteWorkflowConfirm.id) {
      deleteWorkflowMutation.mutate(deleteWorkflowConfirm.id);
    }
  };

  const handleManageSteps = (workflow: WorkflowData) => {
    setManagingWorkflow(workflow);
  };

  const stopCardNavigation = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation();
  };

  const handleWorkflowCardKeyDown = (event: KeyboardEvent<HTMLElement>, workflow: WorkflowData) => {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    handleManageSteps(workflow);
  };

  const handleAddStep = () => {
    setEditingStep(null);
    setStepFormData(DEFAULT_STEP_FORM_DATA);
    setIsStepDialogOpen(true);
  };

  const handleDeleteStep = (workflowId: number, stepId: number) => {
    setDeleteStepConfirm({ open: true, workflowId, stepId });
  };

  const confirmDeleteStep = () => {
    if (deleteStepConfirm.workflowId && deleteStepConfirm.stepId) {
      deleteStepMutation.mutate({ 
        workflowId: deleteStepConfirm.workflowId, 
        stepId: deleteStepConfirm.stepId 
      });
    }
  };

  const handleReorderStep = (workflowId: number, stepId: number, direction: 'up' | 'down') => {
    reorderStepMutation.mutate({ workflowId, stepId, direction });
  };

  const handleToggleWorkflow = (id: number, currentStatus: boolean) => {
    toggleWorkflowMutation.mutate({ id, is_active: !currentStatus });
  };

  const getApproverIcon = (type?: string | null) => {
    switch (type) {
      case 'specific_user':
      case 'user': return <User className="w-4 h-4" />;
      case 'department_manager':
      case 'department': return <Building2 className="w-4 h-4" />;
      case 'position_in_department':
      case 'position': return <Briefcase className="w-4 h-4" />;
      case 'direct_manager':
      case 'manager': return <Users className="w-4 h-4" />;
      default: return <User className="w-4 h-4" />;
    }
  };

  const getCompletionLabel = (mode?: string | null, minRequired?: number | null) => {
    switch (mode) {
      case 'any_one':
        return 'Một người bất kỳ';
      case 'min_n':
        return `Tối thiểu ${minRequired || 1} người`;
      default:
        return 'Tất cả';
    }
  };

  const getWorkflowFlowSteps = (workflow: WorkflowData) => [...workflow.steps]
    .sort((first, second) => first.step_order - second.step_order)
    .map((step, index) => {
      const assignedUser = Array.isArray(users)
        ? users.find((candidate: any) => candidate.id === step.assignments[0]?.user_id)
        : undefined;
      const assignedDepartment = Array.isArray(departments)
        ? departments.find((candidate: any) => candidate.id === step.assignments[0]?.department_id)
        : undefined;
      const assignedPosition = Array.isArray(positions)
        ? positions.find((candidate: any) => candidate.id === step.assignments[0]?.position_id)
        : undefined;
      const label = step.approver_name
        || assignedUser?.full_name
        || assignedUser?.email
        || assignedPosition?.name
        || assignedDepartment?.name
        || step.step_name
        || t("workflow.flow.stepFallback", { index: index + 1 });

      return {
        id: step.id,
        label,
        stepType: resolveWorkflowStepType(step),
        assignmentLabel: getWorkflowAssignmentLabel(step),
      };
    });

  const isStepFormValid = (() => {
    if (!stepFormData.step_name.trim()) return false;
    if (stepFormData.step_type === 'EXTERNAL_SIGN') return true;

    switch (stepFormData.assignment_type) {
      case 'specific_user':
        return !!stepFormData.assignment_user_id;
      case 'department_manager':
        return !!stepFormData.assignment_department_id;
      case 'position_in_department':
        return !!stepFormData.assignment_position_id;
      case 'direct_manager':
        return true;
      default:
        return false;
    }
  })();

  const hasLegacyRoleSteps = false;

  // Filter workflows
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused' | 'needs_setup'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  const filteredWorkflows = Array.isArray(workflows) ? workflows.filter((workflow) => {
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && workflow.is_active && workflow.steps.length > 0) ||
      (statusFilter === 'paused' && !workflow.is_active && workflow.steps.length > 0) ||
      (statusFilter === 'needs_setup' && workflow.steps.length === 0);

    const matchesSearch =
      !searchQuery ||
      workflow.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      workflow.description?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      documentTypesByWorkflow.get(workflow.id)?.some((documentType) =>
        `${documentType.name} ${documentType.code}`.toLowerCase().includes(searchQuery.toLowerCase()),
      );

    return matchesStatus && matchesSearch;
  }) : [];

  // Count by status
  const counts = {
    all: Array.isArray(workflows) ? workflows.length : 0,
    active: Array.isArray(workflows) ? workflows.filter((w) => w.is_active && w.steps.length > 0).length : 0,
    paused: Array.isArray(workflows) ? workflows.filter((w) => !w.is_active && w.steps.length > 0).length : 0,
    needs_setup: Array.isArray(workflows) ? workflows.filter((w) => w.steps.length === 0).length : 0,
  };

  const totalItems = filteredWorkflows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedWorkflows = filteredWorkflows.slice(
    (safeCurrentPage - 1) * itemsPerPage,
    safeCurrentPage * itemsPerPage,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Workflow}
        title="Quản lý Quy trình Phê duyệt"
        description="Quản lý và cấu hình các bước phê duyệt, ký điện tử và ký số"
        iconColor="text-blue-600"
        actions={canCreateWorkflows ? (
          <Button onClick={handleCreateWorkflow} className="bg-blue-600 hover:bg-blue-700">
            <Plus className="w-4 h-4 mr-2" />
            Tạo quy trình mới
          </Button>
        ) : undefined}
      />

      <Dialog open={isCreateChoiceOpen} onOpenChange={setIsCreateChoiceOpen}>
        <DialogContent className="max-w-[920px] overflow-hidden rounded-2xl p-0">
          <DialogHeader className="border-b px-7 py-6"><DialogTitle className="text-2xl">Tạo quy trình mới</DialogTitle><p className="pt-1 text-base text-slate-500">Chọn cách bắt đầu phù hợp với nhu cầu của bạn.</p></DialogHeader>
          <div className="grid gap-4 p-7 md:grid-cols-3" onClickCapture={(event) => {
            const sourceCard = (event.target as HTMLElement).closest('button');
            if (!sourceCard) return;
            const cardIndex = Array.from(event.currentTarget.children).indexOf(sourceCard);
            if (cardIndex === 1 || cardIndex === 2) {
              event.preventDefault();
              event.stopPropagation();
              setCreateSourceMode(cardIndex === 1 ? 'template' : 'clone');
              setIsCreateChoiceOpen(false);
            }
          }}>
            <button type="button" onClick={() => { setIsCreateChoiceOpen(false); void createDraftWorkflow(); }} className="group rounded-xl border border-slate-200 p-5 text-left transition hover:border-blue-300 hover:bg-blue-50/40"><span className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600"><Plus className="h-6 w-6"/></span><b className="block text-lg">Tạo từ đầu</b><span className="mt-2 block min-h-12 text-sm leading-6 text-slate-500">Tự thiết lập từng bước phê duyệt</span><span className="mt-5 inline-flex items-center text-sm font-semibold text-blue-600">Chọn <ChevronRight className="ml-1 h-4 w-4"/></span></button>
            <button type="button" onClick={() => toast.info('Mẫu quy trình sẽ được bổ sung sau khi chọn mẫu Runtime V2 được phê duyệt.')} className="group rounded-xl border border-slate-200 p-5 text-left transition hover:border-violet-300 hover:bg-violet-50/40"><span className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-violet-200 bg-violet-50 text-violet-600"><FileText className="h-6 w-6"/></span><b className="block text-lg">Dùng mẫu có sẵn</b><span className="mt-2 block min-h-12 text-sm leading-6 text-slate-500">Chọn quy trình mẫu và tùy chỉnh</span><span className="mt-5 inline-flex items-center text-sm font-semibold text-blue-600">Chọn <ChevronRight className="ml-1 h-4 w-4"/></span></button>
            <button type="button" onClick={() => toast.info('Chọn quy trình nguồn từ menu Nhân bản trong drawer chi tiết.')} className="group rounded-xl border border-slate-200 p-5 text-left transition hover:border-emerald-300 hover:bg-emerald-50/40"><span className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600"><Copy className="h-6 w-6"/></span><b className="block text-lg">Nhân bản quy trình</b><span className="mt-2 block min-h-12 text-sm leading-6 text-slate-500">Sao chép từ flow đang sử dụng</span><span className="mt-5 inline-flex items-center text-sm font-semibold text-blue-600">Chọn <ChevronRight className="ml-1 h-4 w-4"/></span></button>
          </div>
          <DialogFooter className="border-t bg-white px-7 py-5"><Button variant="outline" onClick={() => setIsCreateChoiceOpen(false)}>Đóng</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(createSourceMode)} onOpenChange={(open) => { if (!open) { setCreateSourceMode(null); setCreateSourceSearch(''); } }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{createSourceMode === 'template' ? 'Chọn mẫu quy trình' : 'Chọn quy trình để nhân bản'}</DialogTitle>
            <p className="text-sm text-slate-500">Bản mới là bản nháp riêng; runtime, tác vụ và lịch sử không được sao chép.</p>
          </DialogHeader>
          <Input aria-label="Tìm quy trình nguồn" placeholder="Tìm theo tên hoặc mô tả..." value={createSourceSearch} onChange={(event) => setCreateSourceSearch(event.target.value)} />
          <div className="max-h-[55vh] space-y-2 overflow-y-auto">
            {(workflows || []).filter((workflow) => `${workflow.name} ${workflow.description || ''}`.toLowerCase().includes(createSourceSearch.trim().toLowerCase())).length ? (workflows || []).filter((workflow) => `${workflow.name} ${workflow.description || ''}`.toLowerCase().includes(createSourceSearch.trim().toLowerCase())).map((workflow) => <button key={workflow.id} type="button" disabled={cloneWorkflowMutation.isPending} onClick={() => cloneWorkflowMutation.mutate(workflow)} className="flex w-full items-center justify-between rounded-lg border p-4 text-left hover:border-blue-300 hover:bg-blue-50 disabled:opacity-60"><span className="min-w-0"><b className="block truncate">{workflow.name}</b><span className="text-sm text-slate-500">{workflow.steps.length} bước · {getWorkflowDisplayStatus(workflow).label}</span><span className="mt-1 block truncate text-xs text-slate-400">{workflow.steps.slice(0, 3).map((step) => WORKFLOW_STEP_UX[step.step_type].shortLabel).join(' → ') || 'Chưa có bước'}</span></span><ChevronRight className="h-4 w-4 shrink-0 text-slate-400" /></button>) : <p className="py-8 text-center text-sm text-slate-500">Không tìm thấy quy trình nguồn.</p>}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => { setCreateSourceMode(null); setCreateSourceSearch(''); }}>Quay lại</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        {/* Search - Left */}
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            placeholder="Tìm tên, mô tả hoặc loại văn bản..."
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
            className="pl-10"
          />
        </div>

        {/* Filter Tabs - Right */}
        <div className="flex gap-2 flex-wrap">
          <Button
            size="sm"
            variant={statusFilter === 'all' ? 'default' : 'outline'}
            onClick={() => { setStatusFilter('all'); setCurrentPage(1); }}
            className={statusFilter === 'all' ? 'bg-blue-500 text-white hover:bg-blue-600' : 'hover:bg-gray-100'}
          >
            Tất cả
            <Badge variant="secondary" className="ml-2 bg-white text-gray-700">{counts.all}</Badge>
          </Button>
          <Button
            size="sm"
            variant={statusFilter === 'active' ? 'default' : 'outline'}
            onClick={() => { setStatusFilter('active'); setCurrentPage(1); }}
            className={statusFilter === 'active' ? 'bg-blue-500 text-white hover:bg-blue-600' : 'hover:bg-gray-100'}
          >
            Đang hoạt động
            <Badge variant="secondary" className="ml-2 bg-white text-gray-700">{counts.active}</Badge>
          </Button>
          <Button
            size="sm"
            variant={statusFilter === 'paused' ? 'default' : 'outline'}
            onClick={() => { setStatusFilter('paused'); setCurrentPage(1); }}
            className={statusFilter === 'paused' ? 'bg-blue-500 text-white hover:bg-blue-600' : 'hover:bg-gray-100'}
          >
            Tạm dừng
            <Badge variant="secondary" className="ml-2 bg-white text-gray-700">{counts.paused}</Badge>
          </Button>
          <Button
            size="sm"
            variant={statusFilter === 'needs_setup' ? 'default' : 'outline'}
            onClick={() => { setStatusFilter('needs_setup'); setCurrentPage(1); }}
            className={statusFilter === 'needs_setup' ? 'bg-amber-600 text-white hover:bg-amber-700' : 'hover:bg-amber-50'}
          >
            Cần cấu hình
            <Badge variant="secondary" className="ml-2 bg-white text-gray-700">{counts.needs_setup}</Badge>
          </Button>
        </div>
      </div>

      {/* Loading State */}
      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <Card key={i}>
              <CardContent className="p-6">
                <Skeleton className="h-48 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {!isLoading && isWorkflowListError && (
        <Card><CardContent className="flex flex-col items-center gap-3 py-12 text-center"><AlertTriangle className="h-8 w-8 text-amber-600" /><p className="font-medium">Không thể tải danh sách quy trình.</p><Button variant="outline" onClick={() => void refetchWorkflows()}>Thử lại</Button></CardContent></Card>
      )}

      {/* Empty State */}
      {!isLoading && !isWorkflowListError && filteredWorkflows.length === 0 && (
        <Card>
          <CardContent className="p-12">
            <EmptyState
              icon={Workflow}
              title={searchQuery ? 'Không tìm thấy quy trình' : 'Chưa có quy trình nào'}
              description={searchQuery ? 'Thử tìm kiếm với từ khóa khác' : 'Tạo quy trình phê duyệt đầu tiên'}
              action={!searchQuery && canCreateWorkflows ? {
                label: 'Tạo quy trình',
                onClick: handleCreateWorkflow,
              } : undefined}
            />
          </CardContent>
        </Card>
      )}

      {/* Workflow List */}
      {!isLoading && !isWorkflowListError && filteredWorkflows.length > 0 && (
        <Card className="overflow-hidden">
          <CardContent className="p-0">
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="w-[28%] px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                      Tên quy trình
                    </th>
                    <th className="w-[22%] px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                      Loại văn bản áp dụng
                    </th>
                    <th className="w-[30%] px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                      {t("workflow.flow.column")}
                    </th>
                    <th className="w-[12%] px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                      Trạng thái
                    </th>
                    <th className="w-[8%] px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 bg-white">
                  {paginatedWorkflows.map((workflow) => (
                    <tr
                      key={workflow.id}
                      className="cursor-pointer transition-colors hover:bg-gray-50"
                      onClick={() => handleManageSteps(workflow)}
                      onKeyDown={(event) => handleWorkflowCardKeyDown(event, workflow)}
                      tabIndex={0}
                    >
                      <td className="px-5 py-4 align-top">
                        <p className="line-clamp-2 font-semibold leading-5 text-gray-900">{workflow.name}</p>
                        <p className="mt-1 line-clamp-1 text-xs text-gray-500">
                          {workflow.description || 'Không có mô tả'}
                        </p>
                      </td>
                      <td className="px-5 py-4 align-top text-sm" onClick={stopCardNavigation}>
                        {(documentTypesByWorkflow.get(workflow.id) || []).length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {documentTypesByWorkflow.get(workflow.id)!.map((documentType) => (
                              <Badge
                                key={documentType.id}
                                variant="secondary"
                                className={documentType.is_active ? 'bg-indigo-50 text-indigo-700' : 'bg-gray-100 text-gray-500'}
                              >
                                {documentType.name} ({documentType.code})
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-gray-500">Chưa gán loại văn bản</span>
                        )}
                        <Link
                          href="/document-types"
                          className="mt-2 inline-flex text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline"
                        >
                          {(documentTypesByWorkflow.get(workflow.id) || []).length > 0 ? 'Chỉnh gán' : 'Gán ngay'}
                        </Link>
                      </td>
                      <td className="px-5 py-4 align-top text-sm text-gray-700" onClick={stopCardNavigation}>
                        <WorkflowListFlowSummary
                          workflowId={workflow.id}
                          workflowName={workflow.name}
                          steps={getWorkflowFlowSteps(workflow)}
                          documentTypeName={workflow.document_type?.name}
                          onViewFlow={() => setPreviewWorkflow(workflow)}
                        />
                      </td>
                      <td className="px-5 py-4 align-top">
                        <Badge
                          variant="outline"
                          className={`whitespace-nowrap ${getWorkflowDisplayStatus(workflow).className}`}
                        >
                          {getWorkflowDisplayStatus(workflow).label}
                        </Badge>
                      </td>
                      <td className="px-5 py-4 align-top" onClick={stopCardNavigation}>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleEditWorkflow(workflow)}
                            title="Chỉnh sửa"
                            className="hover:bg-gray-100"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <DropdownMenu modal={false}>
                            <DropdownMenuTrigger asChild>
                              <Button size="icon" variant="ghost" title="Thêm thao tác" aria-label={`Thêm thao tác cho ${workflow.name}`}>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52">
                              <DropdownMenuItem onSelect={() => setPreviewWorkflow(workflow)}>
                                <Eye className="mr-2 h-4 w-4" /> Xem chi tiết
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => handleManageSteps(workflow)}>
                                <Settings className="mr-2 h-4 w-4" /> Chỉnh sửa
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => toast.info('Chọn nguồn nhân bản từ drawer chi tiết.')}><Copy className="mr-2 h-4 w-4" /> Nhân bản quy trình</DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => router.push('/document-types')}>Gán loại văn bản</DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={workflow.steps.length === 0 || toggleWorkflowMutation.isPending}
                                onSelect={() => handleToggleWorkflow(workflow.id, workflow.is_active)}
                              >
                                {workflow.is_active ? 'Tạm dừng quy trình' : 'Kích hoạt quy trình'}
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-red-600 focus:text-red-600" onSelect={() => handleDeleteWorkflow(workflow.id)}>
                                <Trash2 className="mr-2 h-4 w-4" /> Xóa quy trình
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-gray-200 md:hidden">
              {paginatedWorkflows.map((workflow) => (
                <div
                  key={workflow.id}
                  className="cursor-pointer space-y-4 p-4 transition-colors hover:bg-gray-50"
                  onClick={() => handleManageSteps(workflow)}
                  onKeyDown={(event) => handleWorkflowCardKeyDown(event, workflow)}
                  tabIndex={0}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <h3 className="truncate font-semibold text-gray-900">{workflow.name}</h3>
                    </div>
                    <Badge
                      variant="outline"
                      className={`shrink-0 ${getWorkflowDisplayStatus(workflow).className}`}
                    >
                      {getWorkflowDisplayStatus(workflow).label}
                    </Badge>
                  </div>

                  <p className="text-sm text-gray-600">
                    {workflow.description || 'Không có mô tả'}
                  </p>

                  <div className="space-y-2" onClick={stopCardNavigation}>
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Loại văn bản áp dụng</p>
                    {(documentTypesByWorkflow.get(workflow.id) || []).length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {documentTypesByWorkflow.get(workflow.id)!.map((documentType) => (
                          <Badge
                            key={documentType.id}
                            variant="secondary"
                            className={documentType.is_active ? 'bg-indigo-50 text-indigo-700' : 'bg-gray-100 text-gray-500'}
                          >
                            {documentType.name} ({documentType.code})
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <span className="text-sm text-gray-500">Chưa gán loại văn bản</span>
                    )}
                    <Link href="/document-types" className="inline-flex text-xs font-medium text-blue-600 hover:underline">
                      {(documentTypesByWorkflow.get(workflow.id) || []).length > 0 ? 'Chỉnh gán' : 'Gán ngay'}
                    </Link>
                  </div>

                  <div onClick={stopCardNavigation}>
                    <WorkflowListFlowSummary
                      workflowId={workflow.id}
                      workflowName={workflow.name}
                      steps={getWorkflowFlowSteps(workflow)}
                      documentTypeName={workflow.document_type?.name}
                      onViewFlow={() => setPreviewWorkflow(workflow)}
                    />
                  </div>

                  <div className="flex items-center justify-end gap-3 text-sm text-gray-600">
                    <div className="flex items-center gap-1" onClick={stopCardNavigation}>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => handleEditWorkflow(workflow)}
                        title="Chỉnh sửa"
                        className="hover:bg-gray-100"
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="ghost" aria-label={`Thêm thao tác cho ${workflow.name}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setPreviewWorkflow(workflow)}>Xem chi tiết</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => handleManageSteps(workflow)}>Cấu hình bước xử lý</DropdownMenuItem>
                          <DropdownMenuItem disabled={workflow.steps.length === 0} onSelect={() => handleToggleWorkflow(workflow.id, workflow.is_active)}>
                            {workflow.is_active ? 'Tạm dừng quy trình' : 'Kích hoạt quy trình'}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-red-600" onSelect={() => handleDeleteWorkflow(workflow.id)}>Xóa quy trình</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-3 border-t border-gray-200 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-6">
              <div className="text-sm text-gray-600">
                Hiển thị {(safeCurrentPage - 1) * itemsPerPage + 1}-{Math.min(safeCurrentPage * itemsPerPage, totalItems)} / {totalItems} quy trình
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <span>Mỗi trang</span>
                  <Select value={String(itemsPerPage)} onValueChange={(value) => { setItemsPerPage(Number(value)); setCurrentPage(1); }}>
                    <SelectTrigger className="h-9 w-20 bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent>
                    {[10, 20, 30, 50].map((size) => (
                      <SelectItem key={size} value={String(size)}>{size}</SelectItem>
                    ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center justify-between gap-1 sm:justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setCurrentPage(1)}
                    disabled={safeCurrentPage === 1}
                  >
                    <ChevronsLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                    disabled={safeCurrentPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="px-3 text-sm font-medium text-gray-700">
                    {safeCurrentPage} / {totalPages}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                    disabled={safeCurrentPage === totalPages}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setCurrentPage(totalPages)}
                    disabled={safeCurrentPage === totalPages}
                  >
                    <ChevronsRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
      {previewWorkflow && <div className="fixed inset-0 z-50 bg-slate-950/25" onClick={() => setPreviewWorkflow(null)}><aside className="absolute right-0 top-0 flex h-full w-full max-w-[520px] flex-col bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}><div className="border-b px-6 py-5"><div className="flex items-start justify-between gap-4"><div className="min-w-0"><p className="text-xs font-bold tracking-wide text-blue-600">CHI TIẾT QUY TRÌNH</p><h2 className="mt-1 truncate text-xl font-bold text-slate-900">{previewWorkflow.name}</h2><p className="mt-1 text-sm text-slate-500">WF-{String(previewWorkflow.id).padStart(3,'0')} · {previewWorkflow.steps.length} bước</p></div><Badge variant="outline" className={getWorkflowDisplayStatus(previewWorkflow).className}>{getWorkflowDisplayStatus(previewWorkflow).label}</Badge></div></div><div className="flex-1 overflow-y-auto p-6"><section><p className="text-xs font-bold tracking-wide text-slate-500">LOẠI VĂN BẢN ÁP DỤNG</p><div className="mt-2 flex flex-wrap gap-2">{(documentTypesByWorkflow.get(previewWorkflow.id)||[]).length ? documentTypesByWorkflow.get(previewWorkflow.id)!.map(type=><Badge key={type.id} variant="secondary">{type.code||type.name}</Badge>) : <span className="text-sm text-slate-500">Chưa gán loại văn bản</span>}</div></section><section className="mt-6 border-t pt-6"><p className="text-xs font-bold tracking-wide text-slate-500">MÔ TẢ</p><p className="mt-2 text-sm text-slate-600">{previewWorkflow.description||'Không có mô tả'}</p></section><section className="mt-6 border-t pt-6"><p className="mb-4 text-xs font-bold tracking-wide text-slate-500">LUỒNG XỬ LÝ</p><WorkflowPreview workflowId={previewWorkflow.id}/></section></div><footer className="flex justify-end gap-3 border-t p-5"><Button variant="outline" onClick={() => setPreviewWorkflow(null)}>Đóng</Button><Button onClick={() => router.push(`/workflows/${previewWorkflow.id}/configure`)}>Cấu hình quy trình</Button></footer></aside></div>}

      {/* Create/Edit Workflow Dialog */}
      <Dialog open={isWorkflowDialogOpen} onOpenChange={setIsWorkflowDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingWorkflow ? 'Chỉnh sửa quy trình' : 'Tạo quy trình mới'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Tên quy trình *</Label>
              <Input
                value={workflowFormData.name}
                onChange={(e) => setWorkflowFormData({ ...workflowFormData, name: e.target.value })}
                placeholder="VD: Phê duyệt hợp đồng"
              />
            </div>
            <div className="space-y-2">
              <Label>Mô tả</Label>
              <Textarea
                value={workflowFormData.description}
                onChange={(e) => setWorkflowFormData({ ...workflowFormData, description: e.target.value })}
                placeholder="Mô tả quy trình..."
                rows={3}
              />
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
              <p className="font-medium">Xử lý tuần tự</p>
              <p className="mt-1 text-muted-foreground">Các bước được kích hoạt lần lượt; mọi người được gán trong một bước đều phải hoàn tất.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsWorkflowDialogOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => saveWorkflowMutation.mutate()}
              disabled={!workflowFormData.name.trim() || saveWorkflowMutation.isPending}
            >
              {saveWorkflowMutation.isPending ? t("common.saving") : t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Step Management Dialog */}
      <Dialog open={!!managingWorkflow} onOpenChange={(open) => !open && setManagingWorkflow(null)}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Cấu hình bước xử lý: {managingWorkflow?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {hasLegacyRoleSteps && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                Quy trình này còn bước legacy dùng `Vai trò`. Bạn nên cấu hình lại bước đó bằng kiểu người xử lý mới để tránh mơ hồ khi chạy thực tế.
              </div>
            )}
            {managingWorkflow?.steps && managingWorkflow.steps.length > 0 ? (
              <div className="space-y-2">
                {[...managingWorkflow.steps]
                  .sort((a, b) => a.step_order - b.step_order)
                  .map((step, index) => (
                    <div
                      key={step.id}
                      className="flex items-center gap-3 p-3 border rounded-lg bg-gray-50"
                    >
                      <span className="text-sm font-medium text-gray-500 w-8">
                        {index + 1}.
                      </span>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{step.step_name}</span>
                          <Badge variant="outline" className={WORKFLOW_STEP_UX[resolveWorkflowStepType(step)].badgeClassName}>
                            {WORKFLOW_STEP_UX[resolveWorkflowStepType(step)].label}
                          </Badge>
                        </div>
                        <div className="text-sm text-muted-foreground flex items-center gap-1">
                          {getApproverIcon(step.assignments[0]?.assignment_type)}
                          <span>{getWorkflowAssignmentLabel(step)}</span>
                        </div>
                        <div className="text-sm text-muted-foreground">
                          Tất cả người được gán
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleReorderStep(managingWorkflow.id, step.id, 'up')}
                          disabled={index === 0}
                        >
                          <ArrowUp className="w-4 h-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleReorderStep(managingWorkflow.id, step.id, 'down')}
                          disabled={index === managingWorkflow.steps.length - 1}
                        >
                          <ArrowDown className="w-4 h-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteStep(managingWorkflow.id, step.id)}
                        >
                          <Trash2 className="w-4 h-4 text-red-500" />
                        </Button>
                      </div>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-6 text-center text-amber-800">
                <AlertTriangle className="mx-auto mb-2 h-5 w-5" />
                <p className="font-medium">Chưa có bước xử lý nào</p>
                <p className="mt-1 text-xs">Quy trình chưa thể kích hoạt cho đến khi có ít nhất một bước hợp lệ.</p>
              </div>
            )}
            
            <Button onClick={handleAddStep} className="w-full">
              <Plus className="w-4 h-4 mr-2" />
              Thêm bước xử lý
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setManagingWorkflow(null)}>
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Step Dialog */}
      <Dialog open={isStepDialogOpen} onOpenChange={setIsStepDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Thêm bước xử lý</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Tên bước *</Label>
              <Input
                value={stepFormData.step_name}
                onChange={(e) => setStepFormData({ ...stepFormData, step_name: e.target.value })}
                placeholder="VD: Lãnh đạo ký số"
              />
            </div>

            <div className="space-y-2">
              <Label>Loại bước *</Label>
              <Select value={stepFormData.step_type} onValueChange={(step_type) => setStepFormData({ ...stepFormData, step_type: step_type as StepFormData['step_type'], assignment_user_id: '', assignment_department_id: '', assignment_position_id: '' })}>
                <SelectTrigger className="bg-purple-50 border-purple-300"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="APPROVAL">Phê duyệt</SelectItem>
                  <SelectItem value="INTERNAL_ELECTRONIC_SIGN">Ký điện tử nội bộ</SelectItem>
                  <SelectItem value="USB_TOKEN_SIGN">Ký số bằng USB Token</SelectItem>
                  <SelectItem value="EXTERNAL_SIGN">Ký ngoài hệ thống</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Loại bước quyết định handler runtime; người dùng không tự chọn phương thức khi xử lý.
              </p>
            </div>
            
            {stepFormData.step_type === 'EXTERNAL_SIGN' ? (
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
                <p className="font-medium">Người ký bên ngoài</p>
                <p className="mt-1 text-muted-foreground">Workflow chỉ lưu vai trò placeholder. Tên, email và tổ chức sẽ được nhập khi tạo trình ký.</p>
              </div>
            ) : <div className="space-y-2">
              <Label>Loại người xử lý *</Label>
              <Select
                value={stepFormData.assignment_type}
                onValueChange={(value) => setStepFormData({
                  ...stepFormData, 
                  assignment_type: value as StepFormData['assignment_type'],
                  assignment_user_id: '',
                  assignment_department_id: '',
                  assignment_position_id: '',
                  completion_policy: 'all',
                  minimum_required: '1',
                })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="specific_user">Người dùng cụ thể</SelectItem><SelectItem value="department_manager">Trưởng phòng ban</SelectItem><SelectItem value="position_in_department">Chức danh trong phòng ban</SelectItem><SelectItem value="direct_manager">Quản lý trực tiếp</SelectItem></SelectContent>
              </Select>
            </div>}

            {stepFormData.step_type !== 'EXTERNAL_SIGN' && stepFormData.assignment_type === 'specific_user' && (
              <div className="space-y-2">
                <Label>Chọn người dùng *</Label>
                <Select value={stepFormData.assignment_user_id || undefined} onValueChange={(assignment_user_id) => setStepFormData({ ...stepFormData, assignment_user_id })}>
                  <SelectTrigger><SelectValue placeholder="-- Chọn người dùng --" /></SelectTrigger>
                  <SelectContent>
                  {users?.map((user: any) => (
                    <SelectItem key={user.id} value={String(user.id)}>{user.full_name || user.email}</SelectItem>
                  ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {stepFormData.step_type !== 'EXTERNAL_SIGN' && stepFormData.assignment_type === 'department_manager' && (
              <div className="space-y-2">
                <Label>Chọn phòng ban *</Label>
                <Select value={stepFormData.assignment_department_id || undefined} onValueChange={(assignment_department_id) => setStepFormData({ ...stepFormData, assignment_department_id })}>
                  <SelectTrigger><SelectValue placeholder="-- Chọn phòng ban --" /></SelectTrigger>
                  <SelectContent>
                  {departments?.map((dept: any) => (
                    <SelectItem key={dept.id} value={String(dept.id)}>{dept.name}</SelectItem>
                  ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Hệ thống sẽ lấy trưởng phòng hiện tại của phòng ban này.
                </p>
              </div>
            )}

            {stepFormData.step_type !== 'EXTERNAL_SIGN' && stepFormData.assignment_type === 'position_in_department' && (
              <div className="space-y-2">
                <div className="space-y-2">
                  <Label>Chọn chức danh *</Label>
                  <Select value={stepFormData.assignment_position_id || undefined} onValueChange={(assignment_position_id) => setStepFormData({ ...stepFormData, assignment_position_id })}>
                    <SelectTrigger><SelectValue placeholder="-- Chọn chức danh --" /></SelectTrigger>
                    <SelectContent>
                    {positions?.map((position: any) => (
                      <SelectItem key={position.id} value={String(position.id)}>{position.name}</SelectItem>
                    ))}
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-xs text-muted-foreground">Tất cả người dùng đang hoạt động có chức danh này phải hoàn tất bước.</p>
              </div>
            )}

            {stepFormData.step_type !== 'EXTERNAL_SIGN' && stepFormData.assignment_type === 'direct_manager' && (
              <div className="text-sm text-muted-foreground p-3 bg-blue-50 rounded-md">
                Hệ thống sẽ lấy quản lý trực tiếp của người tạo tài liệu hoặc người gửi yêu cầu ký.
              </div>
            )}

            <div className="rounded-lg border bg-slate-50 px-4 py-3 text-sm"><strong>Cách hoàn thành:</strong> Tất cả người được gán</div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsStepDialogOpen(false)}>
              Hủy
            </Button>
            <Button
              onClick={() => addStepMutation.mutate()}
              disabled={!isStepFormValid || addStepMutation.isPending}
            >
              {addStepMutation.isPending ? 'Đang thêm...' : 'Thêm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Workflow Dialog */}
      <ConfirmDialog
        open={deleteWorkflowConfirm.open}
        onOpenChange={(open) => setDeleteWorkflowConfirm({ open, id: null })}
        onConfirm={confirmDeleteWorkflow}
        title="Xác nhận xóa quy trình"
        description="Bạn có chắc chắn muốn xóa vĩnh viễn quy trình này? Hành động này không thể hoàn tác."
        confirmText="Xóa quy trình"
        cancelText="Hủy bỏ"
        variant="danger"
        icon="trash"
      />

      {/* Confirm Delete Step Dialog */}
      <ConfirmDialog
        open={deleteStepConfirm.open}
        onOpenChange={(open) => setDeleteStepConfirm({ open, workflowId: null, stepId: null })}
        onConfirm={confirmDeleteStep}
        title="Xác nhận xóa bước"
        description="Bạn có chắc chắn muốn xóa bước này khỏi quy trình? Hành động này không thể hoàn tác."
        confirmText="Xóa bước"
        cancelText="Hủy bỏ"
        variant="danger"
        icon="trash"
      />
    </div>
  );
}

