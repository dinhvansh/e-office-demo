'use client';

import { useCallback, useEffect, useState, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DashboardHeaderPortal as PageHeader } from '@/components/ui/dashboard-header-portal';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  CheckSquare2,
  ChevronRight,
  FileText,
  Lightbulb,
  ListChecks,
  LoaderCircle,
  MessagesSquare,
  MoreHorizontal,
  Paperclip,
  PenLine,
  PenTool,
  TextCursorInput,
  UserRound,
  X,
  XCircle,
} from 'lucide-react';
import InternalSigningSidebar from '@/components/signing/InternalSigningSidebar';
import SignatureModal from '@/components/signature/SignatureModal';
import PDFSigningViewer from '@/components/pdf/PDFSigningViewer';
import SimplePDFViewer from '@/components/pdf/SimplePDFViewer';
import { DossierAttachments } from '@/components/documents/dossier-attachments';
import { SignRequestDiscussion } from '@/components/sign-requests/sign-request-discussion';
import { DocumentDownloadMenu } from '@/components/documents/document-download-menu';
import { getResolvedFieldLabel, type SignFieldType } from '@/lib/sign-field.helper';
import { toast } from 'sonner';
import { UsbTokenSigningPanel } from '@/components/signing/UsbTokenSigningPanel';
import {
  DEFAULT_SIGNER_APPEARANCE,
  type SignatureAppearanceConfig,
} from '@/components/signing/SignatureAppearancePicker';

interface SignatureField {
  id: number;
  type: SignFieldType;
  pageIndex: number;
  page?: number;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  label?: string;
  placeholder?: string;
  assigned_signer_id?: number;
  appearance_config?: SignatureAppearanceConfig;
}

function SigningFieldIcon({ field }: { field: SignatureField }) {
  const label = getResolvedFieldLabel(field).trim().toLocaleLowerCase('vi');
  if (field.type === 'signature') return <PenLine className="h-4 w-4" aria-hidden="true" />;
  if (field.type === 'date') return <CalendarDays className="h-4 w-4" aria-hidden="true" />;
  if (field.type === 'checkbox') return <CheckSquare2 className="h-4 w-4" aria-hidden="true" />;
  if (label === 'họ và tên') return <UserRound className="h-4 w-4" aria-hidden="true" />;
  return <TextCursorInput className="h-4 w-4" aria-hidden="true" />;
}

interface SigningData {
  sign_request: {
    id: number;
    title: string;
    message: string;
    workflow_type: string;
    status: string;
    document: {
      id: number;
      title: string;
      original_file_name: string;
      document_number: string;
      file_path: string;
      signed_file_path?: string;
      status?: string | null;
    };
    signers: Array<{
      id: number;
      user_id?: number;
      is_internal: boolean;
      name: string;
      email: string;
      status: string;
      signed_at?: string;
      role: string;
      position?: string | null;
      signing_order?: number;
      signing_method?: 'electronic' | 'usb_token' | null;
    }>;
    fields: SignatureField[];
  };
}

export default function InternalSigningPage() {
  const params = useParams();
  const router = useRouter();
  const { fetchJson, user, tokens } = useAuth();
  const accessToken = tokens?.accessToken;
  const signRequestId = parseInt(params.id as string);

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<SigningData | null>(null);
  const [signatureData, setSignatureData] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [signingTransition, setSigningTransition] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [mySigner, setMySigner] = useState<any>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [myFields, setMyFields] = useState<SignatureField[]>([]);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [awaitingSignedArtifact, setAwaitingSignedArtifact] = useState(false);
  const [guidedMode, setGuidedMode] = useState(true); // Enable guided mode
  const [currentFieldIndex, setCurrentFieldIndex] = useState(0);
  const [completedFields, setCompletedFields] = useState<number[]>([]);
  const [fieldSignatures, setFieldSignatures] = useState<Record<number, string>>({});
  const [appearance, setAppearance] = useState<SignatureAppearanceConfig>({
    ...DEFAULT_SIGNER_APPEARANCE,
  });
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [finalConfirmOpen, setFinalConfirmOpen] = useState(false);
  const [mobileConfirmOpen, setMobileConfirmOpen] = useState(false);
  const [selectedSignatureType, setSelectedSignatureType] = useState<'drawn' | 'uploaded' | 'typed'>('drawn');
  const appearanceInitialized = useRef(false);
  const dataRef = useRef<SigningData | null>(null);
  const pdfUrlRef = useRef<string | null>(null);
  const pdfSourceKeyRef = useRef<string | null>(null);

  const fetchSigningData = useCallback(
    async (forceRefresh = false) => {
      // Guard: only fetch once unless force refresh
      if (dataRef.current && !forceRefresh) return;

      try {
        const result = await fetchJson<SigningData>(`/sign-requests/${signRequestId}`);

        // Find current user's signer record
        const currentSigner = result.sign_request.signers?.find((s: any) => s.user_id === user?.id);

        if (!currentSigner) {
          toast.error('Bạn không phải là người ký của tài liệu này');
          router.push('/sign-requests');
          return;
        }

        setMySigner(currentSigner);
        dataRef.current = result;
        setData(result);

        // Filter fields assigned to current signer
        const fieldsForMe =
          result.sign_request.fields?.filter((f: SignatureField) => f.assigned_signer_id === currentSigner.id) || [];

        setMyFields(fieldsForMe);
        if (!appearanceInitialized.current) {
          const suggestedAppearance = fieldsForMe.find(
            (field: SignatureField) => field.type === 'signature',
          )?.appearance_config;
          if (suggestedAppearance) setAppearance(suggestedAppearance);
          appearanceInitialized.current = true;
        }

        // Load PDF - use signed version if available
        if (result.sign_request.document.file_path) {
          const signedFilePath = result.sign_request.document.signed_file_path || '';
          const signerCompleted = currentSigner.status === 'signed' || currentSigner.status === 'completed';
          const hasSignedFile = signedFilePath.length > 0;

          if (signerCompleted && !hasSignedFile) {
            // Once this signer has committed, the unsigned source must never
            // be displayed or offered for download while the artifact worker
            // is still producing the signed revision.
            setAwaitingSignedArtifact(true);
            setPdfLoading(false);
            if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
            pdfUrlRef.current = null;
            pdfSourceKeyRef.current = null;
            setPdfUrl(null);
          } else {
            setAwaitingSignedArtifact(false);
            const pdfSourceKey = `${result.sign_request.document.id}:${signedFilePath || result.sign_request.document.file_path}`;
            if (pdfSourceKeyRef.current === pdfSourceKey) return;
            setPdfLoading(true);
            try {
              const endpoint = hasSignedFile
                ? `/documents/${result.sign_request.document.id}/view-signed`
                : `/documents/${result.sign_request.document.id}/view`;

              // Add timestamp to bust cache only when a new signed artifact appears.
              const cacheBuster = hasSignedFile ? `?t=${Date.now()}` : '';

              const pdfResponse = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL}${endpoint}${cacheBuster}`, {
                headers: {
                  Authorization: `Bearer ${accessToken}`,
                },
              });
              if (pdfResponse.ok) {
                const blob = await pdfResponse.blob();
                const nextUrl = URL.createObjectURL(blob);
                const previousUrl = pdfUrlRef.current;

                pdfUrlRef.current = nextUrl;
                pdfSourceKeyRef.current = pdfSourceKey;
                setPdfUrl(nextUrl);
                if (previousUrl) URL.revokeObjectURL(previousUrl);
              }
            } catch (err) {
            } finally {
              setPdfLoading(false);
            }
          }
        }

        // The completed state is rendered in the page itself. This loader also
        // runs after signing, so it must not emit duplicate success feedback.
      } catch (error: any) {
        toast.error(error.message || 'Không thể tải dữ liệu');
        router.push('/sign-requests');
      } finally {
        setLoading(false);
      }
    },
    [accessToken, fetchJson, router, signRequestId, user?.id],
  );

  useEffect(() => {
    void Promise.resolve().then(() => fetchSigningData());

    const interval = setInterval(() => {
      if (!submitting && !signingTransition && (data?.sign_request?.status === 'in_progress' || awaitingSignedArtifact)) {
        fetchSigningData(true);
      }
    }, awaitingSignedArtifact ? 2000 : 10000);

    return () => clearInterval(interval);
  }, [awaitingSignedArtifact, data?.sign_request?.status, fetchSigningData, signingTransition, submitting]);

  useEffect(() => () => {
    if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
  }, []);

  useEffect(() => {
    const signerStatus = mySigner?.status;
    if (signerStatus !== 'signed' && signerStatus !== 'completed') return;
    router.replace(`/sign-requests/${signRequestId}`);
  }, [mySigner?.status, router, signRequestId]);

  const handleSubmit = async (
    signatures = fieldSignatures,
    signatureType: 'drawn' | 'uploaded' | 'typed' = 'drawn',
  ) => {
    // Check if all fields are completed
    if (myFields.some((field) => !signatures[field.id]?.trim())) {
      toast.error(`Vui lòng hoàn thành tất cả ${myFields.length} vùng ký`);
      return;
    }

    setSubmitting(true);
    setSigningTransition(true);

    try {
      // Send field_signatures object (new format)
      const result = await fetchJson(`/sign-requests/${signRequestId}/sign-internal`, {
        method: 'POST',
        body: JSON.stringify({
          field_signatures: signatures,
          signature_type: signatureType,
          appearance,
        }),
      });

      toast.success((result as any).message || 'Ký thành công!');

      // Do not refetch here. Artifact generation is asynchronous and an
      // immediate read can still point at the unsigned source PDF.
      router.replace('/my-tasks');
    } catch (error: any) {
      setSigningTransition(false);
      toast.error(error.message || 'Không thể ký tài liệu');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    const reason = rejectReason.trim();
    if (!reason) {
      toast.error('Vui lòng nhập lý do từ chối');
      return;
    }

    setRejecting(true);
    try {
      const result = await fetchJson(`/sign-requests/${signRequestId}/reject-internal`, {
        method: 'POST',
        body: JSON.stringify({ comment: reason }),
      });

      toast.success((result as any).message || 'Đã từ chối tài liệu');
      setShowRejectForm(false);
      setRejectReason('');

      setTimeout(() => {
        router.push('/my-tasks');
      }, 1000);
    } catch (error: any) {
      toast.error(error.message || 'Không thể từ chối tài liệu');
    } finally {
      setRejecting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Đang tải...</p>
        </div>
      </div>
    );
  }

  if (!data || !mySigner) {
    return null;
  }

  const completedSignerRoute = mySigner.status === 'signed' || mySigner.status === 'completed';
  if (signingTransition || completedSignerRoute) {
    return (
      <div
        className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-6 backdrop-blur-sm"
        role="status"
        aria-live="polite"
        aria-label="Đang hoàn tất chữ ký"
      >
        <div className="w-full max-w-sm rounded-2xl border border-white/40 bg-white p-6 text-center shadow-2xl">
          <div className="mx-auto mb-4 h-11 w-11 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-600" />
          <h2 className="text-lg font-bold text-slate-900">Đang hoàn tất chữ ký</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Hệ thống đang ghi nhận kết quả và chuyển sang bản đã ký.
          </p>
        </div>
      </div>
    );
  }

  // Check if already signed
  const alreadySigned = mySigner.status === 'signed' || mySigner.status === 'completed';
  // The runtime signer snapshot is authoritative. Legacy null values are
  // electronic, so an already-running legacy workflow cannot change method.
  const signingMethod = mySigner.signing_method === 'usb_token' ? 'usb' : 'electronic';
  const signatureFields = myFields.filter((field) => field.type === 'signature');
  const hasFieldValue = (fieldId: number) => {
    const value = fieldSignatures[fieldId];
    return typeof value === 'string' && value.trim().length > 0;
  };
  const remainingSignatureFields = signatureFields.filter((field) => !hasFieldValue(field.id));
  const completedFieldCount = myFields.filter((field) => hasFieldValue(field.id)).length;
  const allFieldsComplete = myFields.length > 0 && completedFieldCount === myFields.length;
  const usbField = signatureFields[0];
  const canApplySignatureToAll =
    !alreadySigned &&
    signatureFields.length > 1 &&
    signatureData.trim().length > 0 &&
    remainingSignatureFields.length > 0;

  const handleApplySignatureToAll = () => {
    if (!signatureData.trim()) {
      toast.error('Hãy ký một ô trước rồi mới áp dụng cho tất cả');
      return;
    }

    const nextSignatures = { ...fieldSignatures };
    for (const field of remainingSignatureFields) {
      nextSignatures[field.id] = signatureData;
    }

    setFieldSignatures(nextSignatures);
    setCompletedFields((prev) => Array.from(new Set([...prev, ...remainingSignatureFields.map((field) => field.id)])));
    toast.success(`Đã áp dụng chữ ký cho ${remainingSignatureFields.length} ô ký còn lại`);
  };

  const handleSelectSignatureAndAppearance = (
    signature: string,
    signatureType: 'drawn' | 'uploaded' | 'typed',
  ) => {
    const nextSignatures = { ...fieldSignatures };
    for (const field of signatureFields) nextSignatures[field.id] = signature;
    setSignatureData(signature);
    setSelectedSignatureType(signatureType);
    setFieldSignatures(nextSignatures);
    setCompletedFields((current) => Array.from(new Set([...current, ...signatureFields.map((field) => field.id)])));
    setAppearanceOpen(false);
    toast.success('Đã lưu chữ ký. Bạn vẫn có thể chỉnh sửa trước khi xác nhận hoàn tất.');
  };

  const handleClearField = (fieldId: number) => {
    const field = myFields.find((item) => item.id === fieldId);
    setFieldSignatures((current) => {
      const next = { ...current };
      delete next[fieldId];
      return next;
    });
    setCompletedFields((current) => current.filter((id) => id !== fieldId));
    if (field?.type === 'signature') setSignatureData('');
  };

  const openFieldEditor = (field: SignatureField, index: number) => {
    setCurrentFieldIndex(index);
    const element = document.getElementById(`field-${field.id}`);
    element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    element?.click();
  };

  const documentTitle = data.sign_request.document.title || data.sign_request.document.original_file_name;
  const headerActions = (
    <div className="grid w-full grid-cols-2 items-center gap-2 md:flex md:w-auto">
      <Button variant="outline" size="sm" onClick={() => router.back()} className="h-9 w-full md:w-auto md:border-transparent md:shadow-none">
        <ArrowLeft className="mr-2 h-4 w-4" />
        Quay lại
      </Button>
      {alreadySigned && awaitingSignedArtifact ? (
        <Button variant="outline" size="sm" disabled className="h-9 w-full md:w-auto">
          <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
          Đang tạo PDF
        </Button>
      ) : (
        <DocumentDownloadMenu
          documentId={data.sign_request.document.id}
          documentNumber={data.sign_request.document.document_number}
          originalFileName={data.sign_request.document.original_file_name}
          status={data.sign_request.document.status}
          signedFilePath={data.sign_request.document.signed_file_path}
          className="h-9 w-full md:w-auto"
        />
      )}
      <span className={`col-span-2 flex h-9 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium md:col-span-1 ${alreadySigned ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-blue-200 bg-blue-50 text-blue-700'}`}>
        {alreadySigned ? <Check className="h-4 w-4" /> : <PenTool className="h-4 w-4" />}
        {alreadySigned ? 'Đã ký' : 'Chờ ký'}
      </span>
    </div>
  );

  const mobileHeader = (
    <div className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 md:hidden">
      <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0" onClick={() => router.back()} aria-label="Quay lại">
        <ArrowLeft className="h-5 w-5" />
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-center text-sm font-bold uppercase tracking-wide text-slate-900">
        {documentTitle}
      </h1>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0" aria-label="Thêm thao tác">
            <MoreHorizontal className="h-5 w-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {!alreadySigned && (
            <DropdownMenuItem onSelect={() => setMobileConfirmOpen(true)}>
              <ListChecks className="mr-2 h-4 w-4" />
              Xem tiến độ và xác nhận
            </DropdownMenuItem>
          )}
          {alreadySigned && awaitingSignedArtifact ? (
            <DropdownMenuItem disabled>
              <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
              Đang tạo bản PDF đã ký
            </DropdownMenuItem>
          ) : (
            <DocumentDownloadMenu
              documentId={data.sign_request.document.id}
              documentNumber={data.sign_request.document.document_number}
              originalFileName={data.sign_request.document.original_file_name}
              status={data.sign_request.document.status}
              signedFilePath={data.sign_request.document.signed_file_path}
              itemsOnly
            />
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-gray-50 md:block md:h-auto md:min-h-screen md:overflow-visible">
      {mobileHeader}
      <div className="hidden md:block">
        <PageHeader
          icon={FileText}
          title={documentTitle}
          description={data.sign_request.document.document_number || `Yêu cầu #${signRequestId}`}
          actions={headerActions}
        />
      </div>

      {/* Main Content */}
      <div className="mx-auto min-h-0 w-full max-w-[1800px] flex-1 md:px-4 md:py-4 lg:px-8 xl:px-6 xl:py-6">
        <div className="grid h-full min-h-0 grid-cols-1 xl:grid-cols-12 xl:gap-6">
          {/* Left: Sidebar */}
          <div className="order-2 hidden xl:order-1 xl:col-span-3 xl:block">
            <InternalSigningSidebar
              signers={data.sign_request.signers}
              activities={[]}
              currentSignerId={mySigner.id}
              approvals={[]}
            />
            <div className="mt-4 space-y-4">
              <SignRequestDiscussion signRequestId={signRequestId} documentId={data.sign_request.document.id} />
              <DossierAttachments documentId={data.sign_request.document.id} />
            </div>
          </div>

          {/* Center: PDF Viewer with Signature Fields */}
          <div className="order-1 h-full min-h-0 xl:order-2 xl:col-span-6">
            <div className="h-full min-h-0 overflow-hidden bg-white md:rounded-xl md:border md:shadow-sm">
                <div className="h-full min-h-0 md:h-[calc(100vh-130px)] md:min-h-[620px] xl:h-[calc(100vh-120px)]">
                  {alreadySigned && awaitingSignedArtifact ? (
                    <div className="flex h-full items-center justify-center bg-slate-100 p-6">
                      <div className="max-w-sm rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-sm">
                        <LoaderCircle className="mx-auto mb-4 h-11 w-11 animate-spin text-emerald-600" />
                        <h2 className="text-lg font-bold text-slate-900">Đang tạo bản PDF đã ký</h2>
                        <p className="mt-2 text-sm leading-6 text-slate-600">
                          Chữ ký đã được ghi nhận. Bản tài liệu đã ký sẽ tự động xuất hiện khi hoàn tất.
                        </p>
                      </div>
                    </div>
                  ) : pdfUrl && myFields.length > 0 ? (
                    <PDFSigningViewer
                      pdfUrl={pdfUrl}
                      fields={alreadySigned ? [] : myFields}
                      signerId={mySigner.id}
                      onFieldClick={(field) => {
                        if (field.type === 'signature') setAppearanceOpen(true);
                      }}
                      guidedMode={false}
                      currentFieldId={undefined}
                      completedFieldIds={completedFields}
                      existingFieldValues={fieldSignatures}
                      signatureAppearance={appearance}
                      signatureSignerName={mySigner.name || mySigner.email || user?.full_name || user?.email || 'Người ký'}
                      signatureSignerPosition={mySigner.position}
                      signatureSigningTimeLabel="Khi xác nhận"
                      readOnly={signingMethod === 'usb'}
                      manageSignatureExternally={signingMethod === 'electronic'}
                      onFieldClear={handleClearField}
                      onFieldComplete={(fieldId, signature) => {
                        const signedField = myFields.find((field) => field.id === fieldId);
                        if (signedField?.type === 'signature') {
                          setSignatureData(signature);
                        }
                        setFieldSignatures((prev) => ({
                          ...prev,
                          [fieldId]: signature,
                        }));
                        setCompletedFields((prev) => Array.from(new Set([...prev, fieldId])));

                        // Move to next field in guided mode
                        if (guidedMode && currentFieldIndex < myFields.length - 1) {
                          setCurrentFieldIndex((prev) => prev + 1);
                        }
                      }}
                    />
                  ) : pdfUrl ? (
                    <SimplePDFViewer pdfUrl={pdfUrl} />
                  ) : (
                    <div className="flex h-full items-center justify-center rounded-lg bg-gray-100">
                      <div className="text-center">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
                        <p className="text-gray-600">Đang tải PDF...</p>
                      </div>
                    </div>
                  )}
                </div>
            </div>
          </div>

          {/* Right: Signature Panel or Download */}
          <div className="order-3 hidden xl:order-3 xl:col-span-3 xl:block">
            {!alreadySigned ? (
              <div className="bg-white rounded-lg shadow-sm border">
                <div className="p-4 border-b">
                  <h2 className="text-lg font-semibold flex items-center gap-2">
                    <PenTool className="w-5 h-5 text-gray-600" />
                    Tiến độ ký
                  </h2>
                </div>
                <div className="p-4 space-y-4">
                  {signingMethod === 'electronic' && (
                    <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm font-medium text-blue-900">
                      Yêu cầu ký điện tử
                    </p>
                  )}
                  {signingMethod === 'usb' && usbField && (
                    <UsbTokenSigningPanel
                      signRequestId={signRequestId}
                      field={usbField}
                      signerName={mySigner.name}
                      onComplete={() => {
                        setSigningTransition(true);
                        router.replace('/my-tasks');
                      }}
                    />
                  )}
                  {signingMethod === 'usb' && !usbField && (
                    <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                      Chưa có field chữ ký được gán cho bạn.
                    </p>
                  )}
                  {signingMethod === 'electronic' && (
                    <>
                      {/* Progress */}
                      {myFields.length > 0 && (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-gray-600">Đã hoàn thành</span>
                            <span className="font-semibold text-blue-600">
                              {completedFieldCount} / {myFields.length}
                            </span>
                          </div>
                          <div className="w-full bg-gray-200 rounded-full h-2">
                            <div
                              className="bg-blue-600 h-2 rounded-full transition-all"
                              style={{
                                width: `${(completedFieldCount / myFields.length) * 100}%`,
                              }}
                            />
                          </div>

                          {/* Field list */}
                          <div className="space-y-2 mt-4">
                            {myFields.map((field, idx) => {
                              const isCompleted = hasFieldValue(field.id);
                              const isCurrent = guidedMode && idx === currentFieldIndex;
                              return (
                                <button
                                  type="button"
                                  key={field.id}
                                  onClick={() => openFieldEditor(field, idx)}
                                  className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left text-sm transition ${
                                    isCurrent
                                      ? 'border-blue-300 bg-blue-50 shadow-sm ring-2 ring-blue-100'
                                      : isCompleted
                                        ? 'border-emerald-200 bg-emerald-50/70'
                                        : 'border-slate-200 bg-white hover:border-blue-200 hover:bg-blue-50/40 hover:shadow-sm'
                                  }`}
                                >
                                  <span
                                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${isCompleted ? 'bg-emerald-100 text-emerald-700' : isCurrent ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                                  >
                                    {isCompleted ? (
                                      <Check className="h-4 w-4" aria-hidden="true" />
                                    ) : (
                                      <SigningFieldIcon field={field} />
                                    )}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span
                                      className={`block truncate font-semibold ${isCompleted ? 'text-emerald-800' : 'text-slate-800'}`}
                                    >
                                      {getResolvedFieldLabel(field)}
                                    </span>
                                    <span
                                      className={`mt-0.5 block text-xs ${isCompleted ? 'text-emerald-600' : 'text-slate-500'}`}
                                    >
                                      Trang {field.pageIndex + 1} ·{' '}
                                      {isCompleted ? 'Đã hoàn thành' : isCurrent ? 'Đang thực hiện' : 'Chưa hoàn thành'}
                                    </span>
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                            <span aria-hidden="true">💡</span>
                            Chọn trường trong danh sách hoặc trên PDF để nhập và chỉnh sửa trước khi xác nhận.
                          </p>

                          {signatureFields.length > 1 && (
                            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
                              <div className="mb-2 text-sm font-medium text-blue-900">Áp dụng chữ ký hàng loạt</div>
                              <p className="mb-3 text-xs text-blue-700">
                                Ký một ô đầu tiên rồi dùng lại đúng chữ ký đó cho các ô chữ ký còn lại.
                              </p>
                              <Button
                                type="button"
                                variant="outline"
                                onClick={handleApplySignatureToAll}
                                disabled={!canApplySignatureToAll || submitting || rejecting}
                                className="w-full border-blue-300 bg-white text-blue-700 hover:bg-blue-100"
                              >
                                Áp dụng chữ ký này cho {remainingSignatureFields.length} ô còn lại
                              </Button>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Submit Button */}
                      <div className="flex flex-col gap-2 pt-4 border-t">
                        <Button
                          onClick={() => setFinalConfirmOpen(true)}
                          disabled={submitting || rejecting || !allFieldsComplete}
                          className="w-full bg-green-600 hover:bg-green-700"
                        >
                          {submitting ? (
                            <>
                              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                              Đang ký...
                            </>
                          ) : (
                            <>
                              <Check className="w-4 h-4 mr-2" />
                              Xác nhận và hoàn tất
                            </>
                          )}
                        </Button>
                        {showRejectForm ? (
                          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
                            <label className="mb-2 block font-medium text-red-900">Lý do từ chối</label>
                            <textarea
                              value={rejectReason}
                              onChange={(event) => setRejectReason(event.target.value)}
                              placeholder="Nhập lý do từ chối ký tài liệu này..."
                              className="min-h-[96px] w-full rounded-md border border-red-200 bg-white px-3 py-2 text-sm outline-none ring-0 placeholder:text-gray-400 focus:border-red-400"
                              disabled={rejecting || submitting}
                            />
                            <div className="mt-3 flex gap-2">
                              <Button
                                type="button"
                                variant="destructive"
                                onClick={handleReject}
                                disabled={rejecting || submitting}
                                className="flex-1"
                              >
                                <XCircle className="mr-2 h-4 w-4" />
                                {rejecting ? 'Đang từ chối...' : 'Xác nhận từ chối'}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                  setShowRejectForm(false);
                                  setRejectReason('');
                                }}
                                disabled={rejecting || submitting}
                              >
                                Hủy
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="destructive"
                            onClick={() => setShowRejectForm(true)}
                            disabled={submitting || rejecting}
                            className="w-full"
                          >
                            <XCircle className="mr-2 h-4 w-4" />
                            Từ chối ký
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          onClick={() => router.back()}
                          disabled={submitting || rejecting}
                          className="w-full"
                          size="sm"
                        >
                          Hủy
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-green-50 border border-green-200 rounded-lg shadow-sm">
                <div className="p-6 text-center">
                  <Check className="w-12 h-12 text-green-600 mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-green-900 mb-2">Đã ký thành công</h3>
                  <p className="text-green-700 mb-4 text-sm">
                    Bạn đã ký tài liệu này vào {new Date(mySigner.signed_at).toLocaleString('vi-VN')}
                  </p>
                  {awaitingSignedArtifact && (
                    <p className="rounded-lg bg-white/70 px-3 py-2 text-sm text-emerald-800">
                      Bản PDF đã ký đang được tạo, vui lòng chờ trong giây lát.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <SignatureModal
        open={appearanceOpen}
        onClose={() => setAppearanceOpen(false)}
        onConfirm={(signature, signatureType) => {
          handleSelectSignatureAndAppearance(signature, signatureType);
        }}
        signerName={mySigner.name || mySigner.email || user?.full_name || user?.email || 'Người ký'}
        title={user?.signature_image_url ? 'Xác nhận chữ ký và cách hiển thị' : 'Tạo chữ ký và chọn cách hiển thị'}
        appearance={appearance}
        onAppearanceChange={setAppearance}
        appearanceDigital={false}
        confirmLabel="Lưu chữ ký"
      />

      <Dialog open={finalConfirmOpen} onOpenChange={setFinalConfirmOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Xác nhận hoàn tất ký</DialogTitle>
            <DialogDescription>
              Bạn đã hoàn thành đủ {completedFieldCount}/{myFields.length} trường. Sau khi xác nhận,
              nội dung và chữ ký sẽ được gửi vào quy trình và không thể chỉnh sửa tại màn hình này.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
              <Check className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>Tất cả trường đã sẵn sàng. Bạn vẫn có thể đóng hộp thoại để quay lại chỉnh sửa.</span>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFinalConfirmOpen(false)}>
              Quay lại chỉnh sửa
            </Button>
            <Button
              type="button"
              className="bg-green-600 hover:bg-green-700"
              disabled={submitting}
              onClick={() => {
                setFinalConfirmOpen(false);
                void handleSubmit(fieldSignatures, selectedSignatureType);
              }}
            >
              <Check className="mr-2 h-4 w-4" />
              {submitting ? 'Đang hoàn tất...' : 'Xác nhận ký'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!alreadySigned && (
        <div className="fixed inset-x-0 bottom-0 z-50 rounded-t-3xl border-t border-slate-200 bg-white/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-16px_45px_rgba(15,23,42,0.16)] backdrop-blur-xl md:hidden">
          <div className="mx-auto mb-3 h-1 w-12 rounded-full bg-slate-300" aria-hidden="true" />
          <div className="mb-3 flex items-center gap-3">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${allFieldsComplete ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}`}>
              {allFieldsComplete ? <Check className="h-5 w-5" /> : <PenTool className="h-5 w-5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-slate-900">
                {signingMethod === 'usb' ? 'Sẵn sàng ký bằng USB Token' : `${allFieldsComplete ? 'Đã chọn đủ' : 'Đã chọn'} ${completedFieldCount} / ${myFields.length} vị trí ký`}
              </span>
              <span className="block truncate text-xs text-slate-500">
                {signingMethod === 'usb' ? 'Mở bảng xác nhận để tiếp tục' : allFieldsComplete ? 'Tất cả vị trí bắt buộc đã được chọn' : 'Chạm vào vị trí được đánh dấu trên tài liệu'}
              </span>
            </span>
            <Button type="button" variant="ghost" size="icon" onClick={() => setMobileConfirmOpen(true)} aria-label="Xem danh sách vị trí ký">
              <ListChecks className="h-5 w-5" />
            </Button>
          </div>
          <Button
            type="button"
            className="h-12 w-full text-sm font-semibold shadow-lg shadow-blue-600/20"
            disabled={signingMethod === 'electronic' && !allFieldsComplete}
            onClick={() => setMobileConfirmOpen(true)}
          >
            Tiếp tục xác nhận ký
          </Button>
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-800">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
            Kéo, phóng to hoặc thu nhỏ để xem nội dung và chọn đúng vị trí ký.
          </p>
        </div>
      )}

      {mobileConfirmOpen && !alreadySigned && (
        <div className="fixed inset-0 z-[90] md:hidden">
          <button
            type="button"
            aria-label="Đóng xác nhận ký"
            className="absolute inset-0 bg-slate-950/45 backdrop-blur-[1px]"
            onClick={() => setMobileConfirmOpen(false)}
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-sign-confirm-title"
            className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl"
          >
            <div className="shrink-0 px-4 pb-3 pt-2">
              <div className="mx-auto mb-3 h-1 w-12 rounded-full bg-slate-300" aria-hidden="true" />
              <div className="flex items-center justify-between">
                <h2 id="mobile-sign-confirm-title" className="text-lg font-bold text-slate-900">Xác nhận ký</h2>
                <Button type="button" variant="ghost" size="icon" onClick={() => setMobileConfirmOpen(false)} aria-label="Đóng">
                  <X className="h-5 w-5" />
                </Button>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
              {signingMethod === 'electronic' ? (
                <>
                  <div className={`flex items-center gap-3 rounded-xl border p-4 ${allFieldsComplete ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white ${allFieldsComplete ? 'bg-emerald-600' : 'bg-amber-500'}`}>
                      {allFieldsComplete ? <Check className="h-5 w-5" /> : <PenTool className="h-5 w-5" />}
                    </span>
                    <span>
                      <span className="block text-sm font-semibold">{allFieldsComplete ? 'Đã chọn đủ' : 'Đã chọn'} {completedFieldCount} / {myFields.length} vị trí ký</span>
                      <span className="block text-xs">{allFieldsComplete ? 'Tất cả vị trí bắt buộc đã được chọn' : 'Quay lại tài liệu để hoàn thành vị trí còn thiếu'}</span>
                    </span>
                  </div>

                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-slate-900">Vị trí ký</h3>
                    <div className="space-y-2">
                      {myFields.map((field, index) => {
                        const isCompleted = hasFieldValue(field.id);
                        return (
                          <button
                            type="button"
                            key={field.id}
                            onClick={() => {
                              setMobileConfirmOpen(false);
                              window.setTimeout(() => openFieldEditor(field, index), 180);
                            }}
                            className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm"
                          >
                            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${isCompleted ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                              {isCompleted ? <Check className="h-5 w-5" /> : <SigningFieldIcon field={field} />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-slate-900">{getResolvedFieldLabel(field)}</span>
                              <span className="block text-xs text-slate-500">Trang {field.pageIndex + 1} · {isCompleted ? 'Đã chọn' : 'Chưa hoàn thành'}</span>
                            </span>
                            <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <details className="rounded-xl border border-slate-200 bg-white">
                    <summary className="flex cursor-pointer list-none items-center gap-3 p-4 text-sm font-semibold text-slate-800">
                      <Paperclip className="h-5 w-5 text-slate-500" />
                      <span className="flex-1">Tài liệu bổ sung <span className="font-normal text-slate-500">(không bắt buộc)</span></span>
                      <ChevronRight className="h-5 w-5 text-slate-400" />
                    </summary>
                    <div className="border-t p-3">
                      <DossierAttachments documentId={data.sign_request.document.id} />
                    </div>
                  </details>

                  <details className="rounded-xl border border-slate-200 bg-white">
                    <summary className="flex cursor-pointer list-none items-center gap-3 p-4 text-sm font-semibold text-slate-800">
                      <MessagesSquare className="h-5 w-5 text-blue-600" />
                      <span className="flex-1">Thảo luận và bình luận</span>
                      <ChevronRight className="h-5 w-5 text-slate-400" />
                    </summary>
                    <div className="border-t p-3">
                      <SignRequestDiscussion signRequestId={signRequestId} documentId={data.sign_request.document.id} />
                    </div>
                  </details>

                  {showRejectForm && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3">
                      <label className="mb-2 block text-sm font-semibold text-red-900">Lý do từ chối</label>
                      <textarea
                        value={rejectReason}
                        onChange={(event) => setRejectReason(event.target.value)}
                        placeholder="Nhập lý do từ chối ký tài liệu này..."
                        className="min-h-24 w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-sm outline-none focus:border-red-400"
                        disabled={rejecting || submitting}
                      />
                    </div>
                  )}
                </>
              ) : usbField ? (
                <UsbTokenSigningPanel
                  signRequestId={signRequestId}
                  field={usbField}
                  signerName={mySigner.name}
                  onComplete={() => {
                    setMobileConfirmOpen(false);
                    setSigningTransition(true);
                    router.replace('/my-tasks');
                  }}
                />
              ) : (
                <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Chưa có field chữ ký USB Token được gán cho bạn.</p>
              )}
            </div>

            {signingMethod === 'electronic' && (
              <div className="shrink-0 space-y-2 border-t bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
                <Button
                  type="button"
                  disabled={!allFieldsComplete || submitting || rejecting}
                  className="h-12 w-full bg-green-600 font-semibold hover:bg-green-700"
                  onClick={() => void handleSubmit(fieldSignatures, selectedSignatureType)}
                >
                  <Check className="mr-2 h-5 w-5" />
                  {submitting ? 'Đang hoàn tất...' : 'Xác nhận và hoàn tất'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting || rejecting}
                  className="h-11 w-full border-red-300 text-red-600 hover:bg-red-50 hover:text-red-700"
                  onClick={() => {
                    if (showRejectForm) void handleReject();
                    else setShowRejectForm(true);
                  }}
                >
                  <XCircle className="mr-2 h-5 w-5" />
                  {rejecting ? 'Đang từ chối...' : showRejectForm ? 'Xác nhận từ chối ký' : 'Từ chối ký'}
                </Button>
                <Button type="button" variant="ghost" className="h-10 w-full" onClick={() => setMobileConfirmOpen(false)}>
                  Hủy
                </Button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
