'use client';

import { useCallback, useEffect, useState, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { ArrowLeft, PenTool, Check, FileText, XCircle } from 'lucide-react';
import SignatureCanvas from 'react-signature-canvas';
import InternalSigningSidebar from '@/components/signing/InternalSigningSidebar';
import PDFSigningViewer from '@/components/pdf/PDFSigningViewer';
import SimplePDFViewer from '@/components/pdf/SimplePDFViewer';
import { DossierAttachments } from '@/components/documents/dossier-attachments';
import { SignRequestDiscussion } from '@/components/sign-requests/sign-request-discussion';
import { DocumentDownloadMenu } from '@/components/documents/document-download-menu';
import type { SignFieldType } from '@/lib/sign-field.helper';
import { toast } from 'sonner';
import { UsbTokenSigningPanel } from '@/components/signing/UsbTokenSigningPanel';


interface SignatureField {
  id: number;
  type: SignFieldType;
  pageIndex: number;
  page?: number;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  assigned_signer_id?: number;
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
  const signRequestId = parseInt(params.id as string);
  const sigCanvasRef = useRef<SignatureCanvas>(null);

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<SigningData | null>(null);
  const [signatureData, setSignatureData] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [mySigner, setMySigner] = useState<any>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [myFields, setMyFields] = useState<SignatureField[]>([]);
  const [currentFieldId, setCurrentFieldId] = useState<number | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [guidedMode, setGuidedMode] = useState(true);  // Enable guided mode
  const [currentFieldIndex, setCurrentFieldIndex] = useState(0);
  const [completedFields, setCompletedFields] = useState<number[]>([]);
  const [fieldSignatures, setFieldSignatures] = useState<Record<number, string>>({});
  const [signingMethod, setSigningMethod] = useState<'electronic' | 'usb' | null>(null);

  const fetchSigningData = useCallback(async (forceRefresh = false) => {
    // Guard: only fetch once unless force refresh
    if (data && !forceRefresh) return;
    
    try {
      const result = await fetchJson<SigningData>(`/sign-requests/${signRequestId}`);
      
      // Find current user's signer record
      const currentSigner = result.sign_request.signers?.find(
        (s: any) => s.user_id === user?.id
      );

      if (!currentSigner) {
        toast.error('Bạn không phải là người ký của tài liệu này');
        router.push('/sign-requests');
        return;
      }

      setMySigner(currentSigner);
      setData(result);
      const hasUsbToken = result.sign_request.signers.some((signer) => signer.signing_method === 'usb_token');
      const hasElectronic = result.sign_request.signers.some((signer) => signer.signing_method === 'electronic');
      const lockedMethod = hasUsbToken && !hasElectronic ? 'usb' : hasElectronic && !hasUsbToken ? 'electronic' : null;
      if (lockedMethod) setSigningMethod(lockedMethod);

      // Filter fields assigned to current signer
      const fieldsForMe = result.sign_request.fields?.filter(
        (f: SignatureField) => f.assigned_signer_id === currentSigner.id
      ) || [];


      setMyFields(fieldsForMe);

      // Load PDF - use signed version if available
      if (result.sign_request.document.file_path) {
        setPdfLoading(true);
        try {
          // Check if signed file exists
          const hasSignedFile = result.sign_request.document.signed_file_path && 
                                result.sign_request.document.signed_file_path.length > 0;
          
          const endpoint = hasSignedFile 
            ? `/documents/${result.sign_request.document.id}/view-signed`
            : `/documents/${result.sign_request.document.id}/view`;
          
          // Add timestamp to bust cache
          const timestamp = Date.now();
          const cacheBuster = hasSignedFile ? `?t=${timestamp}` : '';
          
          const pdfResponse = await fetch(
            `${process.env.NEXT_PUBLIC_API_BASE_URL}${endpoint}${cacheBuster}`,
            {
              headers: {
                'Authorization': `Bearer ${tokens?.accessToken}`
              }
            }
          );
          if (pdfResponse.ok) {
            const blob = await pdfResponse.blob();
            
            // Revoke old URL to prevent memory leak
            if (pdfUrl) {
              URL.revokeObjectURL(pdfUrl);
            }
            
            const url = URL.createObjectURL(blob);
            setPdfUrl(url);
          }
        } catch (err) {
        } finally {
          setPdfLoading(false);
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
  }, [data, fetchJson, pdfUrl, router, signRequestId, tokens, user]);

  useEffect(() => {
    void Promise.resolve().then(() => fetchSigningData());

    const interval = setInterval(() => {
      if (data?.sign_request?.status === 'in_progress') {
        fetchSigningData(true);
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [data?.sign_request?.status, fetchSigningData]);

  const handleClear = () => {
    sigCanvasRef.current?.clear();
    setSignatureData('');
  };

  const handleSubmit = async () => {
    // Check if all fields are completed
    if (myFields.length > 0 && completedFields.length < myFields.length) {
      toast.error(`Vui lòng hoàn thành tất cả ${myFields.length} vùng ký`);
      return;
    }

    setSubmitting(true);

    try {
      // Send field_signatures object (new format)
      const result = await fetchJson(`/sign-requests/${signRequestId}/sign-internal`, {
        method: 'POST',
        body: JSON.stringify({
          field_signatures: fieldSignatures,
          signature_type: 'drawn'
        })
      });
      
      toast.success((result as any).message || 'Ký thành công!');
      
      // Turn off guided mode
      setGuidedMode(false);
      
      // Refetch data to update PDF with signatures
      await fetchSigningData(true);
      
      // Redirect to my-tasks page
      setTimeout(() => {
        router.push('/my-tasks');
      }, 1500);
      
    } catch (error: any) {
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
        body: JSON.stringify({ comment: reason })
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

  // Check if already signed
  const alreadySigned = mySigner.status === 'signed' || mySigner.status === 'completed';
  const hasUsbTokenMethod = data.sign_request.signers.some((signer) => signer.signing_method === 'usb_token');
  const hasElectronicMethod = data.sign_request.signers.some((signer) => signer.signing_method === 'electronic');
  const hasMixedSigningMethods = hasUsbTokenMethod && hasElectronicMethod;
  const lockedSigningMethod = hasUsbTokenMethod && !hasElectronicMethod
    ? 'usb'
    : hasElectronicMethod && !hasUsbTokenMethod
      ? 'electronic'
      : null;
  const signerOrders = data.sign_request.signers.map((signer) => signer.signing_order);
  const usbConfigurationError =
    hasMixedSigningMethods
      ? 'Yêu cầu có dữ liệu phương thức ký không nhất quán và đã bị khóa.'
      : lockedSigningMethod === 'electronic'
      ? 'Yêu cầu này đã chọn luồng ký điện tử và sẽ tạo watermark khi hoàn tất.'
      : data.sign_request.workflow_type !== 'sequential'
        ? 'USB Token chỉ hỗ trợ luồng ký tuần tự.'
        : data.sign_request.signers.some((signer) => !signer.is_internal)
          ? 'USB Token yêu cầu toàn bộ người ký là người dùng nội bộ.'
          : signerOrders.some((order) => !Number.isInteger(order) || Number(order) <= 0) || new Set(signerOrders).size !== signerOrders.length
            ? 'Mỗi người ký USB Token phải có một thứ tự ký riêng.'
            : null;
  const electronicConfigurationError =
    hasMixedSigningMethods
      ? 'Yêu cầu có dữ liệu phương thức ký không nhất quán và đã bị khóa.'
      : lockedSigningMethod === 'usb'
      ? 'Yêu cầu này đã chọn luồng USB Token; không thể chuyển sang ký điện tử có watermark.'
      : null;
  const signatureFields = myFields.filter((field) => field.type === 'signature');
  const hasFieldValue = (fieldId: number) => {
    const value = fieldSignatures[fieldId];
    return typeof value === 'string' && value.trim().length > 0;
  };
  const remainingSignatureFields = signatureFields.filter((field) => !hasFieldValue(field.id));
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

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.back()}
                className="shrink-0"
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Quay lại
              </Button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-gray-400 sm:h-5 sm:w-5" />
                  <h1 className="truncate text-base font-semibold sm:text-xl">
                    {data.sign_request.document.title || data.sign_request.document.original_file_name}
                  </h1>
                </div>
                <p className="mt-1 truncate text-xs text-gray-500 sm:text-sm">
                  {data.sign_request.document.document_number}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <DocumentDownloadMenu documentId={data.sign_request.document.id} documentNumber={data.sign_request.document.document_number} originalFileName={data.sign_request.document.original_file_name} status={data.sign_request.document.status} signedFilePath={data.sign_request.document.signed_file_path} />
              {alreadySigned ? (
                <div className="flex items-center gap-2 text-green-600 bg-green-50 px-4 py-2 rounded-lg">
                  <Check className="w-4 h-4" />
                  <span className="text-sm font-medium">Đã ký</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-blue-600 bg-blue-50 px-4 py-2 rounded-lg">
                  <PenTool className="w-4 h-4" />
                  <span className="text-sm font-medium">Chờ ký</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-[1800px] mx-auto px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 xl:gap-6">
          {/* Left: Sidebar */}
          <div className="order-2 xl:order-1 xl:col-span-3">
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
          <div className="order-1 xl:order-2 xl:col-span-6">
            <div className="bg-white rounded-lg shadow-sm border">
              <div className="p-4 border-b">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <FileText className="w-5 h-5 text-gray-600" />
                  Xem tài liệu
                </h2>
                {myFields.length > 0 && (
                  <p className="text-sm text-gray-500 mt-1">
                    Click vào vùng màu xanh để ký
                  </p>
                )}
              </div>
              <div className="p-4">
                <div className="h-[calc(100vh-250px)] min-h-[520px] sm:min-h-[620px] xl:h-[760px]">
                {pdfUrl && myFields.length > 0 ? (
                  <PDFSigningViewer
                    pdfUrl={pdfUrl}
                    fields={alreadySigned ? [] : myFields}
                    signerId={mySigner.id}
                    onFieldClick={(field) => {
                    }}
                    guidedMode={false}
                    currentFieldId={undefined}
                    completedFieldIds={completedFields}
                    existingFieldValues={fieldSignatures}
                    readOnly={signingMethod === 'usb'}
                    onFieldComplete={(fieldId, signature) => {
                      const signedField = myFields.find((field) => field.id === fieldId);
                      if (signedField?.type === 'signature') {
                        setSignatureData(signature);
                      }
                      setFieldSignatures(prev => ({ ...prev, [fieldId]: signature }));
                      setCompletedFields(prev => Array.from(new Set([...prev, fieldId])));
                      
                      // Move to next field in guided mode
                      if (guidedMode && currentFieldIndex < myFields.length - 1) {
                        setCurrentFieldIndex(prev => prev + 1);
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
          </div>

          {/* Right: Signature Panel or Download */}
          <div className="order-3 xl:order-3 xl:col-span-3">
            {!alreadySigned ? (
              <div className="bg-white rounded-lg shadow-sm border">
                <div className="p-4 border-b">
                  <h2 className="text-lg font-semibold flex items-center gap-2">
                    <PenTool className="w-5 h-5 text-gray-600" />
                    Tiến độ ký
                  </h2>
                </div>
                <div className="p-4 space-y-4">
                  {!signingMethod && (
                    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                      <p className="font-semibold text-slate-900">Bạn muốn ký bằng phương thức nào?</p>
                      <Button className="w-full" disabled={Boolean(electronicConfigurationError)} onClick={() => setSigningMethod('electronic')}><PenTool className="mr-2 h-4 w-4" />Ký điện tử</Button>
                      <Button variant="outline" className="w-full" disabled={Boolean(usbConfigurationError)} onClick={() => setSigningMethod('usb')}><FileText className="mr-2 h-4 w-4" />Ký số bằng USB Token</Button>
                      {(usbConfigurationError || electronicConfigurationError) && (
                        <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">
                          {usbConfigurationError || electronicConfigurationError}
                        </p>
                      )}
                    </div>
                  )}
                  {signingMethod === 'usb' && usbField && (
                    <UsbTokenSigningPanel signRequestId={signRequestId} field={usbField} signerName={mySigner.name} onComplete={() => { void fetchSigningData(true); }} />
                  )}
                  {signingMethod === 'usb' && !usbField && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Chưa có field chữ ký được gán cho bạn.</p>}
                  {signingMethod === 'usb' && !lockedSigningMethod && <Button variant="ghost" className="w-full" onClick={() => setSigningMethod(null)}>Đổi phương thức ký</Button>}
                  {signingMethod === 'electronic' && (
                  <>
                  {/* Progress */}
                  {myFields.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-gray-600">Đã hoàn thành</span>
                        <span className="font-semibold text-blue-600">
                          {completedFields.length} / {myFields.length}
                        </span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2">
                        <div 
                          className="bg-blue-600 h-2 rounded-full transition-all"
                          style={{ width: `${(completedFields.length / myFields.length) * 100}%` }}
                        />
                      </div>
                      
                      {/* Field list */}
                      <div className="space-y-2 mt-4">
                        {myFields.map((field, idx) => {
                          const isCompleted = completedFields.includes(field.id);
                          const isCurrent = guidedMode && idx === currentFieldIndex;
                          return (
                            <div 
                              key={field.id}
                              className={`flex items-center gap-2 p-2 rounded text-sm ${
                                isCurrent ? 'bg-blue-50 border border-blue-200' :
                                isCompleted ? 'bg-green-50' : 'bg-gray-50'
                              }`}
                            >
                              {isCompleted ? (
                                <Check className="w-4 h-4 text-green-600" />
                              ) : isCurrent ? (
                                <div className="w-4 h-4 rounded-full border-2 border-blue-600 animate-pulse" />
                              ) : (
                                <div className="w-4 h-4 rounded-full border-2 border-gray-300" />
                              )}
                              <span className={isCompleted ? 'text-green-700' : 'text-gray-700'}>
                                {field.type === 'signature' ? '✍️ Chữ ký' : '📝 Văn bản'} - Trang {field.pageIndex + 1}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      
                      <p className="text-xs text-gray-500 mt-3">
                        💡 Click vào vùng màu vàng trên PDF để ký
                      </p>

                      {signatureFields.length > 1 && (
                        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
                          <div className="mb-2 text-sm font-medium text-blue-900">
                            Áp dụng chữ ký hàng loạt
                          </div>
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
                      onClick={handleSubmit}
                      disabled={submitting || rejecting || completedFields.length < myFields.length}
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
                          Hoàn tất ký ({completedFields.length}/{myFields.length})
                        </>
                      )}
                    </Button>
                    {showRejectForm ? (
                      <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
                        <label className="mb-2 block font-medium text-red-900">
                          Lý do từ chối
                        </label>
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
                  {!lockedSigningMethod && (
                    <Button variant="ghost" className="w-full" onClick={() => setSigningMethod(null)}>
                      Đổi phương thức ký
                    </Button>
                  )}
                  </>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-green-50 border border-green-200 rounded-lg shadow-sm">
                <div className="p-6 text-center">
                  <Check className="w-12 h-12 text-green-600 mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-green-900 mb-2">
                    Đã ký thành công
                  </h3>
                  <p className="text-green-700 mb-4 text-sm">
                    Bạn đã ký tài liệu này vào {new Date(mySigner.signed_at).toLocaleString('vi-VN')}
                  </p>
                  
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}



