"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import dayjs from "dayjs";
import { Suspense, useState, useMemo } from "react";
import { PdfFilePicker } from "@/components/ui/pdf-file-picker";
import { FileText, Search, Send, Upload, GitBranch, RotateCcw } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { DocumentRecord, DocumentType } from "@/lib/types";
import { DashboardHeaderPortal as PageHeader } from "@/components/ui/dashboard-header-portal";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { useLibraryList } from "@/features/documents/hooks/useLibraryList";
import { LibraryRows } from "@/features/documents/components/LibraryRows";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { SelectWithIcon } from "@/components/ui/select-with-icon";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AddRecipientsDialog } from "@/components/sign-requests/AddRecipientsDialog";
import { CCEmailsSection } from "@/components/documents/CCEmailsSection";
import { AttachmentsSection } from "@/components/documents/AttachmentsSection";
import { DepartmentMultiSelect } from "@/components/documents/department-multi-select";
import { useDestructiveConfirmation } from "@/components/providers/destructive-confirmation-provider";
import { AsyncErrorState } from "@/components/ui/async-state";
import { useI18n } from "@/components/providers/i18n-provider";


const getDocumentTypeName = (document: DocumentRecord): string | null => {
  if (typeof document.document_type === "string") return document.document_type;
  return document.document_type?.name || null;
};

export default function DocumentsPage() {
  const { tenant, user } = useAuth();
  return <Suspense><DocumentLibrary key={[tenant?.id, user?.id].join(":")} /></Suspense>;
}

function DocumentLibrary() {
  const searchParams = useSearchParams();
  const { fetchJson, hasPermission, tenant, user } = useAuth();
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
  const [chosenType, setSelectedDocumentTypeId] = useState<number | null>();
  const [visibilityScope, setVisibilityScope] = useState("public");
  const [selectedDepartmentIds, setSelectedDepartmentIds] = useState<number[]>([]);
  const [effectiveDate, setEffectiveDate] = useState('');
  const [expirationDate, setExpirationDate] = useState('');
  const [intakeMode, setIntakeMode] = useState<'new' | 'revision'>('new');
  const [revisionSearch, setRevisionSearch] = useState('');
  const [revisionSource, setRevisionSource] = useState<DocumentRecord | null>(null);
  const [revisionComment, setRevisionComment] = useState('');
  
  // Recipients dialog state
  const [showRecipientsDialog, setShowRecipientsDialog] = useState(false);
  const [pendingDocument, setPendingDocument] = useState<DocumentRecord | null>(null);

  // Inline recipients, CC, and attachments state
  const [ccEmails, setCcEmails] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<File[]>([]);

  // Pagination state
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  
  // Filter and search state
  const [searchQuery, setSearchQuery] = useState('');
  const [documentTypeFilter, setDocumentTypeFilter] = useState<string>('all');

  const { documents, pagination, isLoading, isError, refetch, canDownload, handleDownload } =
    useLibraryList({ page, limit, searchQuery, documentTypeFilter });

  const { data: documentTypesData } = useQuery({
    queryKey: ["document-types", tenant?.id, user?.id],
    enabled: canReadDocuments || canCreateDocuments,
    queryFn: async () => {
      return fetchJson<DocumentType[]>("/document-types").catch(() => []);
    },
  });

  const { data: creatableDocumentTypesData } = useQuery({
    queryKey: ["document-types", "document-upload-purpose", tenant?.id, user?.id],
    enabled: canCreateDocuments,
    queryFn: async () => {
      return fetchJson<DocumentType[]>("/document-types?purpose=document_upload").catch(() => []);
    },
  });

  const { data: departmentsData = [] } = useQuery({
    queryKey: ["departments", "document-visibility-scope", tenant?.id, user?.id],
    enabled: canCreateDocuments,
    queryFn: async () => {
      const data = await fetchJson<any>("/departments").catch(() => []);
      const departments = Array.isArray(data)
        ? data
        : data?.departments || data?.data?.departments || data?.data || [];
      return Array.isArray(departments) ? departments : [];
    },
  });

  const { data: workflowsData } = useQuery({
    queryKey: ["workflows", tenant?.id, user?.id],
    enabled: canCreateDocuments,
    queryFn: async () => {
      const data: any = await fetchJson("/workflows");
      // Handle both response formats
      return Array.isArray(data) ? data : (data?.workflows || []);
    },
  });

  const { data: revisionSourcesData, isFetching: isFetchingRevisionSources } = useQuery({
    queryKey: ['document-revision-sources', 'repository', tenant?.id, user?.id, revisionSearch],
    enabled: canReadDocuments && intakeMode === 'revision',
    queryFn: async () => fetchJson<{ documents: DocumentRecord[] }>(`/documents/revision-sources?mode=repository&search=${encodeURIComponent(revisionSearch)}`),
  });
  const revisionSources = revisionSourcesData?.documents || [];

  const activeDocumentTypes = useMemo(
    () => (creatableDocumentTypesData ?? []).filter((type) => type.is_active),
    [creatableDocumentTypesData],
  );

  const requestedType = Number(searchParams.get("catalogType"));
  const catalogType = activeDocumentTypes.find(type => type.id === requestedType);
  const selectedDocumentTypeId = chosenType === undefined && intakeMode === 'new'
    ? catalogType?.id ?? null : chosenType ?? null;
  const activeDepartments = useMemo(
    () => departmentsData.filter((department: any) => department.is_active !== false),
    [departmentsData],
  );
  const activeWorkflows = Array.isArray(workflowsData) ? workflowsData.filter((wf) => wf.is_active) : [];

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
      if (visibilityScope === "department" && selectedDepartmentIds.length === 0) {
        throw new Error("Vui lòng chọn ít nhất một phòng ban được phép xem tài liệu");
      }
      
      const base64 = await fileToBase64(selectedFile);
      const payload: any = {
        file_name: fileName || selectedFile.name,
        file_base64: base64,
        document_type_id: selectedDocumentTypeId,
        visibility_scope: visibilityScope,
        visibility_department_ids: visibilityScope === "department" ? selectedDepartmentIds : undefined,
        effective_date: effectiveDate || undefined,
        expiration_date: expirationDate || undefined,
        intake_mode: intakeMode,
        source_document_id: intakeMode === 'revision' ? revisionSource?.id : undefined,
        revision_comment: intakeMode === 'revision' ? revisionComment.trim() || undefined : undefined,
      };

      if (intakeMode === 'revision' && !revisionSource) {
        throw new Error('Vui lòng chọn tài liệu gốc để tạo phiên bản mới');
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
      setSelectedDocumentTypeId(undefined);
      setIntakeMode("new");
      setRevisionSource(null);
      setRevisionSearch("");
      setRevisionComment("");
      setEffectiveDate("");
      setExpirationDate("");
      setVisibilityScope("public");
      setSelectedDepartmentIds([]);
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
      }
    },
    onError: (error: any) => {
      const message = typeof error === 'string' ? error : error?.message || 'Có lỗi xảy ra';
      toast.error(`Lỗi: ${message}`);
    },
  });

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
    <div className="space-y-3 w-full min-w-0">
      <PageHeader
        icon={FileText}
        title={t("documents.library.title")}
        mobileTitle={t("documents.library.shortTitle")}
        description={t("documents.library.description")}
        iconColor="text-purple-600"
      />

      {/* Catalog uploads must stay reachable at phone widths. */}
      {canCreateDocuments && (
      <section aria-label={t("documents.library.upload")} className="min-w-0 space-y-3">
          {catalogType && selectedDocumentTypeId === catalogType.id && <p className="text-sm font-medium">Tải PDF · {catalogType.name}</p>}
          <PdfFilePicker id="file-upload-input" file={selectedFile} disabled={uploadMutation.isPending}
            onChange={next => {
              setSelectedFile(next);
              setFileName(next?.name ?? "");
              if (!next) setSelectedDocumentTypeId(null);
            }}
          />

          <div className="space-y-3">
            <Label className="sr-only">Tạo tài liệu</Label>
            <div className="flex w-fit max-w-full flex-wrap rounded-lg border bg-white p-1">
              <Button type="button" size="sm" variant={intakeMode === 'new' ? 'default' : 'ghost'} onClick={() => {
                if (intakeMode === 'revision' && revisionSource) {
                  confirmDestructive({ title: 'Chuyển sang tài liệu mới?', targetName: revisionSource.title || revisionSource.original_file_name || `Tài liệu #${revisionSource.id}`, description: 'Tài liệu gốc sẽ không còn được chọn. File và các thông tin đã nhập vẫn được giữ lại.', confirmLabel: 'Chuyển', destructive: false }, async () => {
                    setIntakeMode('new'); setRevisionSource(null); setSelectedDocumentTypeId(null); setSelectedDepartmentIds([]);
                    return undefined;
                  });
                  return;
                }
                setIntakeMode('new'); setRevisionSource(null); setSelectedDepartmentIds([]);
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
                {!revisionSource && <div className="max-h-48 space-y-2 overflow-y-auto">{isFetchingRevisionSources ? <p className="text-sm text-muted-foreground">Đang tìm tài liệu...</p> : revisionSources.map((source) => <button key={source.id} type="button" className="w-full rounded-lg border bg-white p-3 text-left hover:border-blue-400 hover:bg-blue-50" onClick={() => { setRevisionSource(source); setSelectedDocumentTypeId(source.document_type_id ?? null); setVisibilityScope(source.visibility_scope || 'public'); setSelectedDepartmentIds(source.visibility_department_ids ?? (source.department_id ? [source.department_id] : [])); setEffectiveDate(source.effective_date ? String(source.effective_date).slice(0, 10) : ''); setExpirationDate(source.expiration_date ? String(source.expiration_date).slice(0, 10) : ''); }}><p className="font-medium">{source.document_number || `#${source.id}`} · {source.title || source.original_file_name}</p><p className="mt-1 text-xs text-muted-foreground">{getDocumentTypeName(source) || 'Chưa có loại'} · v{source.revision_no || 1}</p></button>)}{!isFetchingRevisionSources && revisionSources.length === 0 && <p className="text-sm text-muted-foreground">Không có tài liệu hiện hành phù hợp để tạo phiên bản mới.</p>}</div>}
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
                  <p className="text-xs text-muted-foreground">{intakeMode === 'revision' ? 'Loại văn bản được kế thừa để giữ lịch sử phiên bản nhất quán.' : 'Loại văn bản chỉ dùng để phân loại; quy trình phê duyệt và ký được cấu hình tại Yêu cầu Ký duyệt.'}</p>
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
                  <div className="space-y-2"><Label htmlFor="effective-date">Ngày có hiệu lực</Label><DatePicker id="effective-date" value={effectiveDate} onChange={setEffectiveDate} placeholder="Chọn ngày có hiệu lực" /></div>
                  <div className="space-y-2"><Label htmlFor="expiration-date">Ngày hết hiệu lực</Label><DatePicker id="expiration-date" min={effectiveDate || undefined} value={expirationDate} onChange={setExpirationDate} placeholder="Không thời hạn" /><p className="text-xs text-muted-foreground">Hệ thống nhắc trước 30, 14, 7 và 1 ngày; sau đó nhắc lại mỗi tuần.</p></div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="visibility-scope">Phạm vi hiển thị</Label>
                    <Select value={visibilityScope} onValueChange={(value) => {
                      setVisibilityScope(value);
                      if (value !== "department") setSelectedDepartmentIds([]);
                    }}>
                      <SelectTrigger id="visibility-scope"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="public">🌐 Toàn công ty</SelectItem><SelectItem value="department">🏢 Trong phòng ban</SelectItem><SelectItem value="private">🔒 Riêng tư</SelectItem></SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      {visibilityScope === "public" && "Mọi người trong công ty có thể xem tài liệu."}
                      {visibilityScope === "department" && "Chỉ thành viên và người quản lý phòng ban được chọn có thể xem."}
                      {visibilityScope === "private" && "Chỉ bạn và những người được cấp quyền rõ ràng có thể xem."}
                    </p>
                  </div>
                  {visibilityScope === "department" && (
                    <div className="space-y-2">
                      <Label htmlFor="visibility-department">Phòng ban được phép xem <span className="text-red-500">*</span></Label>
                      <DepartmentMultiSelect
                        departments={activeDepartments}
                        values={selectedDepartmentIds}
                        onChange={setSelectedDepartmentIds}
                        disabled={intakeMode === 'revision' && Boolean(revisionSource)}
                      />
                      {intakeMode === 'revision' && revisionSource && <p className="text-xs text-muted-foreground">Phiên bản mới kế thừa phạm vi phòng ban của tài liệu gốc.</p>}
                      {selectedDepartmentIds.length === 0 && <p className="text-xs font-medium text-red-600">Vui lòng chọn ít nhất một phòng ban được phép xem tài liệu.</p>}
                    </div>
                  )}
                </div>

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
                    disabled={uploadMutation.isPending || !selectedFile || !selectedDocumentTypeId || (visibilityScope === 'department' && selectedDepartmentIds.length === 0) || (intakeMode === 'revision' && !revisionSource)}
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
      </section>
      )}

      {/* Documents List */}
      <Card className="min-w-0">
        <CardHeader className="p-3 pb-0 sm:p-4 sm:pb-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Danh sách tài liệu</CardTitle>
            {canReadDocuments && !isLoading && !isError && (
              <Badge variant="outline" className="shrink-0 whitespace-nowrap">
                {pagination?.total ?? documents.length} {t("documents.library.unit")}
              </Badge>
            )}
          </div>
          <CardDescription>{t("documents.library.current")}</CardDescription>
        </CardHeader>
        <CardContent className="min-w-0 p-0">
          {!canReadDocuments ? (
            <EmptyState
              icon={FileText}
              title="Không có quyền xem tài liệu"
              description="Tài khoản hiện tại không có quyền đọc danh sách tài liệu."
            />
          ) : (
            <>
          {/* Filter and Search Section */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 sm:p-4">
            <div className="relative min-w-0 basis-full sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Tìm tài liệu" placeholder="Tìm theo tên hoặc số văn bản"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1); // Reset to first page
                }}
                className="h-10 w-full rounded-lg pl-9"
              />
            </div>
            <div className="min-w-0 flex-1 sm:max-w-56">
              <Select
                value={documentTypeFilter}
                onValueChange={(documentType) => {
                  setDocumentTypeFilter(documentType);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Lọc loại văn bản" className="h-10 rounded-lg"><SelectValue /></SelectTrigger>
                <SelectContent collisionPadding={12} className="max-w-[calc(100vw-1.5rem)] [overflow-wrap:anywhere]">
                <SelectItem value="all">Tất cả loại văn bản</SelectItem>
                {documentTypesData?.map((type) => (
                  <SelectItem key={type.id} value={String(type.id)}>{type.name}</SelectItem>
                ))}
                </SelectContent>
              </Select>
            </div>
            {(searchQuery || documentTypeFilter !== "all") && (
              <Button variant="ghost" size="icon" aria-label="Đặt lại bộ lọc" onClick={() => {
                setSearchQuery(""); setDocumentTypeFilter("all"); setPage(1);
              }}><RotateCcw size={16} /></Button>
            )}
          </div>
          {isLoading ? (
            <div role="status" aria-label="Đang tải tài liệu" className="space-y-3 p-4">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
            </div>
          ) : isError ? (
            <AsyncErrorState message="Không thể tải tài liệu. Vui lòng thử lại." onRetry={() => void refetch()} />
          ) : documents && documents.length > 0 ? (
            <>
            <LibraryRows documents={documents} canDownload={canDownload} onDownload={handleDownload} onView={handleView}
              onDelete={canDeleteDocuments ? handleDelete : undefined}
              onArchive={canUpdateDocuments ? handleArchiveDocument : undefined}
              onCancel={canUpdateDocuments ? handleCancelDocument : undefined} />
              {/* Pagination Controls */}
              {pagination && pagination.totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">
                      Hiển thị {(pagination.page - 1) * pagination.limit + 1} - {Math.min(pagination.page * pagination.limit, pagination.total)} trong tổng số {pagination.total} tài liệu
                    </span>
                  </div>
                  
                  <div className="flex flex-wrap items-center gap-3">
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
                        <SelectTrigger aria-label="Số dòng mỗi trang" className="h-9 w-20"><SelectValue /></SelectTrigger>
                        <SelectContent>{[10, 20, 30, 50].map((size) => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>

                    {/* Page navigation */}
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label="Trang đầu" onClick={() => setPage(1)}
                        disabled={pagination.page === 1}
                      >
                        ««
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label="Trang trước" onClick={() => setPage(pagination.page - 1)}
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
                        aria-label="Trang sau" onClick={() => setPage(pagination.page + 1)}
                        disabled={pagination.page === pagination.totalPages}
                      >
                        ›
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label="Trang cuối" onClick={() => setPage(pagination.totalPages)}
                        disabled={pagination.page === pagination.totalPages}
                      >
                        »»
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <EmptyState
              icon={FileText}
              title={searchQuery || documentTypeFilter !== "all" ? "Không có tài liệu phù hợp" : "Chưa có tài liệu"}
              description={searchQuery || documentTypeFilter !== "all" ? "Thử thay đổi từ khóa hoặc loại văn bản." : canCreateDocuments ? "Tải tài liệu đầu tiên lên hệ thống để bắt đầu" : t("documents.library.empty")}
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

