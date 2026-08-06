"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import dayjs from "dayjs";
import { ChangeEvent, KeyboardEvent, MouseEvent, useState, useEffect, useMemo } from "react";
import { Archive, Download, Eye, FileText, FileType2, FolderArchive, Search, Send, Trash2, Upload, XCircle, GitBranch } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { DocumentRecord, DocumentType } from "@/lib/types";
import { DashboardHeaderPortal as PageHeader } from "@/components/ui/dashboard-header-portal";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusTag } from "@/components/ui/status-tag";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { SelectWithIcon } from "@/components/ui/select-with-icon";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WorkflowPreview } from "@/components/workflow/WorkflowPreview";
import { WorkflowCustomizer } from "@/components/workflow/WorkflowCustomizer";
import { AdhocWorkflowBuilder } from "@/components/workflow/AdhocWorkflowBuilder";
import { AddRecipientsDialog } from "@/components/sign-requests/AddRecipientsDialog";
import { SignersSection, Signer } from "@/components/documents/SignersSection";
import { CCEmailsSection } from "@/components/documents/CCEmailsSection";
import { AttachmentsSection } from "@/components/documents/AttachmentsSection";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MoreVertical } from "lucide-react";
import { useDestructiveConfirmation } from "@/components/providers/destructive-confirmation-provider";
import { AsyncErrorState } from "@/components/ui/async-state";
import { getDocumentLifecycleActions } from "@/lib/document-lifecycle";
import { cn } from "@/lib/utils";
import { useI18n } from "@/components/providers/i18n-provider";
import { getDocumentStatusMeta } from "@/lib/status-localization";

const getDocumentTypeName = (document: DocumentRecord): string | null => {
  if (typeof document.document_type === "string") return document.document_type;
  return document.document_type?.name || null;
};

const getExpirationLabel = (document: DocumentRecord) => {
  if (!document.expiration_date) {
    return { label: 'Không thời hạn', className: 'text-muted-foreground' };
  }

  const formattedDate = dayjs(document.expiration_date).format('DD/MM/YYYY');
  if (document.validity_status === 'expired') {
    return { label: `Đã hết hạn · ${formattedDate}`, className: 'font-medium text-destructive' };
  }
  if (document.validity_status === 'expiring_soon') {
    return { label: `Sắp hết · ${formattedDate}`, className: 'font-medium text-amber-700' };
  }
  return { label: formattedDate, className: 'text-foreground' };
};

export default function DocumentsPage() {
  const { fetchJson, hasPermission } = useAuth();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const router = useRouter();
  const canReadDocuments = hasPermission("documents:read");
  const canCreateDocuments = hasPermission("documents:create");
  const canUpdateDocuments = hasPermission("documents:update");
  const canDeleteDocuments = hasPermission("documents:delete");
  const confirmDestructive = useDestructiveConfirmation();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState("");
  const [selectedDocumentTypeId, setSelectedDocumentTypeId] = useState<number | null>(null);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<number | null>(null);
  const [visibilityScope, setVisibilityScope] = useState("public");
  const [effectiveDate, setEffectiveDate] = useState('');
  const [expirationDate, setExpirationDate] = useState('');
  const [customizedSteps, setCustomizedSteps] = useState<any[] | null>(null);
  const [adhocSteps, setAdhocSteps] = useState<any[] | null>(null);
  const [intakeMode, setIntakeMode] = useState<'new' | 'revision'>('new');
  const [revisionSearch, setRevisionSearch] = useState('');
  const [revisionSource, setRevisionSource] = useState<DocumentRecord | null>(null);
  const [revisionComment, setRevisionComment] = useState('');
  
  // Recipients dialog state
  const [showRecipientsDialog, setShowRecipientsDialog] = useState(false);
  const [pendingDocument, setPendingDocument] = useState<DocumentRecord | null>(null);

  // Inline recipients, CC, and attachments state
  const [signers, setSigners] = useState<Signer[]>([]);
  const [ccEmails, setCcEmails] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<File[]>([]);

  // Pagination state
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  
  // Filter and search state
  // Repository documents are normally ACTIVE; signed/approved documents are
  // COMPLETED. Showing both is necessary to make a revision chain visible.
  const statusFilter = '';
  const [searchQuery, setSearchQuery] = useState('');
  const [documentTypeFilter, setDocumentTypeFilter] = useState<string>('all');

  const { data: documentsData, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["documents", page, limit, statusFilter, searchQuery, documentTypeFilter],
    enabled: canReadDocuments,
    queryFn: async () => {
      let url = `/documents?page=${page}&limit=${limit}&current_only=true`;
      if (searchQuery) {
        url += `&search=${encodeURIComponent(searchQuery)}`;
      }
      if (documentTypeFilter && documentTypeFilter !== 'all') {
        url += `&document_type_id=${documentTypeFilter}`;
      }
      const data = await fetchJson<{ 
        documents: DocumentRecord[];
        pagination?: {
          page: number;
          limit: number;
          total: number;
          totalPages: number;
        };
      }>(url);
      return data;
    },
  });

  const documents = documentsData?.documents || [];
  const pagination = documentsData?.pagination;

  const { data: documentTypesData } = useQuery({
    queryKey: ["document-types"],
    enabled: canReadDocuments || canCreateDocuments,
    queryFn: async () => {
      return fetchJson<DocumentType[]>("/document-types").catch(() => []);
    },
  });

  const { data: creatableDocumentTypesData } = useQuery({
    queryKey: ["document-types", "create-purpose"],
    enabled: canCreateDocuments,
    queryFn: async () => {
      return fetchJson<DocumentType[]>("/document-types?purpose=create").catch(() => []);
    },
  });

  const { data: workflowsData } = useQuery({
    queryKey: ["workflows"],
    enabled: canCreateDocuments,
    queryFn: async () => {
      const data: any = await fetchJson("/workflows");
      // Handle both response formats
      return Array.isArray(data) ? data : (data?.workflows || []);
    },
  });

  const { data: revisionSourcesData, isFetching: isFetchingRevisionSources } = useQuery({
    queryKey: ['document-revision-sources', 'repository', revisionSearch],
    enabled: canReadDocuments && intakeMode === 'revision',
    queryFn: async () => fetchJson<{ documents: DocumentRecord[] }>(`/documents/revision-sources?mode=repository&search=${encodeURIComponent(revisionSearch)}`),
  });
  const revisionSources = revisionSourcesData?.documents || [];

  // Fetch external organizations once at parent level
  const { data: externalOrgs } = useQuery({
    queryKey: ["external-orgs"],
    enabled: canCreateDocuments,
    queryFn: async () => {
      return fetchJson<any>("/external-orgs")
        .then((response) => (Array.isArray(response) ? response : []))
        .catch(() => []);
    },
  });


  // This screen is the managed document repository, not the signing intake.
  // Types with approval or signing requirements must go through /sign-requests/create.
  const activeDocumentTypes = useMemo(
    () => (creatableDocumentTypesData ?? []).filter((type) => type.is_active && !type.require_approval && !type.require_digital_signing),
    [creatableDocumentTypesData],
  );
  const activeWorkflows = Array.isArray(workflowsData) ? workflowsData.filter((wf) => wf.is_active) : [];

  const selectedDocType = activeDocumentTypes.find((type) => type.id === selectedDocumentTypeId) || null;
  const workflowMode = !selectedDocType
    ? null
    : !selectedDocType.require_approval
      ? 'no_approval'
      : !selectedDocType.default_workflow_id
        ? 'adhoc'
        : !selectedDocType.allow_workflow_override
          ? 'strict'
          : 'flexible';

  // Map document types to options with icons
  const getDocumentTypeIcon = (code: string) => {
    const iconMap: Record<string, string> = {
      CV_DEN: '📄',
      CV_DI: '📤',
      HOP_DONG: '📋',
      QUYET_DINH: '📜',
      THONG_BAO: '📢',
      BIEN_BAN: '📝',
      DE_XUAT: '💡',
      BAO_CAO: '📊',
    };
    return iconMap[code] || '📄';
  };

  const documentTypeOptions = activeDocumentTypes.map((type) => ({
    value: type.id,
    label: `${type.name} (${type.code})`,
    icon: getDocumentTypeIcon(type.code),
  }));

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile) {
        throw new Error("Vui lòng chọn file PDF");
      }
      if (!selectedDocumentTypeId) {
        throw new Error("Vui lòng chọn loại văn bản");
      }
      
      // Validate signers if digital signing is required
      if (selectedDocType?.require_digital_signing && signers.length > 0) {
        const hasEmptySigners = signers.some(s => !s.email || !s.name);
        if (hasEmptySigners) {
          throw new Error("Vui lòng điền đầy đủ thông tin người ký");
        }
      }
      
      const base64 = await fileToBase64(selectedFile);
      const payload: any = {
        file_name: fileName || selectedFile.name,
        file_base64: base64,
        document_type_id: selectedDocumentTypeId,
        visibility_scope: visibilityScope,
        effective_date: effectiveDate || undefined,
        expiration_date: expirationDate || undefined,
        intake_mode: intakeMode,
        source_document_id: intakeMode === 'revision' ? revisionSource?.id : undefined,
        revision_comment: intakeMode === 'revision' ? revisionComment.trim() || undefined : undefined,
      };

      if (intakeMode === 'revision' && !revisionSource) {
        throw new Error('Vui lòng chọn tài liệu gốc để tạo phiên bản mới');
      }
      
      // Add workflow data based on mode
      if (workflowMode === 'strict' && selectedDocType?.default_workflow_id) {
        // Strict mode: use default workflow (backend will auto-create signers)
        payload.workflow_id = selectedDocType.default_workflow_id;
      } else if (workflowMode === 'flexible' && selectedDocType?.default_workflow_id) {
        // Flexible mode: use default workflow but allow customization
        payload.workflow_id = selectedDocType.default_workflow_id;
        if (customizedSteps && customizedSteps.length > 0) {
          payload.customized_steps = customizedSteps;
        }
      } else if (workflowMode === 'adhoc' && adhocSteps && adhocSteps.length > 0) {
        // Ad-hoc mode: create new workflow
        payload.adhoc_steps = adhocSteps;
      }
      
      // Add signers if provided
      if (signers.length > 0) {
        payload.signers = signers.map(s => ({
          email: s.email,
          name: s.name,
          order: s.order,
          type: s.type,
          external_org_id: s.externalOrgId,
        }));
      }
      
      // Add CC emails if provided
      if (ccEmails.length > 0) {
        payload.cc_emails = ccEmails;
      }

      // Add attachments if provided
      if (attachments.length > 0) {
        const attachmentPromises = attachments.map(async (file) => ({
          file_name: file.name,
          file_base64: await fileToBase64(file),
          file_type: file.type,
        }));
        payload.attachments = await Promise.all(attachmentPromises);
      }
      
      const response = await fetchJson<{ document: DocumentRecord }>("/documents", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      
      return response.document;
    },
    onSuccess: (document) => {

      
      setSelectedFile(null);
      setFileName("");
      setSelectedDocumentTypeId(null);
      setSelectedWorkflowId(null);
      setVisibilityScope("public");
      setSigners([]);
      setCcEmails([]);
      setAttachments([]);
      toast.success("Tải tài liệu thành công!");
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      
      // ✨ Auto-redirect to editor if document requires signing
      if (document.sign_request_id) {
        toast.info("Đang chuyển đến màn hình thêm chữ ký...");
        setTimeout(() => {
          router.push(`/sign-requests/${document.sign_request_id}/editor`);
        }, 1000);
      } else {
      }
    },
    onError: (error: any) => {
      const message = typeof error === 'string' ? error : error?.message || 'Có lỗi xảy ra';
      toast.error(`Lỗi: ${message}`);
    },
  });

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setSelectedFile(file ?? null);
    setFileName(file?.name ?? "");
  };


  const deleteMutation = useMutation({
    mutationFn: (id: number) => fetchJson(`/documents/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("documents.lifecycle.deleteSuccess"));
      queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (error: any) => {
      const message = typeof error === 'string' ? error : error?.message || 'Có lỗi xảy ra';
      toast.error(`Lỗi: ${message}`);
    },
  });

  const submitForApprovalMutation = useMutation({
    mutationFn: (id: number) => fetchJson(`/documents/${id}/submit-for-approval`, { 
      method: "POST",
      body: JSON.stringify({})
    }),
    onSuccess: () => {
      toast.success("Đã trình duyệt tài liệu thành công!");
      queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (error: any) => {
      const message = typeof error === 'string' ? error : error?.message || 'Có lỗi xảy ra';
      toast.error(`Lỗi: ${message}`);
    },
  });

  const [submitApprovalDialog, setSubmitApprovalDialog] = useState<{
    open: boolean;
    documentId: number | null;
  }>({
    open: false,
    documentId: null,
  });

  const [selectedWorkflowForApproval, setSelectedWorkflowForApproval] = useState<number | null>(null);

  const handleDelete = (id: number) => {
    if (!canDeleteDocuments) {
      toast.error(t("documents.lifecycle.deleteDenied"));
      return;
    }
    confirmDestructive({
      title: t("documents.actions.delete"),
      targetName: t("documents.lifecycle.documentTarget", { id }),
      description: t("documents.lifecycle.deleteDescription"),
      confirmLabel: t("documents.actions.delete"),
      errorMessage: t("documents.lifecycle.deleteError"),
    }, () => deleteMutation.mutateAsync(id));
  };

  const handleView = (id: number) => {
    // Navigate to document flow page
    router.push(`/documents/${id}/flow`);
  };

  const stopRowNavigation = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation();
  };

  const handleDocumentRowKeyDown = (event: KeyboardEvent<HTMLElement>, documentId: number) => {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }

    event.preventDefault();
    handleView(documentId);
  };

  const handleDownload = async (id: number, fileName?: string, documentRecord?: DocumentRecord) => {
    if (!canReadDocuments) {
      toast.error("Bạn không có quyền tải tài liệu");
      return;
    }
    try {
      // Get token from auth session
      const sessionStr = localStorage.getItem('esign.auth');
      const session = sessionStr ? JSON.parse(sessionStr) : null;
      const token = session?.tokens?.accessToken;
      
      if (!token) {
        throw new Error('Vui lòng đăng nhập lại');
      }
      
      // Use signed version if document is completed and has signed file
      const useSigned = documentRecord?.status === 'completed' && documentRecord?.signed_file_path;
      const endpoint = useSigned ? 'download-signed' : 'download';
      const url = `${process.env.NEXT_PUBLIC_API_BASE_URL}/documents/${id}/${endpoint}`;
      
      const response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      
      if (!response.ok) {
        // Try to get error message from response
        const contentType = response.headers.get('content-type');
        if (contentType?.includes('application/json')) {
          const errorData = await response.json();
          const errorMsg = errorData.error?.message || 'Failed to download document';
          
          // User-friendly message for seed data
          if (errorMsg.includes('seed data')) {
            throw new Error('Tài liệu này không có file thật. Vui lòng upload tài liệu mới để test.');
          }
          
          throw new Error(errorMsg);
        }
        throw new Error(`Failed to download document (${response.status})`);
      }
      
      const blob = await response.blob();
      
      const blobUrl = URL.createObjectURL(blob);
      
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName || 'document';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      // Clean up
      setTimeout(() => URL.revokeObjectURL(blobUrl), 100);
      toast.success('Tải tài liệu thành công!');
    } catch (error: any) {
      const message = error?.message || 'Không thể tải tài liệu';
      toast.error(message);
    }
  };

  const submitApprovalMutation = useMutation({
    mutationFn: async ({ documentId, workflowId }: { documentId: number; workflowId: number }) => {
      await fetchJson("/approvals/submit", {
        method: "POST",
        body: JSON.stringify({
          document_id: documentId,
          workflow_id: workflowId,
        }),
      });
    },
    onSuccess: () => {
      toast.success("Trình ký thành công! Người phê duyệt đã được thông báo.");
      setSubmitApprovalDialog({ open: false, documentId: null });
      setSelectedWorkflowForApproval(null);
      queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (error: any) => {
      const message = typeof error === 'string' ? error : error?.message || 'Có lỗi xảy ra';
      toast.error(`Lỗi: ${message}`);
    },
  });

  const handleSubmitApproval = (documentId: number) => {
    // Direct submit without dialog for now
    submitForApprovalMutation.mutate(documentId);
  };

  const confirmSubmitApproval = () => {
    if (submitApprovalDialog.documentId && selectedWorkflowForApproval) {
      submitApprovalMutation.mutate({
        documentId: submitApprovalDialog.documentId,
        workflowId: selectedWorkflowForApproval,
      });
    }
  };

  // Archive document mutation
  const archiveDocumentMutation = useMutation({
    mutationFn: async (documentId: number) => {
      await fetchJson(`/documents/${documentId}/archive`, { method: 'POST' });
    },
    onSuccess: () => {
      toast.success(t("documents.lifecycle.archiveSuccess"));
      queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (error: any) => {
      toast.error(error?.message || t("documents.lifecycle.archiveError"));
    },
  });

  // Cancel document mutation
  const cancelDocumentMutation = useMutation({
    mutationFn: async (documentId: number) => {
      await fetchJson(`/documents/${documentId}/cancel`, { method: 'POST' });
    },
    onSuccess: () => {
      toast.success(t("documents.lifecycle.cancelSuccess"));
      queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (error: any) => {
      toast.error(error?.message || t("documents.lifecycle.cancelError"));
    },
  });

  const handleArchiveDocument = (documentId: number) => {
    if (!canUpdateDocuments) {
      toast.error(t("documents.lifecycle.updateDenied"));
      return;
    }
    confirmDestructive({
      title: t("documents.actions.archive"),
      targetName: t("documents.lifecycle.documentTarget", { id: documentId }),
      description: t("documents.lifecycle.archiveDescription"),
      confirmLabel: t("documents.actions.archive"),
      errorMessage: t("documents.lifecycle.archiveError"),
      destructive: false,
    }, () => archiveDocumentMutation.mutateAsync(documentId));
  };

  const handleCancelDocument = (documentId: number) => {
    if (!canUpdateDocuments) {
      toast.error(t("documents.lifecycle.updateDenied"));
      return;
    }
    confirmDestructive({
      title: t("documents.actions.cancel"),
      targetName: t("documents.lifecycle.documentTarget", { id: documentId }),
      description: t("documents.lifecycle.cancelDescription"),
      confirmLabel: t("documents.actions.cancel"),
      errorMessage: t("documents.lifecycle.cancelError"),
    }, () => cancelDocumentMutation.mutateAsync(documentId));
  };

  return (
    <div className="space-y-6 w-full min-w-0 overflow-x-hidden">
      <PageHeader
        icon={FileText}
        title="Quản lý tài liệu"
        description="Upload, theo dõi và quản lý tài liệu PDF"
        iconColor="text-purple-600"
        actions={
          <Badge variant="secondary" className="text-xs md:text-sm whitespace-nowrap">
            {canReadDocuments ? (documents?.length ?? 0) : 0} tài liệu
          </Badge>
        }
      />

      {/* Upload Section - Hidden on mobile */}
      {canCreateDocuments && (
      <Card className="hidden md:block">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-primary" />
            Upload tài liệu mới
          </CardTitle>
          <CardDescription>
            Chọn loại văn bản và tải file PDF lên hệ thống
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Step 1: File Upload - Always visible */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Chọn file PDF để bắt đầu <span className="text-red-500">*</span></Label>
              <input
                id="file-upload-input"
                className="hidden"
                type="file"
                accept="application/pdf"
                onChange={handleFileChange}
              />
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => document.getElementById('file-upload-input')?.click()}
              >
                <Upload className="w-4 h-4 mr-2" />
                {selectedFile ? 'Đổi file' : 'Tải file lên'}
              </Button>
            </div>
            
            {selectedFile && (
              <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
                <FileText className="w-8 h-8 text-blue-600 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm truncate">{selectedFile.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedFile(null);
                    setFileName("");
                    setSelectedDocumentTypeId(null);
                  }}
                >
                  <Trash2 className="w-4 h-4 text-red-500" />
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-3 border-t pt-4">
            <Label>Tạo tài liệu</Label>
            <div className="inline-flex rounded-lg border bg-slate-50 p-1">
              <Button type="button" size="sm" variant={intakeMode === 'new' ? 'default' : 'ghost'} onClick={() => {
                if (intakeMode === 'revision' && revisionSource) {
                  confirmDestructive({ title: 'Chuyển sang tài liệu mới?', targetName: revisionSource.title || revisionSource.original_file_name || `Tài liệu #${revisionSource.id}`, description: 'Tài liệu gốc sẽ không còn được chọn. File và các thông tin đã nhập vẫn được giữ lại.', confirmLabel: 'Chuyển', destructive: false }, async () => {
                    setIntakeMode('new'); setRevisionSource(null); setSelectedDocumentTypeId(null);
                    return undefined;
                  });
                  return;
                }
                setIntakeMode('new'); setRevisionSource(null);
              }}>Tài liệu mới</Button>
              <Button type="button" size="sm" variant={intakeMode === 'revision' ? 'default' : 'ghost'} onClick={() => setIntakeMode('revision')}>
                <GitBranch className="mr-2 h-4 w-4" />Phiên bản mới
              </Button>
            </div>
            {intakeMode === 'revision' && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
                <div>
                  <Label htmlFor="revision-source-search">Tài liệu gốc</Label>
                  <Input id="revision-source-search" value={revisionSearch} onChange={(event) => setRevisionSearch(event.target.value)} placeholder="Tìm theo tên hoặc mã văn bản..." className="mt-2 bg-white" />
                </div>
                {!revisionSource && <div className="max-h-48 space-y-2 overflow-y-auto">{isFetchingRevisionSources ? <p className="text-sm text-muted-foreground">Đang tìm tài liệu...</p> : revisionSources.map((source) => <button key={source.id} type="button" className="w-full rounded-lg border bg-white p-3 text-left hover:border-blue-400 hover:bg-blue-50" onClick={() => { setRevisionSource(source); setSelectedDocumentTypeId(source.document_type_id ?? null); setVisibilityScope(source.visibility_scope || 'public'); setEffectiveDate(source.effective_date ? String(source.effective_date).slice(0, 10) : ''); setExpirationDate(source.expiration_date ? String(source.expiration_date).slice(0, 10) : ''); }}><p className="font-medium">{source.document_number || `#${source.id}`} · {source.title || source.original_file_name}</p><p className="mt-1 text-xs text-muted-foreground">{getDocumentTypeName(source) || 'Chưa có loại'} · v{source.revision_no || 1}</p></button>)}{!isFetchingRevisionSources && revisionSources.length === 0 && <p className="text-sm text-muted-foreground">Không có tài liệu hiện hành phù hợp để tạo phiên bản mới.</p>}</div>}
                {revisionSource && <><div className="rounded-lg border border-blue-200 bg-white p-3"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{revisionSource.document_number || `#${revisionSource.id}`} · {revisionSource.title || revisionSource.original_file_name}</p><p className="mt-1 text-sm text-muted-foreground">{getDocumentTypeName(revisionSource) || 'Chưa có loại'} · v{revisionSource.revision_no || 1} → <strong>v{(revisionSource.revision_no || 1) + 1}</strong></p><p className="mt-1 text-xs text-muted-foreground">Hiệu lực: {revisionSource.effective_date ? dayjs(revisionSource.effective_date).format('DD/MM/YYYY') : 'Chưa đặt'} · Hết hiệu lực: {revisionSource.expiration_date ? dayjs(revisionSource.expiration_date).format('DD/MM/YYYY') : 'Không thời hạn'}</p></div><Button type="button" variant="ghost" size="sm" onClick={() => { setRevisionSource(null); setSelectedDocumentTypeId(null); setRevisionComment(''); }}>Đổi</Button></div><p className="mt-2 text-sm text-blue-700">Sẽ tạo phiên bản v{(revisionSource.revision_no || 1) + 1} của tài liệu này.</p></div><div className="space-y-2"><Label htmlFor="revision-comment">Ghi chú thay thế</Label><Textarea id="revision-comment" value={revisionComment} onChange={(event) => setRevisionComment(event.target.value)} placeholder="Ví dụ: Cập nhật điều khoản thanh toán theo phụ lục mới" maxLength={1000} className="bg-white" /><p className="text-xs text-muted-foreground">Ghi chú này xuất hiện trong lịch sử phiên bản để giải thích bản mới thay thế nội dung nào.</p></div></>}
              </div>
            )}
          </div>

          {/* Step 2: Configuration - Only show after file is selected */}
          {selectedFile && (
            <>
              <div className="border-t pt-4 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="document-type">
                    Loại văn bản <span className="text-red-500">*</span>
                  </Label>
                  {intakeMode === 'revision' && revisionSource ? <div className="rounded-lg border bg-slate-50 px-3 py-2 text-sm">{getDocumentTypeName(revisionSource) || 'Loại văn bản của tài liệu gốc'} <span className="ml-2 text-muted-foreground">(kế thừa, không thể thay đổi)</span></div> : <SelectWithIcon options={documentTypeOptions} value={selectedDocumentTypeId} onChange={(value) => setSelectedDocumentTypeId(Number(value))} placeholder="-- Chọn loại văn bản --" />}
                  <p className="text-xs text-muted-foreground">{intakeMode === 'revision' ? 'Loại văn bản được kế thừa để giữ lịch sử phiên bản nhất quán.' : 'Chỉ hiển thị loại văn bản không yêu cầu phê duyệt hoặc ký. Tài liệu cần xử lý hãy tạo tại Yêu cầu Ký duyệt.'}</p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="file-name">Tên hiển thị</Label>
                  <Input
                    id="file-name"
                    value={fileName}
                    placeholder="Hợp đồng đối tác 2025"
                    onChange={(e) => setFileName(e.target.value)}
                  />
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2"><Label htmlFor="effective-date">Ngày có hiệu lực</Label><Input id="effective-date" type="date" value={effectiveDate} onChange={(event) => setEffectiveDate(event.target.value)} /></div>
                  <div className="space-y-2"><Label htmlFor="expiration-date">Ngày hết hiệu lực</Label><Input id="expiration-date" type="date" min={effectiveDate || undefined} value={expirationDate} onChange={(event) => setExpirationDate(event.target.value)} /><p className="text-xs text-muted-foreground">Hệ thống nhắc trước 30, 14, 7 và 1 ngày; sau đó nhắc lại mỗi tuần.</p></div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="visibility-scope">Phạm vi hiển thị</Label>
                    <Select value={visibilityScope} onValueChange={setVisibilityScope}>
                      <SelectTrigger id="visibility-scope"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="public">🌐 Công khai</SelectItem><SelectItem value="department">🏢 Trong phòng ban</SelectItem><SelectItem value="private">🔒 Riêng tư</SelectItem></SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Signers Section - External Signers (MOVED UP - FIRST!) */}
                {selectedDocType?.require_digital_signing && (
                  <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                    <div className="mb-3">
                      <h3 className="text-sm font-semibold flex items-center gap-2">
                        <span className="text-blue-600">📋</span>
                        Phê duyệt và ký nội bộ (Internal Approval)
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1">
                        Người dùng nội bộ - Phải đăng nhập hệ thống để phê duyệt và ký
                      </p>
                    </div>
                    
                    {workflowMode === 'no_approval' && (
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <span className="text-lg">ℹ️</span>
                        <p>Loại văn bản này không cần phê duyệt. Tài liệu sẽ được kích hoạt ngay sau khi upload.</p>
                      </div>
                    )}

                    {workflowMode === 'strict' && selectedDocType?.default_workflow_id && (
                      <WorkflowPreview workflowId={selectedDocType.default_workflow_id} />
                    )}

                    {workflowMode === 'flexible' && selectedDocType?.default_workflow_id && (
                      <WorkflowCustomizer
                        defaultWorkflowId={selectedDocType.default_workflow_id}
                        onCustomize={(steps) => setCustomizedSteps(steps)}
                      />
                    )}

                    {workflowMode === 'adhoc' && (
                      <AdhocWorkflowBuilder
                        onBuild={(steps) => setAdhocSteps(steps)}
                      />
                    )}
                  </div>
                )}

                {/* Signers Section - Only show if digital signing is required (MOVED DOWN) */}
                {selectedDocType?.require_digital_signing && (() => {
                  // ⭐ Count internal signers from workflow steps
                  let internalSignersCount = 0;
                  if (customizedSteps && customizedSteps.length > 0) {
                    internalSignersCount = customizedSteps.filter(
                      (step: any) => step.step_type === 'INTERNAL_ELECTRONIC_SIGN' || step.step_type === 'USB_TOKEN_SIGN'
                    ).length;
                  }
                  
                  return (
                    <SignersSection 
                      signers={signers}
                      onChange={setSigners}
                      externalOrgs={externalOrgs || []}
                    />
                  );
                })()}

                {/* CC Emails Section */}
                <CCEmailsSection 
                  emails={ccEmails}
                  onChange={setCcEmails}
                />

                {/* Attachments Section */}
                <AttachmentsSection 
                  files={attachments}
                  onChange={setAttachments}
                />

                <div className="flex justify-end pt-4 border-t">
                  <Button
                    onClick={() => uploadMutation.mutate()}
                    disabled={uploadMutation.isPending || !selectedFile || !selectedDocumentTypeId || (intakeMode === 'revision' && !revisionSource)}
                    size="lg"
                  >
                    {uploadMutation.isPending ? (
                      <>
                        <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Đang tải...
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4 mr-2" />
                        {intakeMode === 'revision' && revisionSource ? `Tạo phiên bản v${(revisionSource.revision_no || 1) + 1}` : 'Tải tài liệu'}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
      )}

      {/* Documents List */}
      <Card className="min-w-0">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Danh sách tài liệu</CardTitle>
              <CardDescription>
                Chỉ hiển thị tài liệu đã hoàn tất ký
              </CardDescription>
            </div>
            <Badge variant="outline">
              {!canReadDocuments ? "Không có quyền xem" : isLoading ? "Đang tải..." : `${pagination?.total ?? documents?.length ?? 0} tài liệu`}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="min-w-0">
          {!canReadDocuments ? (
            <EmptyState
              icon={FileText}
              title="Không có quyền xem tài liệu"
              description="Tài khoản hiện tại không có quyền đọc danh sách tài liệu."
            />
          ) : (
            <>
          {/* Filter and Search Section */}
          <div className="mb-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Tìm theo tên hoặc số văn bản"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1); // Reset to first page
                }}
                className="w-full pl-9"
              />
            </div>
            <div className="sm:w-48">
              <Select
                value={documentTypeFilter}
                onValueChange={(documentType) => {
                  setDocumentTypeFilter(documentType);
                  setPage(1);
                }}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                <SelectItem value="all">Tất cả loại văn bản</SelectItem>
                {documentTypesData?.map((type) => (
                  <SelectItem key={type.id} value={String(type.id)}>{type.name}</SelectItem>
                ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {isLoading ? (
            <>
              <div className="rounded-lg border hidden md:block">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 border-b">
                      <tr>
                        <th className="px-4 py-3 text-left font-medium">ID</th>
                        <th className="px-4 py-3 text-left font-medium">Tên file</th>
                        <th className="px-4 py-3 text-left font-medium">Loại</th>
                        <th className="px-4 py-3 text-left font-medium">Người tạo</th>
                        <th className="px-4 py-3 text-left font-medium">Số văn bản</th>
                        <th className="px-4 py-3 text-left font-medium">Trạng thái</th>
                        <th className="px-4 py-3 text-left font-medium">Hết hiệu lực</th>
                        <th className="px-4 py-3 text-left font-medium">Ngày tạo</th>
                        <th className="px-4 py-3 text-right font-medium">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[1, 2, 3, 4, 5].map((i) => (
                        <tr key={i} className="border-b">
                          <td className="px-4 py-3"><Skeleton className="h-5 w-12" /></td>
                          <td className="px-4 py-3"><Skeleton className="h-5 w-48" /></td>
                          <td className="px-4 py-3"><Skeleton className="h-5 w-32" /></td>
                          <td className="px-4 py-3"><Skeleton className="h-5 w-32" /></td>
                          <td className="px-4 py-3"><Skeleton className="h-5 w-24" /></td>
                          <td className="px-4 py-3"><Skeleton className="h-6 w-20" /></td>
                          <td className="px-4 py-3"><Skeleton className="h-5 w-28" /></td>
                          <td className="px-4 py-3"><Skeleton className="h-5 w-32" /></td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-2">
                              <Skeleton className="h-8 w-8 rounded" />
                              <Skeleton className="h-8 w-8 rounded" />
                              <Skeleton className="h-8 w-16 rounded" />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="md:hidden space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="rounded-lg border p-3">
                    <Skeleton className="h-5 w-3/4 mb-2" />
                    <Skeleton className="h-4 w-1/2 mb-3" />
                    <div className="grid grid-cols-2 gap-2 mb-3">
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-full" />
                    </div>
                    <div className="flex gap-2">
                      <Skeleton className="h-8 flex-1" />
                      <Skeleton className="h-8 flex-1" />
                      <Skeleton className="h-8 w-8" />
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : isError ? (
            <AsyncErrorState message="Không thể tải tài liệu. Vui lòng thử lại." onRetry={() => void refetch()} />
          ) : documents && documents.length > 0 ? (
            <>
            <div className="rounded-lg border hidden md:block overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[920px]">
                  <thead className="bg-muted/50 border-b">
                    <tr>
                      <th className="px-2 py-2 text-left text-xs font-medium">ID</th>
                      <th className="px-2 py-2 text-left text-xs font-medium">Tên file</th>
                      <th className="px-2 py-2 text-left text-xs font-medium">Số VB</th>
                      <th className="w-40 px-2 py-2 text-left text-xs font-medium">Loại</th>
                      <th className="px-2 py-2 text-left text-xs font-medium">Trạng thái</th>
                      <th className="px-2 py-2 text-left text-xs font-medium">Hết hiệu lực</th>
                      <th className="px-2 py-2 text-left text-xs font-medium">Ngày tạo</th>
                      <th className="px-2 py-2 text-right text-xs font-medium">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {documents.map((doc) => (
                      <tr
                        key={doc.id}
                        className="border-b last:border-0 cursor-pointer hover:bg-muted/50 transition-colors"
                        onClick={() => handleView(doc.id)}
                        onKeyDown={(event) => handleDocumentRowKeyDown(event, doc.id)}
                        tabIndex={0}
                      >
                        <td className="px-2 py-3 font-semibold text-xs">#{doc.id}</td>
                        <td className="px-2 py-3">
                          <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <FileText className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                            <span className="truncate text-sm">
                              {doc.original_file_name || doc.title || `Document #${doc.id}`}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {(doc.revision_no || 1) > 1 ? <Badge variant="secondary" className="h-5 text-[10px]">Phiên bản v{doc.revision_no}</Badge> : null}
                            {doc.is_current_revision ? <Badge variant="outline" className="h-5 border-emerald-300 text-[10px] text-emerald-700">Bản hiện hành</Badge> : null}
                            {doc.is_superseded ? <Badge variant="outline" className="h-5 border-slate-300 text-[10px] text-slate-600">Đã thay thế</Badge> : null}
                            {doc.source_kind === 'external_signed_import' ? <Badge variant="outline" className="h-5 border-amber-300 text-[10px] text-amber-800">Ký ngoài hệ thống</Badge> : null}
                            {doc.validity_status === 'expired' ? <Badge variant="destructive" className="h-5 text-[10px]">Đã hết hiệu lực</Badge> : doc.validity_status === 'expiring_soon' ? <Badge variant="outline" className="h-5 border-amber-300 text-[10px] text-amber-800">Sắp hết hiệu lực</Badge> : null}
                          </div>
                          </div>
                        </td>
                        <td className="px-2 py-3">
                          {doc.document_number ? (
                            <Badge variant="secondary" className="font-mono text-xs whitespace-nowrap">
                              {doc.document_number}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </td>
                        <td className="px-2 py-3">
                          {getDocumentTypeName(doc) ? (
                            <span className="inline-flex max-w-[152px] items-center gap-1.5 truncate text-xs text-slate-700"><FileType2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />{getDocumentTypeName(doc)}</span>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </td>
                        <td className="px-2 py-3">
                          <StatusTag status={getDocumentStatusMeta(doc.status, t).label} variant={getDocumentStatusMeta(doc.status, t).variant} className="whitespace-nowrap" />
                        </td>
                        <td className={cn("px-2 py-3 text-xs whitespace-nowrap", getExpirationLabel(doc).className)}>
                          {getExpirationLabel(doc).label}
                        </td>
                        <td className="px-2 py-3 text-muted-foreground text-xs whitespace-nowrap">
                          {dayjs(doc.created_at).format("DD/MM/YY")}
                        </td>
                        <td className="px-2 py-3">
                          <div className="flex items-center justify-end gap-1" onClick={stopRowNavigation}>
                            {/* Always show View button */}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              title={t("common.view")}
                              onClick={() => handleView(doc.id)}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                            
                            {/* Hide Download for archived/cancelled documents */}
                            {doc.status !== 'archived' && doc.status !== 'cancelled' && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                title={t("common.download")}
                                onClick={() => handleDownload(doc.id, doc.original_file_name || doc.title || `document-${doc.id}.pdf`, doc)}
                              >
                                <Download className="w-3.5 h-3.5" />
                              </Button>
                            )}
                            
                            {canDeleteDocuments && getDocumentLifecycleActions(doc.status).canDelete && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 hover:bg-destructive/10 hover:text-destructive"
                                onClick={() => handleDelete(doc.id)}
                                title={t("common.delete")}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                            
                            {canUpdateDocuments && getDocumentLifecycleActions(doc.status).canArchive && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs hover:bg-orange-50 whitespace-nowrap"
                                onClick={() => handleArchiveDocument(doc.id)}
                                title={t("common.archive")}
                              >
                                <Archive className="w-3 h-3 text-orange-600 mr-1" />
                                {t("common.archive")}
                              </Button>
                            )}
                            {canUpdateDocuments && getDocumentLifecycleActions(doc.status).canCancel && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs hover:bg-red-50 whitespace-nowrap"
                                onClick={() => handleCancelDocument(doc.id)}
                                title={t("documents.actions.cancel")}
                              >
                                <XCircle className="w-3 h-3 text-red-600 mr-1" />
                                {t("common.cancel")}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              {pagination && pagination.totalPages > 1 && (
                <div className="flex items-center justify-between px-4 py-3 border-t">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">
                      Hiển thị {(pagination.page - 1) * pagination.limit + 1} - {Math.min(pagination.page * pagination.limit, pagination.total)} trong tổng số {pagination.total} tài liệu
                    </span>
                  </div>
                  
                  <div className="flex items-center gap-4">
                    {/* Items per page selector */}
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-muted-foreground">Số dòng:</span>
                      <Select
                        value={String(limit)}
                        onValueChange={(value) => {
                          setLimit(Number(value));
                          setPage(1); // Reset to first page
                        }}
                      >
                        <SelectTrigger className="h-8 w-20"><SelectValue /></SelectTrigger>
                        <SelectContent>{[10, 20, 30, 50].map((size) => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>

                    {/* Page navigation */}
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage(1)}
                        disabled={pagination.page === 1}
                      >
                        ««
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage(pagination.page - 1)}
                        disabled={pagination.page === 1}
                      >
                        ‹
                      </Button>
                      
                      <span className="px-3 text-sm">
                        Trang {pagination.page} / {pagination.totalPages}
                      </span>
                      
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage(pagination.page + 1)}
                        disabled={pagination.page === pagination.totalPages}
                      >
                        ›
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage(pagination.totalPages)}
                        disabled={pagination.page === pagination.totalPages}
                      >
                        »»
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden space-y-3">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-lg border bg-card hover:shadow-md transition-shadow p-3 cursor-pointer"
                  onClick={() => handleView(doc.id)}
                  onKeyDown={(event) => handleDocumentRowKeyDown(event, doc.id)}
                  tabIndex={0}
                >
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">
                        {doc.title || doc.original_file_name}
                      </p>
                      <p className="text-xs text-muted-foreground font-mono">
                        {doc.document_number || `#${doc.id}`}
                      </p>
                    </div>
                    <StatusTag status={getDocumentStatusMeta(doc.status, t).label} variant={getDocumentStatusMeta(doc.status, t).variant} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs mb-3">
                    <div>
                      <span className="text-muted-foreground">Loại:</span>
                      <p className="font-medium truncate">{getDocumentTypeName(doc) || '—'}</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Ngày tạo:</span>
                      <p className="font-medium">{dayjs(doc.created_at).format('DD/MM/YY')}</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Hết hiệu lực:</span>
                      <p className={cn('font-medium', getExpirationLabel(doc).className)}>{getExpirationLabel(doc).label}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2" onClick={stopRowNavigation}>
                    <Button size="sm" variant="outline" onClick={() => router.push(`/documents/${doc.id}/flow`)} className="flex-1 text-xs h-8">
                      <Eye className="w-3.5 h-3.5 mr-1" />{t("common.view")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => handleDownload(doc.id)} className="flex-1 text-xs h-8">
                      <Download className="w-3.5 h-3.5 mr-1" />{t("common.downloadShort")}
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="sm" variant="ghost" className="h-8 w-8 p-0">
                          <MoreVertical className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {canUpdateDocuments && getDocumentLifecycleActions(doc.status).canCancel && (
                          <DropdownMenuItem onClick={() => handleCancelDocument(doc.id)} className="text-red-600">
                            <XCircle className="w-4 h-4 mr-2" />{t("common.cancel")}
                          </DropdownMenuItem>
                        )}
                        {canDeleteDocuments && getDocumentLifecycleActions(doc.status).canDelete && (
                          <DropdownMenuItem onClick={() => handleDelete(doc.id)} className="text-red-600">
                            <Trash2 className="w-4 h-4 mr-2" />{t("common.delete")}
                          </DropdownMenuItem>
                        )}
                        {canUpdateDocuments && getDocumentLifecycleActions(doc.status).canArchive && (
                          <DropdownMenuItem onClick={() => handleArchiveDocument(doc.id)} className="text-orange-600">
                            <Archive className="w-4 h-4 mr-2" />{t("common.archive")}
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              ))}

              {/* Mobile Pagination */}
              {pagination && pagination.totalPages > 1 && (
                <div className="flex items-center justify-between px-2 py-3">
                  <span className="text-xs text-muted-foreground">
                    {(pagination.page - 1) * pagination.limit + 1}-{Math.min(pagination.page * pagination.limit, pagination.total)} / {pagination.total}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button variant="outline" size="sm" onClick={() => setPage(1)} disabled={pagination.page === 1} className="h-8 w-8 p-0">««</Button>
                    <Button variant="outline" size="sm" onClick={() => setPage(pagination.page - 1)} disabled={pagination.page === 1} className="h-8 w-8 p-0">‹</Button>
                    <span className="text-xs px-2">{pagination.page}/{pagination.totalPages}</span>
                    <Button variant="outline" size="sm" onClick={() => setPage(pagination.page + 1)} disabled={pagination.page === pagination.totalPages} className="h-8 w-8 p-0">›</Button>
                    <Button variant="outline" size="sm" onClick={() => setPage(pagination.totalPages)} disabled={pagination.page === pagination.totalPages} className="h-8 w-8 p-0">»»</Button>
                  </div>
                </div>
              )}
            </div>
            </>
          ) : (
            <EmptyState
              icon={FileText}
              title="Chưa có tài liệu"
              description="Tải tài liệu đầu tiên lên hệ thống để bắt đầu"
            />
          )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Submit for Approval Dialog */}
      {submitApprovalDialog.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-lg shadow-lg max-w-md w-full mx-4 max-h-[90vh] overflow-y-auto">
            <div className="p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <Send className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold">Trình ký văn bản</h3>
                  <p className="text-sm text-muted-foreground">
                    Chọn quy trình phê duyệt cho văn bản này
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="approval-workflow">
                  Quy trình phê duyệt <span className="text-red-500">*</span>
                </Label>
                <Select value={selectedWorkflowForApproval ? String(selectedWorkflowForApproval) : undefined} onValueChange={(workflowId) => setSelectedWorkflowForApproval(Number(workflowId))}>
                  <SelectTrigger id="approval-workflow"><SelectValue placeholder="-- Chọn quy trình --" /></SelectTrigger>
                  <SelectContent>
                  {activeWorkflows.map((workflow) => (
                    <SelectItem key={workflow.id} value={String(workflow.id)}>{workflow.name} ({workflow.steps?.length || 0} bước)</SelectItem>
                  ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Văn bản sẽ được gửi đến người phê duyệt theo quy trình đã chọn
                </p>
              </div>

              <div className="flex gap-3 pt-4">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    setSubmitApprovalDialog({ open: false, documentId: null });
                    setSelectedWorkflowForApproval(null);
                  }}
                >
                  Hủy bỏ
                </Button>
                <Button
                  className="flex-1"
                  onClick={confirmSubmitApproval}
                  disabled={!selectedWorkflowForApproval || submitApprovalMutation.isPending}
                >
                  {submitApprovalMutation.isPending ? (
                    "Đang xử lý..."
                  ) : (
                    <>
                      <Send className="w-4 h-4 mr-2" />
                      Trình ký
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Recipients Dialog */}
      <AddRecipientsDialog
        open={showRecipientsDialog}
        onOpenChange={setShowRecipientsDialog}
        documentTitle={pendingDocument?.title || pendingDocument?.original_file_name || "Tài liệu"}
        onContinue={async (recipients) => {
          setShowRecipientsDialog(false);
          
          if (!pendingDocument?.sign_request_id) return;
          
          try {
            // Create signers in database
            toast.info("Đang tạo người ký...");
            
            for (const recipient of recipients) {
              await fetchJson(`/sign-requests/${pendingDocument.sign_request_id}/signers`, {
                method: 'POST',
                body: JSON.stringify({
                  email: recipient.email,
                  name: recipient.name,
                  role: recipient.role,
                  signing_order: recipient.order,
                }),
              });
            }
            
            toast.success("Đã tạo người ký thành công!");
            
            // Redirect to editor
            setTimeout(() => {
              router.push(`/sign-requests/${pendingDocument.sign_request_id}/editor`);
            }, 500);
          } catch (error: any) {
            toast.error(error?.message || "Không thể tạo người ký");
          }
        }}
      />

    </div>
  );
}

const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result?.toString().split(",")[1];
      if (!result) {
        reject(new Error("Khong the doc file"));
        return;
      }
      resolve(result);
    };
    reader.onerror = () => reject(new Error("Khong the doc file"));
    reader.readAsDataURL(file);
  });
};

