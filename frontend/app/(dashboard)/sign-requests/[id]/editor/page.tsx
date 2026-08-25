"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ExternalLink,
  PenLine,
  Redo2,
  RotateCcw,
  Save,
  Send,
  TextCursorInput,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { PDFCanvasViewer } from "@/components/pdf/PDFCanvasViewer";
import { Button } from "@/components/ui/button";
import {
  getDefaultFieldLabel,
  getDefaultFieldPlaceholder,
  getResolvedFieldLabel,
} from "@/lib/sign-field.helper";
import { useDestructiveConfirmation } from "@/components/providers/destructive-confirmation-provider";
import { SignRequestDiscussion } from "@/components/sign-requests/sign-request-discussion";

interface Field {
  id?: number;
  type: "signature" | "text" | "date" | "checkbox";
  pageIndex: number;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  required: boolean;
  label?: string;
  placeholder?: string;
  assigned_signer_id?: number | null;
  signer_name?: string;
  appearance_config?: SignatureAppearanceConfig;
}

interface SignatureAppearanceConfig {
  appearanceType: "TEXT_ONLY" | "IMAGE_ONLY" | "IMAGE_AND_TEXT" | "INVISIBLE";
  useSignerImage: boolean;
  useSeal: boolean;
  showSignerName: boolean;
  showPosition: boolean;
  showSigningTime: boolean;
  showIssuer: boolean;
  customLabel: string | null;
  layout: "AUTO" | "LEFT_IMAGE_RIGHT_TEXT" | "TOP_IMAGE_BOTTOM_TEXT";
}

const DEFAULT_APPEARANCE: SignatureAppearanceConfig = {
  appearanceType: "IMAGE_AND_TEXT",
  useSignerImage: true,
  useSeal: false,
  showSignerName: true,
  showPosition: true,
  showSigningTime: true,
  showIssuer: true,
  customLabel: null,
  layout: "AUTO",
};

interface Signer {
  id: number;
  name: string;
  email: string;
  role?: string;
  is_internal?: boolean;
}

interface Participant {
  key: string;
  kind: "approver" | "signer";
  name: string;
  email: string | null;
  order: number;
  signer_id?: number;
  signing_method?:
    | "INTERNAL_ELECTRONIC_SIGN"
    | "USB_TOKEN_SIGN"
    | "EXTERNAL_SIGN"
    | string
    | null;
  field_requirement?: "OPTIONAL" | "EXACTLY_ONE_SIGNATURE";
}

interface EditorData {
  signRequest?: {
    id: number;
    title?: string;
    status?: string;
    flow_state?: string;
    document?: {
      id: number;
      title?: string;
      original_file_name?: string;
    };
    signers?: Signer[];
  };
  fields?: Field[];
  participants?: Participant[];
}

const FIELD_OPTIONS: Array<{
  key: string;
  type: Field["type"];
  label: string;
  icon: any;
  preset?: "full-name";
}> = [
  { key: "signature", type: "signature", label: "Chữ ký", icon: PenLine },
  {
    key: "full-name",
    type: "text",
    label: "Họ và tên",
    icon: TextCursorInput,
    preset: "full-name",
  },
  { key: "text", type: "text", label: "Ô nhập chữ", icon: TextCursorInput },
  { key: "date", type: "date", label: "Ngày ký", icon: CalendarDays },
  { key: "checkbox", type: "checkbox", label: "Checkbox", icon: CheckSquare },
];

export default function SignRequestEditorPage() {
  const params = useParams();
  const router = useRouter();
  const { fetchJson } = useAuth();
  const queryClient = useQueryClient();
  const confirmDestructive = useDestructiveConfirmation();
  const signRequestId = Number(params.id);

  const [fields, setFields] = useState<Field[]>([]);
  const [selectedSigner, setSelectedSigner] = useState<number | null>(null);
  const [selectedFieldType, setSelectedFieldType] =
    useState<Field["type"]>("signature");
  const [selectedFieldPreset, setSelectedFieldPreset] = useState<
    "full-name" | null
  >(null);
  const [fieldHistory, setFieldHistory] = useState<Field[][]>([]);
  const [fieldFuture, setFieldFuture] = useState<Field[][]>([]);
  const [requestedPage, setRequestedPage] = useState<number | null>(null);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);

  const { data: editorData, isLoading } = useQuery<EditorData>({
    queryKey: ["sign-request-editor", signRequestId],
    queryFn: async () =>
      fetchJson(
        `/sign-requests/${signRequestId}/editor`,
      ) as Promise<EditorData>,
  });

  const signRequest = editorData?.signRequest;
  const isEditable =
    signRequest?.flow_state === "DRAFT" ||
    ["draft", "rejected", "cancelled"].includes(signRequest?.status ?? "");
  const isReadOnly = !isEditable;
  const canCancelAndRecreate = Boolean(
    signRequest &&
    !["completed", "cancelled"].includes(signRequest.status ?? ""),
  );

  const allSigners: Signer[] = signRequest?.signers || [];
  const signers = allSigners.filter(
    (signer) => signer.role === "signer" || !signer.role,
  );
  const signerColors = [
    {
      border: "border-blue-500",
      bg: "bg-blue-50",
      badge: "bg-blue-100 text-blue-700",
      icon: "bg-blue-100 text-blue-600",
    },
    {
      border: "border-green-500",
      bg: "bg-green-50",
      badge: "bg-green-100 text-green-700",
      icon: "bg-green-100 text-green-600",
    },
    {
      border: "border-purple-500",
      bg: "bg-purple-50",
      badge: "bg-purple-100 text-purple-700",
      icon: "bg-purple-100 text-purple-600",
    },
    {
      border: "border-orange-500",
      bg: "bg-orange-50",
      badge: "bg-orange-100 text-orange-700",
      icon: "bg-orange-100 text-orange-600",
    },
  ] as const;
  const participants: Participant[] = editorData?.participants?.length
    ? editorData.participants
    : signers.map((signer, index) => ({
        key: `signer-${signer.id}`,
        kind: "signer",
        name: signer.name,
        email: signer.email,
        order: index + 1,
        signer_id: signer.id,
      }));

  useEffect(() => {
    if (!editorData) return;
    void Promise.resolve().then(() => {
      setFields(editorData.fields || []);
      setFieldHistory([]);
      setFieldFuture([]);

      const validSignerIds = new Set(
        participants
          .filter(
            (participant) =>
              participant.kind === "signer" && participant.signer_id,
          )
          .map((participant) => participant.signer_id as number),
      );

      setSelectedSigner((current) => {
        if (current && validSignerIds.has(current)) return current;
        const firstSignerParticipant = participants.find(
          (participant) =>
            participant.kind === "signer" && participant.signer_id,
        );
        return firstSignerParticipant?.signer_id || null;
      });
    });
  }, [editorData, participants, signRequestId]);

  const commitFields = (update: (current: Field[]) => Field[]) => {
    setFields((current) => {
      const next = update(current);
      if (next === current) return current;
      setFieldHistory((history) => [...history.slice(-49), current]);
      setFieldFuture([]);
      return next;
    });
  };
  const undoFields = () =>
    setFieldHistory((history) => {
      const previous = history.at(-1);
      if (!previous) return history;
      setFields((current) => {
        setFieldFuture((future) => [current, ...future].slice(0, 50));
        return previous;
      });
      return history.slice(0, -1);
    });
  const redoFields = () =>
    setFieldFuture((future) => {
      const next = future[0];
      if (!next) return future;
      setFields((current) => {
        setFieldHistory((history) => [...history.slice(-49), current]);
        return next;
      });
      return future.slice(1);
    });

  const saveFieldsMutation = useMutation({
    mutationFn: async (fieldsToSave: Field[]) =>
      fetchJson(`/sign-requests/${signRequestId}/fields`, {
        method: "POST",
        body: JSON.stringify({ fields: fieldsToSave }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["sign-request-editor", signRequestId],
      });
    },
  });

  const cancelAndRecreateMutation = useMutation({
    mutationFn: async () =>
      fetchJson(`/sign-requests/${signRequestId}/cancel`, {
        method: "POST",
        body: JSON.stringify({
          reason: "Hủy để thay PDF hoặc loại văn bản và tạo lại bản nháp",
        }),
      }),
    onSuccess: () => {
      toast.success("Đã hủy luồng cũ. Hãy tạo bản nháp mới.");
      router.replace(`/sign-requests/create?replaces=${signRequestId}`);
    },
    onError: (error: any) => {
      toast.error(error.message || "Không thể hủy luồng ký");
    },
  });

  const handleCancelAndRecreate = () => {
    confirmDestructive(
      {
        title: "Hủy luồng và tạo lại",
        targetName:
          signRequest?.document?.title || `Yêu cầu ký #${signRequestId}`,
        description:
          "Luồng hiện tại sẽ được hủy và lưu lại trong lịch sử. Sau đó bạn sẽ tạo bản nháp mới để thay PDF hoặc chọn lại loại văn bản.",
        confirmLabel: "Hủy luồng và tạo lại",
        errorMessage: "Không thể hủy luồng ký. Vui lòng thử lại.",
      },
      () => cancelAndRecreateMutation.mutateAsync(),
    );
  };

  const handlePickField = (option: (typeof FIELD_OPTIONS)[number]) => {
    if (isReadOnly) {
      toast.error("Tài liệu đã gửi, không thể chỉnh sửa vị trí ký");
      return;
    }
    if (!selectedSigner) {
      toast.error("Chọn người ký trước khi đặt vị trí");
      return;
    }
    setSelectedFieldType(option.type);
    setSelectedFieldPreset(option.preset || null);
    setMobileToolsOpen(false);
    toast.info("Click vào PDF để đặt vị trí");
  };

  const handleSave = () => {
    if (isReadOnly) {
      toast.error("Tài liệu đã gửi, không thể chỉnh sửa");
      return;
    }

    toast.loading("Đang lưu vị trí ký...", { id: "save-fields" });
    saveFieldsMutation.mutate(fields, {
      onSuccess: () => toast.success("Đã lưu vị trí ký", { id: "save-fields" }),
      onError: (error: any) =>
        toast.error(error.message || "Lưu thất bại", { id: "save-fields" }),
    });
  };

  const handleContinueReview = () => {
    if (isReadOnly) {
      toast.error("Tài liệu đã gửi, không thể thay đổi vị trí ký");
      return;
    }
    if (signers.length === 0 && fields.length > 0) {
      toast.error("Cần có ít nhất một người ký");
      return;
    }
    if (
      signers.length > 0 &&
      fields.some((field) => field.required && !field.assigned_signer_id)
    ) {
      toast.error("Tất cả vị trí bắt buộc phải được gán cho người ký");
      return;
    }
    const invalidUsbParticipant = participants.find(
      (participant) =>
        participant.field_requirement === "EXACTLY_ONE_SIGNATURE" &&
        fields.filter(
          (field) =>
            field.assigned_signer_id === participant.signer_id &&
            field.type === "signature",
        ).length !== 1,
    );
    if (invalidUsbParticipant) {
      toast.error(
        `${invalidUsbParticipant.name} cần đúng một vị trí chữ ký USB Token`,
      );
      return;
    }

    toast.loading("Đang lưu vị trí ký...", { id: "continue-review" });
    saveFieldsMutation.mutate(fields, {
      onSuccess: () => {
        toast.success("Đã lưu vị trí ký", { id: "continue-review" });
        router.push(
          `/sign-requests/create?signRequestId=${signRequestId}&step=review`,
        );
      },
      onError: (error: any) =>
        toast.error(error.message || "Lưu thất bại", { id: "continue-review" }),
    });
  };

  const handleReturnToWizard = (
    step: "document" | "workflow" | "notification",
  ) => {
    if (!isEditable) {
      router.push("/sign-requests");
      return;
    }

    toast.loading("Đang lưu vị trí ký...", { id: "return-to-wizard" });
    saveFieldsMutation.mutate(fields, {
      onSuccess: () => {
        toast.success("Đã lưu vị trí ký", { id: "return-to-wizard" });
        router.push(
          `/sign-requests/create?signRequestId=${signRequestId}&step=${step}`,
        );
      },
      onError: (error: any) =>
        toast.error(error.message || "Lưu thất bại", {
          id: "return-to-wizard",
        }),
    });
  };

  const handleDeleteField = (index: number) => {
    if (isReadOnly) {
      toast.error("Tài liệu đã gửi, không thể chỉnh sửa");
      return;
    }
    commitFields((currentFields) =>
      currentFields.filter((_, itemIndex) => itemIndex !== index),
    );
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-lg">Đang tải màn đặt trường ký...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="border-b bg-white md:sticky md:top-0 md:z-10">
        <div className="mx-auto max-w-[1800px] px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  isEditable
                    ? handleReturnToWizard("notification")
                    : router.push("/sign-requests")
                }
                className="w-full sm:w-auto"
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                Quay lại
              </Button>
              <div className="min-w-0">
                <div className="flex items-center gap-3">
                  <h1 className="truncate text-xl font-semibold">
                    {signRequest?.document?.title ||
                      signRequest?.document?.original_file_name ||
                      "Chỉnh sửa trình ký"}
                  </h1>
                  <span
                    className={`rounded px-2 py-1 text-xs font-medium ${isEditable ? "bg-blue-100 text-blue-700" : "bg-amber-100 text-amber-700"}`}
                  >
                    {signRequest?.status === "rejected"
                      ? "Bị từ chối"
                      : signRequest?.status === "cancelled"
                        ? "Đã hủy — có thể sửa và gửi lại"
                        : isEditable
                          ? "Nháp"
                          : "Đã gửi"}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-500">
                  {signers.length} người ký • {fields.length} vị trí ký
                </p>
              </div>
            </div>

            {isEditable ? (
              <div className="flex gap-2 lg:justify-end">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={undoFields}
                  disabled={
                    !fieldHistory.length || saveFieldsMutation.isPending
                  }
                  aria-label="Hoàn tác"
                >
                  <Undo2 className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={redoFields}
                  disabled={
                    !fieldFuture.length || saveFieldsMutation.isPending
                  }
                  aria-label="Làm lại"
                >
                  <Redo2 className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-2 rounded border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Luồng đã gửi nên file và loại văn bản được khóa để bảo toàn
                  lịch sử phê duyệt.
                </span>
                {canCancelAndRecreate ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCancelAndRecreate}
                    disabled={cancelAndRecreateMutation.isPending}
                  >
                    <RotateCcw className="mr-2 h-4 w-4" />
                    Hủy luồng & tạo lại
                  </Button>
                ) : null}
              </div>
            )}
          </div>
          {isEditable && (
            <nav
              aria-label="Các bước tạo trình ký"
              className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5"
            >
              {[
                { label: "Tài liệu", target: "document" as const },
                { label: "Quy trình", target: "workflow" as const },
                {
                  label: "Thông báo & đính kèm",
                  target: "notification" as const,
                },
              ].map((step, index) => (
                <button
                  key={step.target}
                  type="button"
                  onClick={() => handleReturnToWizard(step.target)}
                  disabled={saveFieldsMutation.isPending}
                  className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="mr-2">✓</span>
                  {index + 1}. {step.label}
                </button>
              ))}
              <button
                type="button"
                aria-current="step"
                disabled
                className="rounded-lg border border-blue-600 bg-blue-50 p-3 text-left text-sm font-semibold"
              >
                <span className="mr-2">4.</span>Đặt vị trí ký
              </button>
              <button
                type="button"
                onClick={handleContinueReview}
                disabled={saveFieldsMutation.isPending}
                className="rounded-lg border p-3 text-left text-sm text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="mr-2">5.</span>Kiểm tra và gửi
              </button>
            </nav>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-[1800px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 xl:gap-6">
          <aside className="order-1 xl:order-1 xl:col-span-3">
            <div className="rounded-lg border bg-white p-4 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-semibold">
                  Người ký ({participants.length})
                </h3>
              </div>

              {participants.length === 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
                  <p className="mb-2 font-medium text-amber-900">
                    Chưa có người ký được cấu hình
                  </p>
                  <p className="mb-3 text-amber-700">
                    Danh sách người ký phải được xác định từ quy trình trước khi
                    đặt trường.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {participants.map((participant, index) => {
                    const isSigner = !!participant.signer_id;
                    const isSelected =
                      isSigner && selectedSigner === participant.signer_id;
                    const signer = isSigner
                      ? signers.find(
                          (item) => item.id === participant.signer_id,
                        )
                      : undefined;
                    const signerColor = isSigner
                      ? signerColors[
                          ((participant.order || index + 1) - 1) %
                            signerColors.length
                        ]
                      : undefined;

                    return (
                      <button
                        key={participant.key}
                        type="button"
                        className={`w-full rounded-xl border p-4 text-left transition-colors ${
                          isSelected
                            ? `${signerColor?.border || "border-blue-500"} ${signerColor?.bg || "bg-blue-50"} shadow-sm`
                            : isSigner
                              ? `${signerColor?.border || "border-slate-200"} bg-white`
                              : "bg-white hover:bg-slate-50"
                        }`}
                        onClick={() => {
                          if (!isReadOnly && isSigner) {
                            setSelectedSigner(participant.signer_id || null);
                          }
                        }}
                        disabled={!isSigner}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-medium ${
                              signerColor?.icon || "bg-blue-100 text-blue-600"
                            }`}
                          >
                            {participant.order || index + 1}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <div className="truncate text-sm font-semibold">
                                {participant.name || participant.email}
                              </div>
                              <span
                                className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                                  signerColor?.badge ||
                                  "bg-emerald-100 text-emerald-700"
                                }`}
                              >
                                {participant.signing_method === "USB_TOKEN_SIGN"
                                  ? "USB Token"
                                  : participant.signing_method ===
                                      "EXTERNAL_SIGN"
                                    ? "Ký ngoài"
                                    : "Ký điện tử"}
                              </span>
                              {signer ? (
                                <span
                                  className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                                    signer.is_internal
                                      ? "bg-slate-100 text-slate-600"
                                      : "bg-amber-100 text-amber-700"
                                  }`}
                                >
                                  {signer.is_internal ? "Nội bộ" : "Ngoài"}
                                </span>
                              ) : null}
                            </div>
                            <div className="truncate text-xs text-slate-500">
                              {participant.email || "Không có email hiển thị"}
                            </div>
                            <div className="mt-1 text-[11px] text-slate-400">
                              {
                                fields.filter(
                                  (field) =>
                                    field.assigned_signer_id ===
                                    participant.signer_id,
                                ).length
                              }{" "}
                              vị trí đã đặt
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-4 rounded-lg bg-blue-50 p-3 text-xs text-blue-800">
                <p className="mb-1 font-medium">Luồng đúng</p>
                <p>
                  Muốn thay đổi người tham gia? Hãy quay lại bước Quy trình rồi
                  mở lại màn đặt trường ký.
                </p>
              </div>
            </div>
          </aside>

          <main className="order-3 xl:order-2 xl:col-span-6">
            {signRequest?.document?.id ? (
              <div className="rounded-lg border bg-white shadow-sm">
                <div className="p-2 sm:p-4">
                  <div className="h-[68dvh] min-h-[480px] max-h-[680px] overflow-hidden rounded-lg border bg-white sm:h-[calc(100vh-250px)] sm:min-h-[620px] sm:max-h-none xl:h-[760px]">
                    <PDFCanvasViewer
                      fileUrl={`${process.env.NEXT_PUBLIC_API_BASE_URL}/documents/${signRequest.document.id}/view`}
                      token={
                        typeof window !== "undefined"
                          ? JSON.parse(
                              localStorage.getItem("esign.auth") || "{}",
                            )?.tokens?.accessToken || ""
                          : ""
                      }
                      fields={fields.map((field, index) => ({
                        ...field,
                        id: `field-${index}`,
                        signer_name: signers.find(
                          (signer) => signer.id === field.assigned_signer_id,
                        )?.name,
                      }))}
                      signers={signers.map((signer, index) => ({
                        id: signer.id,
                        name: signer.name,
                        email: signer.email,
                        signing_order: index + 1,
                      }))}
                      selectedSignerId={
                        isEditable ? selectedSigner || undefined : undefined
                      }
                      selectedFieldType={selectedFieldType}
                      requestedPage={requestedPage}
                      onFieldAdd={
                        isEditable
                          ? (field) => {
                              const newField: Field = {
                                ...field,
                                type: selectedFieldType,
                                required: true,
                                placeholder:
                                  selectedFieldPreset === "full-name"
                                    ? "Họ và tên người ký"
                                    : getDefaultFieldPlaceholder(
                                        selectedFieldType,
                                      ),
                                label:
                                  selectedFieldPreset === "full-name"
                                    ? "Họ và tên"
                                    : getDefaultFieldLabel(selectedFieldType),
                                assigned_signer_id: selectedSigner,
                                appearance_config:
                                  selectedFieldType === "signature"
                                    ? { ...DEFAULT_APPEARANCE }
                                    : undefined,
                              };
                              commitFields((currentFields) => [
                                ...currentFields,
                                newField,
                              ]);
                              toast.success("Đã thêm vị trí");
                            }
                          : undefined
                      }
                      onFieldMove={
                        isEditable
                          ? (id, xPct, yPct) => {
                              const index = Number(id.replace("field-", ""));
                              commitFields((currentFields) =>
                                currentFields.map((field, fieldIndex) =>
                                  fieldIndex === index
                                    ? { ...field, xPct, yPct }
                                    : field,
                                ),
                              );
                            }
                          : undefined
                      }
                      onFieldResize={
                        isEditable
                          ? (id, widthPct, heightPct) => {
                              const index = Number(id.replace("field-", ""));
                              commitFields((currentFields) =>
                                currentFields.map((field, fieldIndex) =>
                                  fieldIndex === index
                                    ? { ...field, widthPct, heightPct }
                                    : field,
                                ),
                              );
                            }
                          : undefined
                      }
                      onFieldDelete={
                        isEditable
                          ? (id) => {
                              const index = Number(id.replace("field-", ""));
                              if (!Number.isNaN(index))
                                handleDeleteField(index);
                            }
                          : undefined
                      }
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-white p-8 text-center text-slate-500 shadow">
                Không tìm thấy tài liệu.
              </div>
            )}

            <div className="mt-4 rounded-lg border bg-white p-4 shadow-sm xl:mt-6">
              <h4 className="mb-3 font-semibold">
                Vị trí đã đặt ({fields.length})
              </h4>
              {fields.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Chưa có vị trí ký. Chọn người ký bên trái, chọn loại field bên
                  phải, rồi click lên PDF.
                </p>
              ) : (
                <div className="space-y-2">
                  {fields.map((field, index) => {
                    const signer = signers.find(
                      (item) => item.id === field.assigned_signer_id,
                    );
                    return (
                      <div
                        key={index}
                        className="rounded-lg border bg-slate-50 p-3"
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <div className="text-sm font-medium">
                              {getResolvedFieldLabel(field)}
                            </div>
                            <div className="mt-1 text-xs text-slate-500">
                              Trang {field.pageIndex + 1} • x{" "}
                              {field.xPct.toFixed(3)} • y{" "}
                              {field.yPct.toFixed(3)} •{" "}
                              {signer?.name || "Chưa gán"}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setRequestedPage(field.pageIndex + 1);
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                            >
                              <ExternalLink className="mr-1 h-3 w-3" />
                              Mở
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteField(index)}
                              disabled={isReadOnly}
                            >
                              Xóa
                            </Button>
                          </div>
                        </div>
                        <label className="mt-3 flex items-center gap-2 border-t pt-3 text-xs text-slate-600">
                          <input
                            type="checkbox"
                            checked={field.required}
                            disabled={isReadOnly}
                            onChange={(event) =>
                              commitFields((current) =>
                                current.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? {
                                        ...item,
                                        required: event.target.checked,
                                      }
                                    : item,
                                ),
                              )
                            }
                          />
                          Bắt buộc
                        </label>
                        {field.type === "signature" ? (
                          <p className="mt-3 border-t pt-3 text-xs text-slate-500">
                            Người ký sẽ chọn mẫu và cách hiển thị chữ ký khi
                            thực hiện ký.
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </main>

          <aside className="contents xl:order-3 xl:col-span-3 xl:block xl:space-y-4">
            <div className="order-2 overflow-hidden rounded-lg border bg-white shadow-sm xl:p-4">
              <button
                type="button"
                aria-expanded={mobileToolsOpen}
                aria-controls="mobile-field-tools"
                onClick={() => setMobileToolsOpen((open) => !open)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left xl:hidden"
              >
                <span className="min-w-0">
                  <span className="block font-semibold">Công cụ đặt vị trí</span>
                  <span className="mt-0.5 block truncate text-xs text-slate-500">
                    Đang chọn: {FIELD_OPTIONS.find(
                      (option) =>
                        option.type === selectedFieldType &&
                        (option.preset || null) === selectedFieldPreset,
                    )?.label || "Chữ ký"}
                  </span>
                </span>
                <ChevronDown
                  className={`h-5 w-5 shrink-0 text-slate-500 transition-transform ${mobileToolsOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>

              <div
                id="mobile-field-tools"
                className={`${mobileToolsOpen ? "block" : "hidden"} border-t p-4 xl:block xl:border-0 xl:p-0`}
              >
                <h3 className="mb-3 hidden font-semibold xl:block">
                  Công cụ đặt vị trí
                </h3>
                <p className="mb-3 rounded-lg bg-blue-50 p-2 text-xs text-blue-700 xl:hidden">
                  Chọn loại trường, chạm lên PDF để đặt; kéo trường để di chuyển
                  và kéo chấm xanh để đổi kích thước.
                </p>
                {isReadOnly ? (
                  <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-700">
                    Tài liệu đã gửi, không thể thêm hoặc sửa vị trí.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 xl:block xl:space-y-2">
                    {!selectedSigner && (
                      <p className="col-span-2 rounded bg-amber-50 p-2 text-xs text-amber-700">
                        Chọn một người ký trước khi đặt vị trí.
                      </p>
                    )}
                    {FIELD_OPTIONS.map((option) => {
                      const Icon = option.icon;
                      return (
                        <Button
                          key={option.key}
                          variant={
                            selectedFieldType === option.type &&
                            selectedFieldPreset === (option.preset || null)
                              ? "default"
                              : "outline"
                          }
                          className="h-auto min-h-11 w-full min-w-0 justify-start px-3"
                          onClick={() => handlePickField(option)}
                          disabled={!selectedSigner}
                        >
                          <Icon className="mr-1.5 h-4 w-4 shrink-0" />
                          <span className="truncate">{option.label}</span>
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            {signRequest ? (
              <details className="order-4 rounded-lg border bg-white shadow-sm">
                <summary className="cursor-pointer list-none p-4 font-semibold">
                  Thảo luận
                </summary>
                <div className="border-t p-4">
                  <SignRequestDiscussion signRequestId={signRequestId} />
                </div>
              </details>
            ) : null}
          </aside>
        </div>
        {isEditable ? (
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-200 pt-4 sm:flex sm:justify-end sm:border-0 sm:pt-0 xl:mt-6">
            <Button
              variant="outline"
              onClick={handleSave}
              disabled={saveFieldsMutation.isPending}
              className="min-w-0 w-full sm:w-auto"
            >
              <Save className="mr-2 h-4 w-4" />
              Lưu nháp
            </Button>
            <Button
              onClick={handleContinueReview}
              disabled={saveFieldsMutation.isPending}
              className="min-w-0 w-full bg-green-600 hover:bg-green-700 sm:w-auto"
            >
              <Send className="mr-2 h-4 w-4" />
              Tiếp tục kiểm tra
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
