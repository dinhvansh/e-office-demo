'use client';

import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/components/providers/auth-provider';
import { FlowTimeline } from '@/components/flow/FlowTimeline';
import { FlowActivities } from '@/components/flow/FlowActivities';
import SimplePDFViewer from '@/components/pdf/SimplePDFViewer';
import { Button } from '@/components/ui/button';
import { ArchiveX, ArrowLeft, Check, ChevronsUpDown, FileText, PenLine, RefreshCw, Share2, Trash2, History, UserRound, Info, XCircle, MoreHorizontal, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useDocumentRevisions } from '@/features/documents/hooks/useDocumentRevisions';
import { RevisionHistory } from '@/features/documents/components/RevisionHistory';
import { useI18n } from '@/components/providers/i18n-provider';
import { getDocumentStatusMeta } from '@/lib/status-localization';
import { StatusTag } from '@/components/ui/status-tag';
import { AsyncErrorState } from '@/components/ui/async-state';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { WorkflowRunHistory } from '@/components/workflow/WorkflowRunHistory';
import { SignRequestDiscussion } from '@/components/sign-requests/sign-request-discussion';
import { DossierAttachments } from '@/components/documents/dossier-attachments';
import { DocumentDownloadMenu } from '@/components/documents/document-download-menu';
import { DepartmentMultiSelect } from '@/components/documents/department-multi-select';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ComboboxSelect } from '@/components/ui/combobox-select';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { DashboardHeaderPortal as PageHeader } from '@/components/ui/dashboard-header-portal';
import { PreSubmitAssignments } from '@/components/dynamic-forms/pre-submit-assignments';
import { DocumentIntegrationStatus } from '@/components/dynamic-forms/document-integration-status';
import { DocumentFormContext } from '@/components/dynamic-forms/document-form-context';

type SharePermissionRecord = {
  id: number;
  permission_source: 'share' | 'baseline' | 'visibility';
  subject_type: 'user' | 'department' | 'position_in_department' | 'role';
  subject_id: number;
  scope_department_id: number;
  can_read: boolean;
  can_edit: boolean;
  can_approve: boolean;
  can_share: boolean;
  can_delete: boolean;
};

type ShareUserOption = {
  id: number;
  email: string;
  full_name?: string;
  avatar_url?: string | null;
};

type ShareDepartmentOption = {
  id: number;
  name: string;
};

type SharePositionOption = {
  id: number;
  name: string;
  code?: string;
  is_active?: boolean;
};

type EffectiveViewer = ShareUserOption & {
  department?: ShareDepartmentOption | null;
  position?: { id: number; name: string } | null;
  reasons: string[];
};

function getInitials(name?: string, email?: string) {
  const source = (name || email || '?').trim();
  return source
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

function UserShareCombobox({
  users,
  values,
  onChange,
}: {
  users: ShareUserOption[];
  values: string[];
  onChange: (values: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const selectedUsers = users.filter((user) => values.includes(String(user.id)));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} className="h-11 w-full justify-between px-3 font-normal">
          {selectedUsers.length > 0 ? (
            <span className="flex min-w-0 items-center gap-2">
              <span className="flex -space-x-2">{selectedUsers.slice(0, 3).map((user) => <UserAvatar key={user.id} user={user} />)}</span>
              <span className="min-w-0 truncate">Đã chọn {selectedUsers.length} người dùng</span>
            </span>
          ) : (
            <span className="text-muted-foreground">Chọn người dùng...</span>
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start" portalled={false}>
        <Command>
          <CommandInput placeholder="Tìm theo tên hoặc email..." />
          <CommandEmpty>Không tìm thấy người dùng phù hợp.</CommandEmpty>
          <CommandGroup className="max-h-64 overflow-y-auto p-1">
            {users.map((user) => (
              <CommandItem
                key={user.id}
                value={`${user.full_name || ''} ${user.email}`}
                onSelect={() => {
                  const userId = String(user.id);
                  onChange(values.includes(userId) ? values.filter((id) => id !== userId) : [...values, userId]);
                }}
                className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2.5"
              >
                <UserAvatar user={user} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{user.full_name || user.email}</span>
                  <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
                </span>
                <Check className={cn('h-4 w-4 text-primary', values.includes(String(user.id)) ? 'opacity-100' : 'opacity-0')} />
              </CommandItem>
            ))}
          </CommandGroup>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function UserAvatar({ user }: { user: ShareUserOption }) {
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-xs font-semibold text-primary">
      {user.avatar_url && !imageFailed ? (
        // The authenticated avatar endpoint is dynamic and already serves a small profile thumbnail.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.avatar_url} alt="" className="h-full w-full object-cover" onError={() => setImageFailed(true)} />
      ) : getInitials(user.full_name, user.email) || <UserRound className="h-4 w-4" />}
    </span>
  );
}

export default function DocumentFlowPage() {
  const params = useParams();
  const router = useRouter();
  const { fetchJson, user, tenant, hasPermission } = useAuth();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const documentId = params.id as string;
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [disposeDialogOpen, setDisposeDialogOpen] = useState(false);
  const [disposeReason, setDisposeReason] = useState('');
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [visibilityPermissionToRemove, setVisibilityPermissionToRemove] = useState<SharePermissionRecord | null>(null);
  const [viewersDialogOpen, setViewersDialogOpen] = useState(false);
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(false);
  const historyTab = useRef<HTMLButtonElement>(null);
  const collapseButton = useRef<HTMLButtonElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  function togglePanel(collapsed: boolean) {
    setRightPanelCollapsed(collapsed);
    requestAnimationFrame(() => (collapsed ? expandButton : collapseButton).current?.focus());
  }
  function showRevisions() {
    setRightPanelCollapsed(false);
    requestAnimationFrame(() => {
      historyTab.current?.focus();
      historyTab.current?.click();
      historyTab.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  const [shareForm, setShareForm] = useState({
    subject_type: 'user' as 'user' | 'department' | 'position_in_department',
    subject_id: '',
    subject_ids: [] as string[],
    scope_department_id: '',
    can_read: true,
    can_share: false,
  });

  // Fetch flow data with auto-refresh to show new signatures
  const { data: flowData, isLoading, isError, error: flowError, isFetching, refetch, dataUpdatedAt } = useQuery<any>({
    queryKey: ['document-flow', documentId, tenant?.id, user?.id],
    queryFn: async () => {
      try {
        return await fetchJson(`/documents/${documentId}/flow`);
      } catch (error) {
        const status = (error as { status?: number })?.status;
        if (!status || status >= 500 || status === 429) throw error;
        // archive:view grants read-only access to retained evidence even when
        // the role does not also carry operational documents:read.
        return fetchJson(`/archive/documents/${documentId}/flow`);
      }
    },
    refetchInterval: (query) => {
      // Auto-refresh every 10 seconds if document is in progress
      // Stop refreshing when completed or rejected
      const status = query.state.data?.document?.status;
      if (
        status === 'in_progress' ||
        status === 'pending' ||
        status === 'pending_signature' ||
        status === 'pending_approval'
      ) {
        return 10000; // 10 seconds
      }
      return false; // Stop auto-refresh
    },
    refetchOnWindowFocus: true, // Refresh when user returns to tab
  });

  const pdfUrl = useMemo(() => {
    const document = flowData?.document;
    if (typeof window !== 'undefined' && documentId && document) {
      if (!process.env.NEXT_PUBLIC_API_URL) {
        throw new Error('NEXT_PUBLIC_API_URL environment variable is required');
      }
      const apiUrl = process.env.NEXT_PUBLIC_API_URL;
      
      // Priority: Use signed_file_path if exists (progressive or completed)
      // This shows the latest PDF with signatures as they are added
      const hasSignedFile = document.signed_file_path;
      const endpoint = hasSignedFile ? 'view-signed' : 'view';
      
      // Add timestamp to force reload when signed_file_path changes
      // This prevents browser from showing cached old PDF
      const cacheBuster = hasSignedFile ? `?t=${dataUpdatedAt}` : '';
      
      const resource = document.status === 'archived'
        ? `archive/documents/${documentId}/${endpoint}`
        : `documents/${documentId}/${endpoint}`;
      return `${apiUrl}/${resource}${cacheBuster}`;
    }
    return '';
  }, [dataUpdatedAt, documentId, flowData]);

  const normalizedStatus = (flowData?.document?.status || '').toLowerCase();
  const isCompleted = normalizedStatus === 'completed';
  const isArchived = normalizedStatus === 'archived';
  const isReadOnly = isCompleted || isArchived;

  const revisions = useDocumentRevisions(documentId, Boolean(flowData?.document) && !isArchived);

  const { data: sharePermissionsData } = useQuery<{ permissions: SharePermissionRecord[] }>({
    queryKey: ['document-share-permissions', documentId],
    enabled: shareDialogOpen,
    queryFn: () => fetchJson(`/documents/${documentId}/permissions`),
  });

  const { data: shareUsersData } = useQuery<ShareUserOption[]>({
    queryKey: ['document-share-users'],
    enabled: shareDialogOpen && isCompleted,
    queryFn: () => fetchJson('/users/active'),
  });

  const { data: shareDepartmentsData } = useQuery<any>({
    queryKey: ['document-share-departments'],
    enabled: shareDialogOpen,
    queryFn: () => fetchJson('/departments'),
  });

  const { data: sharePositionsData } = useQuery<any>({
    queryKey: ['document-share-positions'],
    enabled: shareDialogOpen && isCompleted,
    queryFn: () => fetchJson('/positions'),
  });

  const { data: effectiveViewersData, isLoading: isLoadingEffectiveViewers } = useQuery<{ viewers: EffectiveViewer[] }>({
    queryKey: ['document-effective-viewers', documentId],
    enabled: shareDialogOpen || (viewersDialogOpen && isCompleted),
    queryFn: () => fetchJson(`/documents/${documentId}/access-viewers`),
  });

  const sharePermissions = (sharePermissionsData?.permissions || []).filter((item) => item.permission_source === 'share');
  const visibilityPermissions = (sharePermissionsData?.permissions || []).filter(
    (item) => item.permission_source === 'visibility' && item.subject_type === 'department',
  );
  const shareUsers = shareUsersData || [];
  const shareDepartments = Array.isArray(shareDepartmentsData)
    ? shareDepartmentsData
    : (shareDepartmentsData?.departments || shareDepartmentsData?.data?.departments || shareDepartmentsData?.data || []);
  const sharePositions = ((sharePositionsData?.positions || sharePositionsData?.data?.positions || sharePositionsData?.data || sharePositionsData || []) as SharePositionOption[])
    .filter((item) => item.is_active !== false);
  const effectiveViewers = effectiveViewersData?.viewers || [];

  const getShareSubjectLabel = (permission: SharePermissionRecord) => {
    if (permission.subject_type === 'user') {
      const match = shareUsers.find((item) => item.id === permission.subject_id);
      return match?.full_name || match?.email || `User #${permission.subject_id}`;
    }

    if (permission.subject_type === 'department') {
      const match = shareDepartments.find((item: ShareDepartmentOption) => item.id === permission.subject_id);
      return match?.name || `Phòng ban #${permission.subject_id}`;
    }

    if (permission.subject_type === 'position_in_department') {
      const position = sharePositions.find((item) => item.id === permission.subject_id);
      const department = shareDepartments.find((item: ShareDepartmentOption) => item.id === permission.scope_department_id);
      return `${position?.name || `Chức danh #${permission.subject_id}`} / ${department?.name || `Phòng ban #${permission.scope_department_id}`}`;
    }

    return `Đối tượng #${permission.subject_id}`;
  };

  const remindMutation = useMutation({
    mutationFn: async () => {
      const signRequestId = flowData?.document?.sign_request_id;
      if (!signRequestId) {
        throw new Error('Không tìm thấy luồng ký để nhắc nhở');
      }

      return fetchJson<{
        reminded: boolean;
        approvals_reminded: number;
        internal_signers_reminded: number;
        external_signers_reminded: number;
        total_reminded: number;
      }>(`/sign-requests/${signRequestId}/remind`, {
        method: 'POST',
      });
    },
    onSuccess: (result) => {
      toast.success(`Đã nhắc ${result.total_reminded} người đang chờ xử lý`);
      refetch();
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Không thể gửi nhắc nhở');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const signRequestId = flowData?.document?.sign_request_id;
      if (!signRequestId) {
        throw new Error('Không tìm thấy request để hủy');
      }

      return fetchJson(`/sign-requests/${signRequestId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({
          reason: cancelReason.trim(),
        }),
      });
    },
    onSuccess: () => {
      toast.success('Đã hủy request ký');
      setCancelDialogOpen(false);
      setCancelReason('');
      refetch();
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Không thể hủy request');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const signRequestId = flowData?.document?.sign_request_id;
      if (!signRequestId) throw new Error('Không tìm thấy request để xóa');
      await fetchJson(`/sign-requests/${signRequestId}`, { method: 'DELETE' });
      await fetchJson(`/documents/${documentId}`, { method: 'DELETE' });
    },
    onSuccess: () => { toast.success('Đã xóa request và tài liệu'); router.push('/sign-requests'); },
    onError: (error: any) => toast.error(error?.message || 'Không thể xóa request'),
  });

  const disposeMutation = useMutation({
    mutationFn: () => fetchJson(`/documents/${documentId}/archive`, {
      method: 'POST',
      body: JSON.stringify({ reason: disposeReason.trim() }),
    }),
    onSuccess: () => {
      toast.success('Đã thanh lý tài liệu và chuyển vào Lưu trữ');
      setDisposeDialogOpen(false);
      setDisposeReason('');
      router.push('/archive');
    },
    onError: (error: any) => toast.error(error?.message || 'Không thể thanh lý tài liệu'),
  });

  const grantShareMutation = useMutation({
    mutationFn: async () => {
      if (!isCompleted) {
        throw new Error('Chỉ được chia sẻ sau khi tài liệu hoàn thành');
      }

      const subjectIds = shareForm.subject_type === 'position_in_department'
        ? [shareForm.subject_id]
        : shareForm.subject_ids;
      if (subjectIds.length === 0) throw new Error('Vui lòng chọn đối tượng để chia sẻ');

      return Promise.all(subjectIds.map((subjectId) => fetchJson(`/documents/${documentId}/permissions`, {
        method: 'POST',
        body: JSON.stringify({
          permission_source: 'share',
          subject_type: shareForm.subject_type,
          subject_id: Number(subjectId),
          scope_department_id: shareForm.subject_type === 'position_in_department' ? Number(shareForm.scope_department_id) : undefined,
          can_read: shareForm.can_read,
          can_edit: false,
          can_approve: false,
          can_share: shareForm.can_share,
          can_delete: false,
        }),
      })));
    },
    onSuccess: async () => {
      toast.success('Đã chia sẻ tài liệu');
      setShareForm({
        subject_type: 'user',
        subject_id: '',
        subject_ids: [],
        scope_department_id: '',
        can_read: true,
        can_share: false,
      });
      await queryClient.invalidateQueries({ queryKey: ['document-share-permissions', documentId] });
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Không thể chia sẻ tài liệu');
    },
  });

  const revokeShareMutation = useMutation({
    mutationFn: async (permission: SharePermissionRecord) =>
      fetchJson(`/documents/${documentId}/permissions`, {
        method: 'DELETE',
        body: JSON.stringify({
          permission_source: 'share',
          subject_type: permission.subject_type,
          subject_id: permission.subject_id,
          scope_department_id: permission.subject_type === 'position_in_department' ? permission.scope_department_id : undefined,
        }),
      }),
    onSuccess: async () => {
      toast.success('Đã thu hồi chia sẻ');
      await queryClient.invalidateQueries({ queryKey: ['document-share-permissions', documentId] });
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Không thể thu hồi chia sẻ');
    },
  });

  const revokeVisibilityMutation = useMutation({
    mutationFn: async (permission: SharePermissionRecord) =>
      fetchJson(`/documents/${documentId}/permissions`, {
        method: 'DELETE',
        body: JSON.stringify({
          permission_source: 'visibility',
          subject_type: 'department',
          subject_id: permission.subject_id,
        }),
      }),
    onSuccess: async () => {
      toast.success('Đã xóa phòng ban khỏi phạm vi hiển thị');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['document-share-permissions', documentId] }),
        queryClient.invalidateQueries({ queryKey: ['document-effective-viewers', documentId] }),
        queryClient.invalidateQueries({ queryKey: ['document-flow', documentId] }),
        queryClient.invalidateQueries({ queryKey: ['documents'] }),
      ]);
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Không thể cập nhật phạm vi hiển thị');
    },
  });



  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  const errorStatus = (flowError as { status?: number } | null)?.status;
  const lostAccess = errorStatus === 401 || errorStatus === 403 || errorStatus === 404;
  if (isError && (!flowData?.document || lostAccess)) return <AsyncErrorState message="Không thể tải tài liệu" onRetry={() => void refetch()} />;
  if (!flowData?.document) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <p className="text-gray-500 mb-4">Không tìm thấy tài liệu</p>
        <Button onClick={() => router.back()}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          Quay lại
        </Button>
      </div>
    );
  }

  const document = flowData?.document;
  const steps = flowData?.steps || [];
  const activities = flowData?.activities || [];
  const can_approve = flowData?.can_approve;
  const can_sign = flowData?.can_sign;
  const canManageSignRequest = Boolean(flowData?.can_manage_sign_request && flowData?.document?.sign_request_id);
  const canRemind = canManageSignRequest && ['pending_approval', 'pending_signature', 'in_progress', 'pending'].includes(document.status);
  const canCancel = canManageSignRequest && ['pending_approval', 'pending_signature', 'in_progress'].includes(document.status);
  const canDelete = canManageSignRequest && ['draft', 'cancelled'].includes(document.status);
  const canDispose = isCompleted && Boolean(flowData?.can_share);
  const canShareCompletedDocument = isCompleted && Boolean(flowData?.can_share);
  const canViewCompletedDocument = isCompleted;
  const canManageDocumentPermissions = Boolean(flowData?.can_share);
  const hasWorkflowSteps = steps.length > 0;

  const progress = flowData.status_summary?.progress;
  const status = getDocumentStatusMeta(document.status, t);
  const viewed = !isArchived && !revisions.isError ? revisions.data?.revisions?.find(item => item.id === document.id) : undefined;
  const note = viewed?.revision_comment || document.revision_comment;
  const canDownload = isArchived || flowData.can_download === true;
  const hasMenu = canDispose || canRemind || canManageDocumentPermissions || canViewCompletedDocument || canCancel || canDelete;

  const flowHeaderActions = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button variant="ghost" size="sm" onClick={() => router.back()} className="h-9 px-3 text-sm"><ArrowLeft className="mr-2 h-4 w-4" />Quay lại</Button>
      {canDownload && <DocumentDownloadMenu documentId={Number(documentId)} documentNumber={document.document_number}
        originalFileName={document.original_file_name} status={document.status} signedFilePath={document.signed_file_path} archived={isArchived} />}
      {hasMenu && <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild><Button variant="outline" size="icon" className="h-9 w-9" aria-label="Thêm thao tác"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {canDispose ? <DropdownMenuItem className="text-amber-700" onClick={() => setDisposeDialogOpen(true)} disabled={disposeMutation.isPending}><ArchiveX className="mr-2 h-4 w-4" />{disposeMutation.isPending ? 'Đang thanh lý...' : 'Thanh lý tài liệu'}</DropdownMenuItem> : null}
          {canManageSignRequest && document.status === 'draft' ? <DropdownMenuItem onClick={() => router.push(`/sign-requests/${document.sign_request_id}/editor`)}><PenLine className="mr-2 h-4 w-4" />Thiết lập vị trí ký</DropdownMenuItem> : null}
          {canRemind ? <DropdownMenuItem onClick={() => remindMutation.mutate()} disabled={remindMutation.isPending}><RefreshCw className={`mr-2 h-4 w-4 ${remindMutation.isPending ? 'animate-spin' : ''}`} />Nhắc nhở</DropdownMenuItem> : null}
          {canManageDocumentPermissions ? <DropdownMenuItem onClick={() => setShareDialogOpen(true)}><Share2 className="mr-2 h-4 w-4" />Quyền tài liệu</DropdownMenuItem> : null}
          {!canShareCompletedDocument && canViewCompletedDocument ? <DropdownMenuItem onClick={() => setViewersDialogOpen(true)}><Info className="mr-2 h-4 w-4" />Quyền xem</DropdownMenuItem> : null}
          {isCompleted && flowData?.can_view_audit ? <DropdownMenuItem onClick={() => router.push(`/audit/${documentId}`)}><History className="mr-2 h-4 w-4" />Log tài liệu</DropdownMenuItem> : null}
          {(canCancel || canDelete) ? <DropdownMenuSeparator /> : null}
          {canCancel ? <DropdownMenuItem className="text-red-600" onClick={() => setCancelDialogOpen(true)} disabled={cancelMutation.isPending}><XCircle className="mr-2 h-4 w-4" />Hủy request</DropdownMenuItem> : null}
          {canDelete ? <DropdownMenuItem className="text-red-600" onClick={() => setDeleteConfirmOpen(true)} disabled={deleteMutation.isPending}><Trash2 className="mr-2 h-4 w-4" />Xóa request</DropdownMenuItem> : null}
        </DropdownMenuContent>
      </DropdownMenu>}
    </div>
  );

  return (
    <div className="space-y-3">
      <PageHeader icon={FileText} iconColor="text-purple-600" mobileTitle="Tài liệu" title={document.title || document.original_file_name || 'Tài liệu'} description={`${document.document_number || `#${document.id}`} · ${document.document_type || 'Chưa phân loại'}`} actions={flowHeaderActions} />
      {isError && <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <span>Chưa thể cập nhật tài liệu. Bạn đang xem dữ liệu đã tải trước đó.</span>
        <Button size="sm" variant="outline" className="ml-auto" disabled={isFetching} onClick={() => void refetch()}>
          {isFetching ? 'Đang cập nhật…' : 'Thử lại'}
        </Button>
      </div>}
      <section aria-label="Thông tin tài liệu" className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border bg-white px-3 py-2.5 text-sm sm:px-4">
        <div className="w-full font-semibold [overflow-wrap:anywhere] sm:hidden">{document.title || document.original_file_name}</div>
        <StatusTag status={status.label} variant={status.variant} />
        <span className="text-xs text-slate-600 [overflow-wrap:anywhere] sm:hidden">{document.document_number || '#' + document.id}</span>
        {viewed && <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 rounded-lg px-2 text-xs" onClick={showRevisions} aria-label="Mở lịch sử phiên bản">
          <History size={14} />v{viewed.revision_no}{viewed.is_current ? ' · Bản hiện hành' : viewed.is_superseded ? ' · Đã thay thế' : ''}</Button>}
        {document.owner?.name && <span className="text-xs text-slate-600 [overflow-wrap:anywhere]">Người tạo · {document.owner.name}</span>}
        {progress?.total > 0 && <span className="text-xs font-medium text-slate-700 sm:ml-auto">
          {progress.completed}/{progress.total} {progress.kind === 'approval' ? 'bước đã phê duyệt' : 'người đã ký'}
        </span>}
        {note && <p className="w-full border-t pt-2 text-xs text-slate-600 [overflow-wrap:anywhere]">Ghi chú thay thế · {note}</p>}
      </section>

      {canManageSignRequest && document.status === 'draft' && document.sign_request_id ? <div className="min-w-0 empty:hidden"><PreSubmitAssignments signRequestId={document.sign_request_id} /></div> : null}
      <div className="min-w-0 empty:hidden"><DocumentFormContext documentId={Number(documentId)} /></div>
      {hasPermission('integration_reference:read_all') ? <div className="min-w-0 empty:hidden"><DocumentIntegrationStatus documentId={Number(documentId)} /></div> : null}

      {/* Main Content */}
      <div className="min-w-0 pb-4">
        <div className={cn(
          "grid grid-cols-1 overflow-hidden rounded-xl border bg-white shadow-sm",
          rightPanelCollapsed
            ? "xl:grid-cols-[minmax(0,1fr)_48px]"
            : "xl:grid-cols-[minmax(0,1fr)_390px]",
        )}>
          {/* Main document workspace */}
          <section aria-label="Bản xem trước PDF" className="min-w-0 bg-slate-100 p-1.5 sm:p-3">
            {pdfUrl && (
              <SimplePDFViewer 
                key={`${documentId}-${flowData?.document?.signed_file_path || 'original'}`}
                pdfUrl={pdfUrl} 
              />
            )}
          </section>

          <aside className="min-w-0 border-t bg-white [overflow-wrap:anywhere] xl:border-l xl:border-t-0">
            {rightPanelCollapsed && <div className="hidden justify-center pt-2 xl:flex">
              <Button variant="ghost" size="icon" ref={expandButton} onClick={() => togglePanel(false)} aria-label="Mở bảng thông tin"><PanelRightOpen size={16} /></Button>
            </div>}
            <Tabs key={documentId} defaultValue="details" className={cn("min-w-0", rightPanelCollapsed && "xl:hidden")}>
              <div className="flex items-center gap-2 border-b p-2">
                <TabsList className="grid min-w-0 flex-1 grid-cols-2">
                  <TabsTrigger value="details">{hasWorkflowSteps ? 'Quy trình' : 'Thông tin'}</TabsTrigger>
                  <TabsTrigger value="history" ref={historyTab}>Lịch sử</TabsTrigger>
                </TabsList>
                <Button variant="ghost" size="icon" className="hidden xl:inline-flex" ref={collapseButton} onClick={() => togglePanel(true)} aria-label="Thu gọn bảng thông tin"><PanelRightClose size={16} /></Button>
              </div>
              <TabsContent value="details" forceMount className="m-0 space-y-3 p-3 data-[state=inactive]:hidden xl:max-h-[max(608px,calc(100vh-214px))] xl:overflow-y-auto">
                {hasWorkflowSteps && <FlowTimeline steps={steps} canApprove={can_approve} canSign={can_sign} currentUserId={user?.id} embedded />}
                {!isArchived && document.sign_request_id && <SignRequestDiscussion signRequestId={document.sign_request_id} activeApprovalId={flowData.active_approval_id} documentId={Number(documentId)} readOnly={isReadOnly} />}
                {!isArchived ? <DossierAttachments canDownload={flowData.can_download === true} documentId={Number(documentId)} readOnly={isReadOnly} />
                  : <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Tài liệu đã thanh lý. Bạn có thể xem, tải xuống và kiểm tra lịch sử.</p>}
              </TabsContent>
              <TabsContent value="history" className="m-0 space-y-4 p-4 xl:max-h-[max(608px,calc(100vh-214px))] xl:overflow-y-auto">
                {!isArchived && <RevisionHistory documentId={document.id} query={revisions} />}
                <WorkflowRunHistory runs={flowData.workflow_runs} />
                <section><h2 className="mb-2 text-sm font-semibold">Hoạt động</h2><FlowActivities activities={activities} /></section>
              </TabsContent>
            </Tabs>
          </aside>
        </div>
      </div>

      <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Hủy yêu cầu ký</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Request sẽ bị hủy cho toàn bộ người tham gia. Lịch sử xử lý vẫn được giữ lại.
            </p>
            <Textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Nhập lý do hủy request"
              rows={4}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setCancelDialogOpen(false);
                setCancelReason('');
              }}
            >
              Đóng
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-700"
              disabled={cancelMutation.isPending || !cancelReason.trim()}
              onClick={() => cancelMutation.mutate()}
            >
              {cancelMutation.isPending ? 'Đang hủy...' : 'Xác nhận hủy'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={viewersDialogOpen} onOpenChange={setViewersDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Người đang có quyền xem</DialogTitle>
          </DialogHeader>
          {isLoadingEffectiveViewers ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Đang kiểm tra quyền xem hiệu lực...</p>
          ) : effectiveViewers.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Chưa có người dùng nào được cấp quyền xem.</p>
          ) : (
            <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
              {effectiveViewers.map((viewer) => (
                <div key={viewer.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
                  <UserAvatar user={viewer} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{viewer.full_name || viewer.email}</p>
                    <p className="truncate text-xs text-muted-foreground">{viewer.email}{viewer.department?.name ? ` · ${viewer.department.name}` : ''}</p>
                  </div>
                  <Badge variant="outline" className="shrink-0">Có quyền xem</Badge>
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewersDialogOpen(false)}>Đóng</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={shareDialogOpen} onOpenChange={setShareDialogOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Quyền xem tài liệu</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-sm text-blue-700">
              Phạm vi phòng ban được đặt khi tạo tài liệu. Nếu xóa phòng ban cuối cùng, tài liệu sẽ chuyển sang <strong>Riêng tư</strong>.
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm font-medium">Phòng ban được phép xem</div>
                <Badge variant="secondary">{visibilityPermissions.length} phòng ban</Badge>
              </div>
              {visibilityPermissions.length === 0 ? (
                <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">Tài liệu không có quyền xem theo phòng ban.</p>
              ) : (
                <div className="space-y-2">
                  {visibilityPermissions.map((permission) => (
                    <div key={permission.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{getShareSubjectLabel(permission)}</p>
                        <p className="text-xs text-muted-foreground">Xem và tải xuống</p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Xóa quyền của ${getShareSubjectLabel(permission)}`}
                        className="shrink-0 hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setVisibilityPermissionToRemove(permission)}
                        disabled={revokeVisibilityMutation.isPending}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {!isCompleted && (
              <div className="space-y-3 border-t pt-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-sm font-medium">Người hiện có quyền xem</div>
                  <Badge variant="outline">{effectiveViewers.length} người</Badge>
                </div>
                {isLoadingEffectiveViewers ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">Đang kiểm tra quyền hiệu lực...</p>
                ) : effectiveViewers.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">Chưa có người dùng nào được cấp quyền xem.</p>
                ) : (
                  <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {effectiveViewers.map((viewer) => (
                      <div key={viewer.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
                        <UserAvatar user={viewer} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{viewer.full_name || viewer.email}</p>
                          <p className="truncate text-xs text-muted-foreground">{viewer.email}{viewer.department?.name ? ` · ${viewer.department.name}` : ''}</p>
                        </div>
                        <Badge variant="outline" className="shrink-0">Có quyền xem</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {isCompleted && <>
            <div className="border-t pt-4" />
            <div className="rounded-lg border border-green-100 bg-green-50 px-3 py-2 text-sm text-green-700">
              Tài liệu đã hoàn thành có thể chia sẻ thêm. Quyền mặc định là <strong>xem và tải xuống</strong>.
            </div>

            <div className="space-y-2">
              <div className="text-sm font-medium">Loại đối tượng</div>
              <ComboboxSelect
                value={shareForm.subject_type}
                onChange={(value) =>
                  setShareForm((current) => ({
                    ...current,
                    subject_type: value as 'user' | 'department' | 'position_in_department',
                    subject_id: '',
                    subject_ids: [],
                    scope_department_id: '',
                  }))
                }
                options={[
                  { value: 'user', label: 'Người dùng' },
                  { value: 'department', label: 'Phòng ban' },
                  { value: 'position_in_department', label: 'Chức danh trong phòng ban' },
                ]}
                searchPlaceholder="Tìm loại đối tượng..."
                portalled={false}
              />
            </div>

            {shareForm.subject_type === 'user' && (
              <div className="space-y-2">
                <div className="text-sm font-medium">Người dùng</div>
                <UserShareCombobox
                  users={shareUsers}
                  values={shareForm.subject_ids}
                  onChange={(values) => setShareForm((current) => ({ ...current, subject_ids: values }))}
                />
              </div>
            )}

            {shareForm.subject_type === 'department' && (
              <div className="space-y-2">
                <div className="text-sm font-medium">Phòng ban</div>
                <DepartmentMultiSelect
                  departments={shareDepartments}
                  values={shareForm.subject_ids.map(Number)}
                  onChange={(values) => setShareForm((current) => ({ ...current, subject_ids: values.map(String) }))}
                />
              </div>
            )}

            {shareForm.subject_type === 'position_in_department' && (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <div className="text-sm font-medium">Phòng ban</div>
                  <ComboboxSelect
                    value={shareForm.scope_department_id}
                    onChange={(value) => setShareForm((current) => ({ ...current, scope_department_id: String(value) }))}
                    options={shareDepartments.map((department: ShareDepartmentOption) => ({ value: String(department.id), label: department.name }))}
                    placeholder="Chọn phòng ban..."
                    searchPlaceholder="Tìm phòng ban..."
                    portalled={false}
                  />
                </div>
                <div className="space-y-2">
                  <div className="text-sm font-medium">Chức danh</div>
                  <ComboboxSelect
                    value={shareForm.subject_id}
                    onChange={(value) => setShareForm((current) => ({ ...current, subject_id: String(value) }))}
                    options={sharePositions.map((position) => ({ value: String(position.id), label: `${position.name}${position.code ? ` (${position.code})` : ''}` }))}
                    placeholder="Chọn chức danh..."
                    searchPlaceholder="Tìm chức danh..."
                    portalled={false}
                  />
                </div>
              </div>
            )}

            <div className="space-y-3">
              <div className="text-sm font-medium">Quyền chia sẻ</div>
              <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={shareForm.can_read}
                  onChange={(event) => setShareForm((current) => ({ ...current, can_read: event.target.checked }))}
                  className="h-4 w-4"
                />
                <span>Xem và tải xuống</span>
              </label>
              <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={shareForm.can_share}
                  onChange={(event) => setShareForm((current) => ({ ...current, can_share: event.target.checked }))}
                  className="h-4 w-4"
                />
                <span>Quyền chia sẻ</span>
              </label>
            </div>

            <div className="space-y-3">
              <div className="text-sm font-medium">Đã chia sẻ</div>
              <Tabs defaultValue="shared">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="shared">Đã chia sẻ ({sharePermissions.length})</TabsTrigger>
                  <TabsTrigger value="viewers">Đang xem ({effectiveViewers.length})</TabsTrigger>
                </TabsList>
                <TabsContent value="shared" className="mt-3">
              {sharePermissions.length === 0 ? (
                <div className="text-sm text-muted-foreground">Tài liệu này chưa có bản chia sẻ nào.</div>
              ) : (
                <div className="space-y-2">
                  {sharePermissions.map((permission) => (
                    <div key={permission.id} className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 p-3">
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {permission.subject_type === 'user' && (() => {
                            const user = shareUsers.find((item) => item.id === permission.subject_id);
                            return user ? <UserAvatar user={user} /> : <UserRound className="h-5 w-5 text-muted-foreground" />;
                          })()}
                          <div className="min-w-0">
                            <span className="block truncate text-sm font-medium">{getShareSubjectLabel(permission)}</span>
                            {permission.subject_type === 'user' && (() => {
                              const user = shareUsers.find((item) => item.id === permission.subject_id);
                              return user?.email ? <span className="block truncate text-xs text-muted-foreground">{user.email}</span> : null;
                            })()}
                          </div>
                          <Badge variant="secondary">{permission.subject_type === 'department' ? 'Phòng ban' : permission.subject_type === 'user' ? 'Người dùng' : 'Chức danh'}</Badge>
                        </div>
                        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                          {permission.can_read && <Badge variant="outline">Xem và tải xuống</Badge>}
                          {permission.can_share && <Badge variant="outline">Quyền chia sẻ</Badge>}
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => revokeShareMutation.mutate(permission)}
                        disabled={revokeShareMutation.isPending}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
                </TabsContent>
                <TabsContent value="viewers" className="mt-3">
                  {isLoadingEffectiveViewers ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">Đang kiểm tra quyền xem hiệu lực...</p>
                  ) : effectiveViewers.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">Chưa có người dùng nào được cấp quyền xem.</p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                      {effectiveViewers.map((viewer) => (
                        <div key={viewer.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
                          <UserAvatar user={viewer} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{viewer.full_name || viewer.email}</p>
                            <p className="truncate text-xs text-muted-foreground">{viewer.email}{viewer.department?.name ? ` · ${viewer.department.name}` : ''}</p>
                          </div>
                          <Badge variant="outline" className="shrink-0">Có quyền xem</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </div>
            </>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShareDialogOpen(false)}>
              Đóng
            </Button>
            {isCompleted && <Button
              onClick={() => grantShareMutation.mutate()}
              disabled={
                grantShareMutation.isPending ||
                (shareForm.subject_type === 'position_in_department'
                  ? !shareForm.subject_id
                  : shareForm.subject_ids.length === 0) ||
                !shareForm.can_read ||
                (shareForm.subject_type === 'position_in_department' && !shareForm.scope_department_id)
              }
            >
              {grantShareMutation.isPending ? 'Đang chia sẻ...' : 'Chia sẻ'}
            </Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={disposeDialogOpen} onOpenChange={setDisposeDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Thanh lý tài liệu</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Tài liệu sẽ được chuyển vào Lưu trữ. PDF đã ký, certificate, hash và toàn bộ lịch sử xử lý vẫn được giữ nguyên.
            </p>
            <Textarea
              value={disposeReason}
              onChange={(event) => setDisposeReason(event.target.value)}
              placeholder="Nhập lý do thanh lý tài liệu"
              rows={4}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setDisposeDialogOpen(false); setDisposeReason(''); }}>
              Đóng
            </Button>
            <Button
              className="bg-amber-600 hover:bg-amber-700"
              disabled={disposeMutation.isPending || disposeReason.trim().length < 3}
              onClick={() => disposeMutation.mutate()}
            >
              {disposeMutation.isPending ? 'Đang thanh lý...' : 'Xác nhận thanh lý'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={Boolean(visibilityPermissionToRemove)}
        onOpenChange={(open) => { if (!open) setVisibilityPermissionToRemove(null); }}
        onConfirm={() => {
          if (visibilityPermissionToRemove) revokeVisibilityMutation.mutate(visibilityPermissionToRemove);
        }}
        title="Xóa quyền xem của phòng ban?"
        description={visibilityPermissionToRemove
          ? `${getShareSubjectLabel(visibilityPermissionToRemove)} sẽ không còn được xem tài liệu theo phạm vi phòng ban. Nếu đây là phòng ban cuối cùng, tài liệu sẽ chuyển sang Riêng tư.`
          : ''}
        confirmText="Xóa quyền"
      />
      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        onConfirm={() => deleteMutation.mutate()}
        title="Xóa request"
        description="Request và tài liệu liên quan sẽ bị xóa. Hành động này không thể hoàn tác."
        confirmText="Xóa request"
        cancelText="Hủy bỏ"
        variant="danger"
        icon="trash"
      />
    </div>
  );
}
