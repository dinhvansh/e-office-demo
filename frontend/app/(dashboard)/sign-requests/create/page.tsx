"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Braces,
  CheckCircle2,
  FilePenLine,
  FileText,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { useDynamicFormCapabilities } from "@/components/dynamic-forms/use-dynamic-form-capabilities";
import { AdhocWorkflowBuilder } from "@/components/workflow/AdhocWorkflowBuilder";
import { WorkflowCustomizer } from "@/components/workflow/WorkflowCustomizer";
import { WorkflowPreview } from "@/components/workflow/WorkflowPreview";
import { AttachmentsSection } from "@/components/documents/AttachmentsSection";
import { CCEmailsSection } from "@/components/documents/CCEmailsSection";
import { Signer } from "@/components/documents/SignersSection";
import { DashboardHeaderPortal as PageHeader } from "@/components/ui/dashboard-header-portal";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AsyncErrorState,
  InlineActionFeedback,
} from "@/components/ui/async-state";
import {
  buildWorkflowProfile,
  submitIntentLabel,
  type WorkflowRuntimeStepType,
} from "@/lib/sign-request-runtime";

interface DocumentType {
  id: number;
  name: string;
  code: string;
  default_workflow_id: number | null;
  allow_workflow_override: boolean;
  is_active: boolean;
}

type WorkflowMode = "strict" | "flexible" | "adhoc" | null;

interface ExistingSignRequestResponse {
  sign_request?: {
    id: number;
    status?: string | null;
    message?: string | null;
    document_id: number;
    document?: {
      id: number;
      title?: string | null;
      original_file_name?: string | null;
      document_type_id?: number | null;
    } | null;
    signers?: Array<{
      id: number;
      user_id?: number | null;
      email?: string | null;
      name?: string | null;
      role?: string | null;
      signing_order?: number | null;
      is_internal?: boolean | null;
      position_data?: Record<string, unknown> | null;
    }>;
    workflow_snapshot?: {
      id: number;
      based_on_template?: number | null;
      steps: Array<{
        id: number;
        step_name: string;
        step_type:
          | "APPROVAL"
          | "INTERNAL_ELECTRONIC_SIGN"
          | "USB_TOKEN_SIGN"
          | "EXTERNAL_SIGN";
        assignments: Array<{
          assignment_type:
            | "USER"
            | "MANAGER"
            | "DEPARTMENT"
            | "POSITION"
            | "EXTERNAL_PLACEHOLDER";
          user_id?: number | null;
          department_id?: number | null;
          position_id?: number | null;
          role_label?: string | null;
          quantity?: number | null;
        }>;
        due_in_days?: number | null;
        order: number;
      }>;
    } | null;
  };
}

interface ExistingAttachment {
  id: number;
  file_name: string;
  file_size?: number | string | null;
  file_type?: string | null;
}

interface ExistingDocumentResponse {
  document?: {
    id: number;
    cc_emails?: string[];
    effective_date?: string | null;
    expiration_date?: string | null;
  };
}

interface RevisionSource {
  id: number;
  document_type_id: number | null;
  document_type?: string | null;
  title?: string | null;
  original_file_name?: string | null;
  document_number?: string | null;
  revision_no?: number;
  status?: string | null;
  effective_date?: string | null;
  expiration_date?: string | null;
  sign_request_id?: number | null;
}

export default function CreateSignRequestPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const dynamicFormCapabilities = useDynamicFormCapabilities();
  const { fetchJson, user, tenant } = useAuth();

  const existingSignRequestId = Number(searchParams.get("signRequestId") || "");
  const isEditMode =
    Number.isFinite(existingSignRequestId) && existingSignRequestId > 0;
  const requestedStep = searchParams.get("step");
  const isReturningFromEditor = isEditMode && requestedStep === "review";
  const replacedSignRequestId = Number(searchParams.get("replaces") || "");
  const isReplacementDraft =
    Number.isFinite(replacedSignRequestId) && replacedSignRequestId > 0;
  const revisionOfId = Number(searchParams.get("revisionOf") || "");

  const [file, setFile] = useState<File | null>(null);
  const [intakeMode, setIntakeMode] = useState<"new" | "revision">(
    Number.isFinite(revisionOfId) && revisionOfId > 0 ? "revision" : "new",
  );
  const [revisionSearch, setRevisionSearch] = useState("");
  const [revisionSource, setRevisionSource] = useState<RevisionSource | null>(
    null,
  );
  const [revisionComment, setRevisionComment] = useState("");
  const [effectiveDate, setEffectiveDate] = useState("");
  const [expirationDate, setExpirationDate] = useState("");
  const [chosenType, setDocumentTypeId] = useState<number | null>();
  const [selectedDocType, setSelectedDocType] = useState<DocumentType | null>(
    null,
  );
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<number | null>(
    null,
  );
  const [workflowMode, setWorkflowMode] = useState<WorkflowMode>(null);
  const [customizedSteps, setCustomizedSteps] = useState<any[] | null>(null);
  const [adhocSteps, setAdhocSteps] = useState<any[] | null>(null);
  const [signers, setSigners] = useState<Signer[]>([]);
  const [ccEmails, setCcEmails] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [message, setMessage] = useState("");
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const submittingRef = useRef(false);
  const [submissionLocked, setSubmissionLocked] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const initialEditStep =
    requestedStep === "document" ? 1 : requestedStep === "workflow" ? 2 : 3;
  const [currentStep, setCurrentStep] = useState(
    isReturningFromEditor ? 5 : isEditMode ? initialEditStep : 1,
  );
  const [stepErrors, setStepErrors] = useState<Record<string, string>>({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const customizedStepsRef = useRef<any[] | null>(null);
  const adhocStepsRef = useRef<any[] | null>(null);
  const handleCustomizeWorkflow = useCallback((steps: any[] | null) => {
    customizedStepsRef.current = steps;
    setCustomizedSteps(steps);
    setHasUnsavedChanges(true);
  }, []);
  const steps = [
    "Tài liệu",
    "Quy trình",
    "Thông báo & đính kèm",
    "Đặt vị trí ký",
    "Kiểm tra và gửi",
  ];

  const validateStep = (step: number) => {
    const errors: Record<string, string> = {};
    if (step === 1) {
      if (!isEditMode && !file)
        errors.file = "Vui lòng chọn tệp trước khi tiếp tục.";
      if (!documentTypeId) errors.documentType = "Vui lòng chọn loại văn bản.";
      if (effectiveDate && expirationDate && expirationDate < effectiveDate) {
        errors.validity =
          "Ngày hết hiệu lực phải sau hoặc bằng ngày có hiệu lực.";
      }
    }
    if (step === 2 && effectiveWorkflowSteps.length === 0) {
      errors.workflow =
        "Yêu cầu ký duyệt cần ít nhất một bước Workflow Runtime V2.";
    }
    if (step === 3) {
      signers.forEach((signer, index) => {
        if (!signer.name || !signer.email)
          errors[`signer-${index}`] = "Mỗi người ký cần có họ tên và email.";
      });
      if (hasSigningStep && !hasConfiguredSigner) {
        errors.signerRequired =
          "Workflow có bước ký nên cần người ký hợp lệ từ assignment hoặc bước ký ngoài.";
      }
    }
    setStepErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const { data: documentTypes } = useQuery({
    queryKey: ["document-types", "sign-request-purpose", tenant?.id, user?.id],
    queryFn: async () =>
      fetchJson<DocumentType[]>("/document-types?purpose=sign_request"),
  });

  const { data: revisionSourcesData, isFetching: isFetchingRevisionSources } =
    useQuery({
      queryKey: ["document-revision-sources", "sign_request", revisionSearch],
      enabled: !isEditMode && intakeMode === "revision",
      queryFn: async () =>
        fetchJson<{ documents: RevisionSource[] }>(
          `/documents/revision-sources?mode=sign_request&search=${encodeURIComponent(revisionSearch)}`,
        ),
    });
  const revisionSources = revisionSourcesData?.documents || [];
  const { data: requestedRevisionSource } = useQuery<{
    document?: RevisionSource;
  }>({
    queryKey: ["requested-revision-source", revisionOfId],
    enabled:
      !isEditMode &&
      intakeMode === "revision" &&
      Number.isFinite(revisionOfId) &&
      revisionOfId > 0,
    queryFn: async () => fetchJson(`/documents/${revisionOfId}`),
  });

  useEffect(() => {
    if (requestedRevisionSource?.document && !revisionSource) {
      const frame = window.requestAnimationFrame(() => {
        setRevisionSource(requestedRevisionSource.document!);
        setDocumentTypeId(
          requestedRevisionSource.document!.document_type_id || null,
        );
        setEffectiveDate(
          requestedRevisionSource.document!.effective_date
            ? String(requestedRevisionSource.document!.effective_date).slice(
                0,
                10,
              )
            : "",
        );
        setExpirationDate(
          requestedRevisionSource.document!.expiration_date
            ? String(requestedRevisionSource.document!.expiration_date).slice(
                0,
                10,
              )
            : "",
        );
      });
      return () => window.cancelAnimationFrame(frame);
    }
  }, [requestedRevisionSource, revisionSource]);

  const { data: workflowsData } = useQuery({
    queryKey: ["workflows"],
    queryFn: async () => {
      const data: any = await fetchJson("/workflows");
      return Array.isArray(data) ? data : data?.workflows || [];
    },
  });

  const { data: existingSignRequestData, isLoading: isLoadingExisting } =
    useQuery<ExistingSignRequestResponse>({
      queryKey: ["sign-request-create-config", existingSignRequestId],
      enabled: isEditMode,
      queryFn: async () =>
        fetchJson(
          `/sign-requests/${existingSignRequestId}`,
        ) as Promise<ExistingSignRequestResponse>,
    });

  const { data: externalOrgs } = useQuery<any[]>({
    queryKey: ["external-orgs"],
    queryFn: async () => {
      const data = await fetchJson<any>("/external-orgs");
      return Array.isArray(data) ? data : [];
    },
  });

  const existingDocumentId =
    existingSignRequestData?.sign_request?.document?.id;
  const { data: existingAttachments } = useQuery<ExistingAttachment[]>({
    queryKey: ["sign-request-create-attachments", existingDocumentId],
    enabled: isEditMode && !!existingDocumentId,
    queryFn: async () => {
      const data: any = await fetchJson(
        `/documents/${existingDocumentId}/attachments`,
      );
      return Array.isArray(data?.attachments) ? data.attachments : [];
    },
  });
  const { data: existingDocumentData } = useQuery<ExistingDocumentResponse>({
    queryKey: ["sign-request-create-document", existingDocumentId],
    enabled: isEditMode && !!existingDocumentId,
    queryFn: async () =>
      fetchJson(
        `/documents/${existingDocumentId}`,
      ) as Promise<ExistingDocumentResponse>,
  });

  const activeDocumentTypes = useMemo(
    () => (documentTypes || []).filter((type) => type.is_active),
    [documentTypes],
  );

  const requestedType = Number(searchParams.get("catalogType"));
  const catalogType = !isEditMode && !isReplacementDraft && intakeMode === "new" && !revisionOfId
    ? activeDocumentTypes.find(type => type.id === requestedType)
    : undefined;
  const documentTypeId = chosenType === undefined ? catalogType?.id ?? null : chosenType;

  const activeWorkflows = useMemo(
    () =>
      Array.isArray(workflowsData)
        ? workflowsData.filter((workflow: any) => workflow.is_active)
        : [],
    [workflowsData],
  );

  const templateWorkflowSteps = useMemo(() => {
    if (!selectedWorkflowId) return [];
    const workflow = activeWorkflows.find(
      (item: any) => item.id === selectedWorkflowId,
    );
    return Array.isArray(workflow?.steps) ? workflow.steps : [];
  }, [activeWorkflows, selectedWorkflowId]);

  const effectiveWorkflowSteps =
    workflowMode === "adhoc" && !selectedWorkflowId
      ? adhocSteps || []
      : workflowMode === "flexible" && customizedSteps
        ? customizedSteps
        : templateWorkflowSteps;
  const workflowProfile = buildWorkflowProfile(
    effectiveWorkflowSteps.map((step: any) => ({
      step_type: step.step_type as WorkflowRuntimeStepType,
    })),
  );
  const externalWorkflowSteps = effectiveWorkflowSteps.filter(
    (step: any) => step.step_type === "EXTERNAL_SIGN",
  );
  const externalWorkflowPlan = JSON.stringify(
    externalWorkflowSteps.map((step: any, index: number) => ({
      id: step.id,
      key:
        step.client_key ||
        (step.id
          ? `workflow-step-${step.id}`
          : `workflow-step-order-${index + 1}`),
      order: step.step_order || step.order || index + 1,
    })),
  );
  const internalWorkflowSignerSteps = effectiveWorkflowSteps.filter(
    (step: any) =>
      step.step_type === "INTERNAL_ELECTRONIC_SIGN" ||
      step.step_type === "USB_TOKEN_SIGN",
  );

  useEffect(() => {
    if (workflowMode === null) return;
    const plannedExternalSteps = JSON.parse(externalWorkflowPlan) as Array<{
      id?: number;
      key: string;
      order: number;
    }>;
    const frame = window.requestAnimationFrame(() => {
      setSigners((current) => {
        const next = plannedExternalSteps.map((step, index) => {
          const signerId = `workflow-external-${step.key}`;
          // Existing drafts have database IDs; align them once by snapshot order,
          // then keep the stable workflow-step key through later reordering.
          const existing =
            current.find((signer) => signer.id === signerId) || current[index];
          return {
            ...(existing || {}),
            id: signerId,
            type: existing?.type || "manual",
            email: existing?.email || "",
            name: existing?.name || "",
            order: Number(step.order),
            role: "signer",
          } as Signer;
        }) as Signer[];
        return JSON.stringify(current) === JSON.stringify(next)
          ? current
          : next;
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [externalWorkflowPlan, workflowMode]);

  const handleExternalSignerChange = useCallback(
    (
      stepKey: string,
      patch: Partial<Pick<Signer, "type" | "email" | "name" | "externalOrgId">>,
    ) => {
      const signerId = `workflow-external-${stepKey}`;
      setSigners((current) =>
        current.map((signer) =>
          signer.id === signerId ? { ...signer, ...patch } : signer,
        ),
      );
      setHasUnsavedChanges(true);
    },
    [],
  );

  const existingInternalSignerCount = useMemo(
    () =>
      (existingSignRequestData?.sign_request?.signers || []).filter(
        (signer) => signer.is_internal,
      ).length,
    [existingSignRequestData],
  );
  const configuredInternalSignerCount =
    isEditMode && workflowMode === "strict"
      ? existingInternalSignerCount
      : isEditMode && workflowMode === "flexible" && customizedSteps === null
        ? existingInternalSignerCount
        : internalWorkflowSignerSteps.length;
  const hasSigningStep = effectiveWorkflowSteps.some(
    (step: any) => step.step_type !== "APPROVAL",
  );
  const hasConfiguredSigner =
    signers.length + configuredInternalSignerCount > 0;

  useEffect(() => {
    void Promise.resolve().then(() => {
      if (!documentTypeId) {
        setSelectedDocType(null);
        setSelectedWorkflowId(null);
        setWorkflowMode(null);
        setCustomizedSteps(null);
        setAdhocSteps(null);
        customizedStepsRef.current = null;
        adhocStepsRef.current = null;
        return;
      }

      const docType =
        activeDocumentTypes.find((item) => item.id === documentTypeId) || null;
      setSelectedDocType(docType);
      // In edit/review mode the saved workflow snapshot is the source of truth.
      // Clearing here races with draft hydration and can replace customized steps
      // with the document type's original template after returning from the editor.
      if (!isEditMode) {
        setCustomizedSteps(null);
        setAdhocSteps(null);
        customizedStepsRef.current = null;
        adhocStepsRef.current = null;
      }

      if (!docType) {
        setSelectedWorkflowId(null);
        setWorkflowMode(null);
        return;
      }

      if (docType.default_workflow_id) {
        setSelectedWorkflowId(docType.default_workflow_id);
        setWorkflowMode(
          docType.allow_workflow_override ? "flexible" : "strict",
        );
        return;
      }

      setSelectedWorkflowId(null);
      setWorkflowMode("adhoc");
    });
  }, [documentTypeId, activeDocumentTypes, isEditMode]);

  useEffect(() => {
    if (!isEditMode || !existingSignRequestData?.sign_request) return;

    const signRequest = existingSignRequestData.sign_request;
    void Promise.resolve().then(() => {
      setDocumentTypeId(signRequest.document?.document_type_id || null);
      setMessage(signRequest.message || "");

      const externalSnapshotSteps = (signRequest.workflow_snapshot?.steps || [])
        .filter((step) => step.step_type === "EXTERNAL_SIGN")
        .sort((left, right) => left.order - right.order);
      const externalSigners: Signer[] = (signRequest.signers || [])
        .filter((signer) => !signer.is_internal)
        .map((signer, index) => ({
          id: externalSnapshotSteps[index]
            ? `workflow-external-workflow-step-${externalSnapshotSteps[index].id}`
            : String(signer.id),
          persistedId: signer.id,
          type: (signer.position_data?.external_org_id
            ? "external"
            : "manual") as "manual" | "external",
          email: signer.email || "",
          name: signer.name || "",
          order: index + 1,
          role: signer.role || "signer",
          externalOrgId:
            typeof signer.position_data?.external_org_id === "number"
              ? (signer.position_data.external_org_id as number)
              : undefined,
        }));

      setSigners(externalSigners);
    });
  }, [existingSignRequestData, isEditMode]);

  useEffect(() => {
    if (!isEditMode || !existingDocumentData?.document) return;
    const ccEmails = existingDocumentData.document.cc_emails || [];
    void Promise.resolve().then(() => {
      setCcEmails(ccEmails);
      setEffectiveDate(
        existingDocumentData.document!.effective_date
          ? String(existingDocumentData.document!.effective_date).slice(0, 10)
          : "",
      );
      setExpirationDate(
        existingDocumentData.document!.expiration_date
          ? String(existingDocumentData.document!.expiration_date).slice(0, 10)
          : "",
      );
    });
  }, [existingDocumentData, isEditMode]);

  useEffect(() => {
    if (!isEditMode || !existingSignRequestData?.sign_request) return;

    const workflowSnapshotSteps =
      existingSignRequestData.sign_request.workflow_snapshot?.steps?.map(
        (step) => ({
          client_key: `workflow-step-${step.id}`,
          step_name: step.step_name || `Bước ${step.order}`,
          step_type: step.step_type,
          assignments: step.assignments || [],
          due_in_days: step.due_in_days || 3,
          order: step.order,
        }),
      ) || null;

    if (!workflowSnapshotSteps?.length) return;

    void Promise.resolve().then(() => {
      customizedStepsRef.current = workflowSnapshotSteps;
      setCustomizedSteps(workflowSnapshotSteps);
    });
  }, [existingSignRequestData, isEditMode]);

  const fileToBase64 = (selectedFile: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(selectedFile);
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = reject;
    });

  const createMutation = useMutation({
    mutationFn: async () => {
      setSubmitError(null);
      setSubmitSuccess(null);
      if (!documentTypeId) {
        throw new Error("Vui lòng chọn loại văn bản");
      }
      if (!isEditMode && intakeMode === "revision" && !revisionSource) {
        throw new Error("Vui lòng chọn tài liệu gốc để tạo phiên bản mới");
      }

      if (!selectedDocType) {
        throw new Error("Loại văn bản không hợp lệ");
      }

      if (effectiveWorkflowSteps.length === 0) {
        throw new Error(
          "Yêu cầu ký duyệt cần ít nhất một bước Workflow Runtime V2",
        );
      }

      if (hasSigningStep && !hasConfiguredSigner) {
        throw new Error("Workflow có bước ký nhưng chưa có người ký hợp lệ");
      }

      for (const signer of signers) {
        if (!signer.email || !signer.name) {
          throw new Error("Vui lòng nhập đủ tên và email người ký ngoài");
        }
      }
      if (isEditMode) {
        await fetchJson(
          `/sign-requests/${existingSignRequestId}/draft-config`,
          {
            method: "PATCH",
            body: JSON.stringify({
              message,
              signers: signers.map((signer) => ({
                id:
                  signer.persistedId ||
                  (/^\d+$/.test(signer.id) ? Number(signer.id) : null),
                email: signer.email,
                name: signer.name,
                role: signer.role || "signer",
                external_org_id: signer.externalOrgId || null,
              })),
              workflow_steps:
                workflowMode === "flexible" ? customizedStepsRef.current : null,
            }),
          },
        );

        if (attachments.length > 0 && existingDocumentId) {
          for (const attachment of attachments) {
            await fetchJson(`/documents/${existingDocumentId}/attachments`, {
              method: "POST",
              body: JSON.stringify({
                file_name: attachment.name,
                file_base64: await fileToBase64(attachment),
                file_type: attachment.type,
              }),
            });
          }
        }

        if (existingDocumentId) {
          await fetchJson(`/documents/${existingDocumentId}/cc-emails`, {
            method: "PUT",
            body: JSON.stringify({
              emails: ccEmails,
            }),
          });
        }

        return { sign_request_id: existingSignRequestId };
      }

      if (!file) {
        throw new Error("Vui lòng chọn file");
      }

      const payload: any = {
        file_name: file.name,
        file_base64: await fileToBase64(file),
        document_type_id: documentTypeId,
        title: file.name.replace(/\.[^/.]+$/, ""),
        create_sign_request: true,
        intake_mode: intakeMode,
        source_document_id:
          intakeMode === "revision" ? revisionSource?.id : undefined,
        revision_comment:
          intakeMode === "revision"
            ? revisionComment.trim() || undefined
            : undefined,
        effective_date: effectiveDate || undefined,
        expiration_date: expirationDate || undefined,
        message: message.trim() || undefined,
      };

      if (workflowMode === "strict" && selectedDocType?.default_workflow_id) {
        payload.workflow_id = selectedDocType.default_workflow_id;
      }

      if (workflowMode === "flexible" && selectedDocType?.default_workflow_id) {
        payload.workflow_id = selectedDocType.default_workflow_id;
        payload.customized_steps = customizedStepsRef.current;
      }

      if (workflowMode === "adhoc" && selectedWorkflowId) {
        payload.workflow_id = selectedWorkflowId;
      } else if (workflowMode === "adhoc" && adhocStepsRef.current?.length) {
        payload.adhoc_steps = adhocStepsRef.current;
      }

      const directSigners = [
        ...signers.map((signer, index) => ({
          email: signer.email,
          name: signer.name,
          order: signer.order,
          type: signer.type,
          external_org_id: signer.externalOrgId,
        })),
      ];
      if (directSigners.length > 0) payload.signers = directSigners;

      if (ccEmails.length > 0) payload.cc_emails = ccEmails;
      if (attachments.length > 0) {
        payload.attachments = await Promise.all(
          attachments.map(async (attachment) => ({
            file_name: attachment.name,
            file_base64: await fileToBase64(attachment),
            file_type: attachment.type,
          })),
        );
      }

      const response = await fetchJson<{ document: any }>("/documents", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      return response.document;
    },
    onError: (error: any) => {
      setSubmitError(
        "Không thể lưu cấu hình trình ký. Vui lòng thử lại. Dữ liệu bạn đã nhập vẫn được giữ nguyên.",
      );
      toast.error(error.message || "Không thể lưu cấu hình trình ký");
    },
    onSuccess: () => {
      setSubmissionLocked(false);
      setSubmitSuccess(
        isEditMode
          ? "Đã lưu cấu hình trình ký."
          : "Đã tạo trình ký thành công.",
      );
    },
    onSettled: (_data, error) => {
      if (!error) setSubmissionLocked(false);
      submittingRef.current = false;
    },
  });

  const sendMutation = useMutation({
    mutationFn: async (signRequestId: number) =>
      fetchJson(`/sign-requests/${signRequestId}/send`, { method: "POST" }),
    onSuccess: (_data, signRequestId) => {
      setHasUnsavedChanges(false);
      toast.success(
        `${submitIntentLabel[workflowProfile.submit_intent]} thành công`,
      );
      router.replace(`/sign-requests/${signRequestId}`);
    },
    onError: (error: any) => {
      setSubmissionLocked(false);
      submittingRef.current = false;
      const reason =
        error?.message || "Hệ thống chưa chấp nhận cấu hình hiện tại";
      setSubmitError(
        `Không thể gửi yêu cầu: ${reason}. Bản nháp vẫn được giữ nguyên để bạn kiểm tra và thử lại.`,
      );
      toast.error(reason);
    },
  });

  const persistDraftAndContinue = async () => {
    try {
      const document = await createMutation.mutateAsync();
      const signRequestId = Number(document?.sign_request_id);
      if (!Number.isFinite(signRequestId) || signRequestId <= 0) {
        toast.error(
          "Đã tạo tài liệu nhưng chưa lấy được luồng trình ký. Vui lòng mở lại từ danh sách.",
        );
        router.replace("/sign-requests");
        return;
      }
      if (workflowProfile.has_signing) {
        toast.success("Đã lưu bản nháp. Tiếp tục đặt trường ký trên tài liệu.");
        router.replace(`/sign-requests/${signRequestId}/editor`);
        return;
      }
      sendMutation.mutate(signRequestId);
    } catch {
      // Mutation callbacks keep the form state and expose a retry action.
    }
  };

  const continueWizard = () => {
    if (!validateStep(currentStep)) return;
    if (currentStep === 3) {
      if (workflowProfile.has_signing) {
        if (submittingRef.current || createMutation.isPending) return;
        submittingRef.current = true;
        setSubmissionLocked(true);
        void persistDraftAndContinue();
        return;
      }
      setCurrentStep(5);
      return;
    }
    setCurrentStep((step) => Math.min(5, step + 1));
  };

  const retryCreate = () => {
    if (createMutation.isPending) return;
    submittingRef.current = true;
    setSubmissionLocked(true);
    void persistDraftAndContinue();
  };

  const reopenFieldEditor = () => {
    if (submittingRef.current || createMutation.isPending) return;
    submittingRef.current = true;
    setSubmissionLocked(true);
    void persistDraftAndContinue();
  };

  const navigateToWizardStep = (step: number) => {
    if (step === 4) {
      if (isEditMode && workflowProfile.has_signing) reopenFieldEditor();
      return;
    }
    if (
      step === 5 &&
      currentStep === 3 &&
      workflowProfile.has_signing &&
      hasUnsavedChanges
    ) {
      reopenFieldEditor();
      return;
    }
    setCurrentStep(step);
  };

  const goBackInWizard = () => {
    if (currentStep === 5) {
      if (isEditMode && workflowProfile.has_signing) reopenFieldEditor();
      else setCurrentStep(3);
      return;
    }
    if (currentStep > 1) setCurrentStep((step) => step - 1);
    else router.push("/sign-requests");
  };

  useEffect(() => {
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges || createMutation.isPending) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [hasUnsavedChanges, createMutation.isPending]);

  return (
    <div className="space-y-6">
      {isReplacementDraft ? (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          Luồng #{replacedSignRequestId} đã được hủy và vẫn còn trong lịch sử.
          Hãy upload PDF mới và chọn lại loại văn bản để tạo bản nháp thay thế.
        </div>
      ) : null}
      <PageHeader
        icon={Upload}
        title={isEditMode ? "Chỉnh cấu hình trình ký" : "Tạo trình ký"}
        description="Chuẩn bị tài liệu, chốt quy trình, đặt trường ký khi cần rồi kiểm tra trước khi gửi."
        iconColor="text-blue-600"
      />

      {!isEditMode && !isReplacementDraft && dynamicFormCapabilities.capabilities.dynamic_forms ? (
        <Card className="mx-auto max-w-5xl border-blue-200 bg-blue-50/60">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-slate-900">Tạo hồ sơ từ Dynamic Form</p>
              <p className="mt-1 text-sm text-slate-600">
                Chọn Form đã publish để nhập dữ liệu và tạo PDF; hoặc tiếp tục wizard bên dưới để upload PDF.
              </p>
            </div>
            <Button type="button" variant="outline" onClick={() => router.push("/requests/create")}>
              <Braces className="mr-2 h-4 w-4" />
              Tạo từ Dynamic Form
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <form
        className="mx-auto max-w-5xl space-y-6 pb-24 sm:pb-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (
            submittingRef.current ||
            submissionLocked ||
            createMutation.isPending ||
            sendMutation.isPending
          )
            return;
          submittingRef.current = true;
          setSubmissionLocked(true);
          if (isEditMode) sendMutation.mutate(existingSignRequestId);
          else void persistDraftAndContinue();
        }}
      >
        <InlineActionFeedback success={submitSuccess} />
        {submitError && (
          <AsyncErrorState message={submitError} onRetry={retryCreate} />
        )}
        <nav
          aria-label="Các bước tạo trình ký"
          className="grid grid-cols-2 gap-2 sm:grid-cols-5"
        >
          {steps.map((label, index) => {
            const step = index + 1;
            const placementUnavailable =
              step === 4 && !workflowProfile.has_signing;
            const canNavigate =
              !placementUnavailable && (isEditMode || step <= currentStep);
            const isCompleted = step < currentStep && !placementUnavailable;
            return (
              <button
                key={label}
                type="button"
                onClick={() => {
                  if (canNavigate) navigateToWizardStep(step);
                }}
                disabled={!canNavigate}
                aria-current={step === currentStep ? "step" : undefined}
                className={`rounded-lg border p-3 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring ${step === currentStep ? "border-blue-600 bg-blue-50 font-semibold" : isCompleted ? "border-emerald-300 bg-emerald-50" : "text-muted-foreground"}`}
              >
                <span className="mr-2">{isCompleted ? "✓" : step}.</span>
                {label}
                {placementUnavailable && (
                  <span className="mt-1 block text-xs">Không áp dụng</span>
                )}
              </button>
            );
          })}
        </nav>
        {currentStep === 1 && (
          <Card>
            <CardContent className="space-y-5 p-6">
              {isEditMode && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  Bạn đang chỉnh một bản nháp. Quy trình có bước ký sẽ mở màn
                  đặt trường; quy trình chỉ phê duyệt sẽ đi thẳng tới bước kiểm
                  tra.
                </div>
              )}

              <div className="grid gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 md:grid-cols-2">
                <div className="rounded-lg border border-blue-200 bg-white/80 p-4">
                  <p className="text-sm font-semibold text-slate-900">
                    Thiết lập ở màn này
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    Chọn file, loại văn bản, quy trình áp dụng và thông tin gửi
                    kèm.
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                  <p className="text-sm font-semibold text-slate-900">
                    Đặt trường trên tài liệu
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    Màn đặt trường chỉ xuất hiện khi quy trình có bước ký và chỉ
                    hiển thị người ký đã được xác định.
                  </p>
                </div>
              </div>

              <div>
                <h3 className="text-lg font-semibold">
                  1. Tài liệu và loại văn bản
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {isEditMode
                    ? "Kiểm tra lại tài liệu và quy trình trước khi tiếp tục."
                    : "Chỉ hiển thị loại văn bản yêu cầu phê duyệt hoặc yêu cầu workflow có bước ký. Phương thức ký và người tham gia được xác định bởi workflow áp dụng."}
                </p>
              </div>

              {!isEditMode && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <Label>Loại yêu cầu</Label>
                  <div className="inline-flex rounded-lg border bg-white p-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={intakeMode === "new" ? "default" : "ghost"}
                      onClick={() => {
                        setIntakeMode("new");
                        setRevisionSource(null);
                        setDocumentTypeId(null);
                      }}
                    >
                      Tài liệu mới
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={intakeMode === "revision" ? "default" : "ghost"}
                      onClick={() => {
                        setIntakeMode("revision");
                        setHasUnsavedChanges(true);
                      }}
                    >
                      Phiên bản mới
                    </Button>
                  </div>
                  {intakeMode === "revision" && (
                    <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/50 p-4">
                      <div>
                        <Label htmlFor="revision-source-search">
                          Tài liệu gốc
                        </Label>
                        <Input
                          id="revision-source-search"
                          className="mt-2 bg-white"
                          value={revisionSearch}
                          onChange={(event) =>
                            setRevisionSearch(event.target.value)
                          }
                          placeholder="Tìm theo tên hoặc mã văn bản..."
                        />
                      </div>
                      {!revisionSource && (
                        <div className="max-h-48 space-y-2 overflow-y-auto">
                          {isFetchingRevisionSources ? (
                            <p className="text-sm text-muted-foreground">
                              Đang tìm tài liệu...
                            </p>
                          ) : (
                            revisionSources.map((source) => (
                              <button
                                key={source.id}
                                type="button"
                                className="w-full rounded-lg border bg-white p-3 text-left hover:border-blue-400 hover:bg-blue-50"
                                onClick={() => {
                                  setRevisionSource(source);
                                  setDocumentTypeId(source.document_type_id);
                                  setEffectiveDate(
                                    source.effective_date
                                      ? String(source.effective_date).slice(
                                          0,
                                          10,
                                        )
                                      : "",
                                  );
                                  setExpirationDate(
                                    source.expiration_date
                                      ? String(source.expiration_date).slice(
                                          0,
                                          10,
                                        )
                                      : "",
                                  );
                                  setHasUnsavedChanges(true);
                                }}
                              >
                                <p className="font-medium">
                                  {source.document_number || `#${source.id}`} ·{" "}
                                  {source.title || source.original_file_name}
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {source.document_type || "Chưa có loại"} · v
                                  {source.revision_no || 1} ·{" "}
                                  {source.status || "Không rõ trạng thái"}
                                </p>
                              </button>
                            ))
                          )}
                          {!isFetchingRevisionSources &&
                            revisionSources.length === 0 && (
                              <p className="text-sm text-muted-foreground">
                                Không có bản hiện hành phù hợp để tạo phiên bản
                                mới.
                              </p>
                            )}
                        </div>
                      )}
                      {revisionSource && (
                        <>
                          <div className="rounded-lg border border-blue-200 bg-white p-3">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="font-semibold">
                                  {revisionSource.document_number ||
                                    `#${revisionSource.id}`}{" "}
                                  ·{" "}
                                  {revisionSource.title ||
                                    revisionSource.original_file_name}
                                </p>
                                <p className="mt-1 text-sm text-muted-foreground">
                                  {revisionSource.document_type ||
                                    "Chưa có loại"}{" "}
                                  · v{revisionSource.revision_no || 1} →{" "}
                                  <strong>
                                    v{(revisionSource.revision_no || 1) + 1}
                                  </strong>
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {revisionSource.sign_request_id
                                    ? "Có lịch sử quy trình; phiên bản mới dùng workflow hiện hành."
                                    : "Không có workflow cũ để sao chép."}
                                </p>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setRevisionSource(null);
                                  setDocumentTypeId(null);
                                  setRevisionComment("");
                                  setEffectiveDate("");
                                  setExpirationDate("");
                                }}
                              >
                                Đổi
                              </Button>
                            </div>
                            <p className="mt-2 text-sm text-blue-700">
                              Sẽ tạo phiên bản v
                              {(revisionSource.revision_no || 1) + 1}; workflow
                              và người tham gia được tạo mới.
                            </p>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="revision-comment">
                              Ghi chú thay thế
                            </Label>
                            <Textarea
                              id="revision-comment"
                              value={revisionComment}
                              onChange={(event) =>
                                setRevisionComment(event.target.value)
                              }
                              placeholder="Ví dụ: Cập nhật điều khoản thanh toán theo phụ lục mới"
                              maxLength={1000}
                              className="bg-white"
                            />
                            <p className="text-xs text-muted-foreground">
                              Ghi chú sẽ được hiển thị trong lịch sử phiên bản
                              sau khi phiên bản mới hoàn tất.
                            </p>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {isEditMode ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center">
                  <FileText className="mx-auto mb-3 h-10 w-10 text-slate-400" />
                  <p className="text-lg font-medium text-slate-900">
                    {existingSignRequestData?.sign_request?.document
                      ?.original_file_name ||
                      existingSignRequestData?.sign_request?.document?.title ||
                      "Tài liệu hiện tại"}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Tài liệu nguồn đã được chốt. Nếu cần đổi file, hãy tạo một
                    hồ sơ mới.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border-2 border-dashed border-slate-300 p-6 text-center transition-colors hover:border-blue-400">
                  <input
                    id="file-upload"
                    type="file"
                    className="hidden"
                    accept=".pdf,application/pdf"
                    onChange={(event) => {
                      const selectedFile = event.target.files?.[0] || null;
                      if (
                        selectedFile &&
                        !selectedFile.name.toLowerCase().endsWith(".pdf")
                      ) {
                        toast.error("Chỉ hỗ trợ tệp PDF để tạo trình ký");
                        event.target.value = "";
                        return;
                      }
                      setFile(selectedFile);
                      setHasUnsavedChanges(true);
                    }}
                  />
                  <label htmlFor="file-upload" className="cursor-pointer">
                    <FileText className="mx-auto mb-3 h-10 w-10 text-slate-400" />
                    {file ? (
                      <>
                        <p className="text-lg font-medium text-blue-600">
                          {file.name}
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                          {(file.size / 1024 / 1024).toFixed(2)} MB
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-lg font-medium">
                          Click để chọn file
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                          Chỉ hỗ trợ tệp PDF
                        </p>
                      </>
                    )}
                  </label>
                </div>
              )}

              <div className="space-y-2">
                <Label>Loại văn bản *</Label>
                <Select
                  value={documentTypeId?.toString() || ""}
                  onValueChange={(value) => {
                    // Radix can emit an empty value while async options mount inside the form.
                    if (!activeDocumentTypes.some(type => String(type.id) === value)) return;
                    setDocumentTypeId(Number(value));
                    setHasUnsavedChanges(true);
                  }}
                  disabled={
                    isEditMode ||
                    (intakeMode === "revision" && !!revisionSource)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Chọn loại văn bản" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeDocumentTypes.map((type) => (
                      <SelectItem key={type.id} value={String(type.id)}>
                        {type.name} ({type.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {intakeMode === "revision" && revisionSource && (
                  <p className="text-xs text-muted-foreground">
                    Loại văn bản được kế thừa từ bản gốc và không thể thay đổi.
                  </p>
                )}
                {stepErrors.file && (
                  <p className="text-sm text-destructive" role="alert">
                    {stepErrors.file}
                  </p>
                )}
                {stepErrors.documentType && (
                  <p className="text-sm text-destructive" role="alert">
                    {stepErrors.documentType}
                  </p>
                )}
              </div>
              {!isEditMode && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="effective-date">Ngày có hiệu lực</Label>
                    <DatePicker
                      id="effective-date"
                      value={effectiveDate}
                      onChange={(value) => {
                        setEffectiveDate(value);
                        setHasUnsavedChanges(true);
                      }}
                      placeholder="Chọn ngày có hiệu lực"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="expiration-date">Ngày hết hiệu lực</Label>
                    <DatePicker
                      id="expiration-date"
                      min={effectiveDate || undefined}
                      value={expirationDate}
                      onChange={(value) => {
                        setExpirationDate(value);
                        setHasUnsavedChanges(true);
                      }}
                      placeholder="Không thời hạn"
                    />
                    <p className="text-xs text-muted-foreground">
                      Để trống nếu văn bản không có thời hạn.
                    </p>
                  </div>
                  {stepErrors.validity && (
                    <p
                      className="sm:col-span-2 text-sm text-destructive"
                      role="alert"
                    >
                      {stepErrors.validity}
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {currentStep === 2 && selectedDocType && (
          <Card>
            <CardContent className="min-w-0 space-y-5 p-4 sm:p-6">
              <div>
                <h3 className="text-lg font-semibold">2. Workflow áp dụng</h3>
                <p className="mt-1 text-sm text-slate-500">
                  Nếu loại văn bản đã gắn workflow mặc định thì hệ thống sẽ tự
                  load workflow đó. Nếu workflow cho phép tùy chỉnh, anh sửa
                  trực tiếp ngay trên danh sách bước được load ra.
                </p>
              </div>

              {workflowMode === "strict" && selectedWorkflowId && (
                <WorkflowPreview workflowId={selectedWorkflowId} />
              )}

              {workflowMode === "flexible" && selectedWorkflowId && (
                <WorkflowCustomizer
                  defaultWorkflowId={selectedWorkflowId}
                  initialSteps={isEditMode ? customizedSteps : null}
                  onCustomize={handleCustomizeWorkflow}
                  externalSigners={signers}
                  externalOrgs={externalOrgs || []}
                  onExternalSignerChange={handleExternalSignerChange}
                />
              )}

              {workflowMode === "adhoc" && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Quy trình xử lý</Label>
                    <Select
                      value={selectedWorkflowId?.toString() || "adhoc"}
                      onValueChange={(value) => {
                        setSelectedWorkflowId(
                          value === "adhoc" ? null : Number(value),
                        );
                        setHasUnsavedChanges(true);
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="adhoc">
                          Tự tạo workflow cho hồ sơ này
                        </SelectItem>
                        {activeWorkflows.map((workflow: any) => (
                          <SelectItem
                            key={workflow.id}
                            value={String(workflow.id)}
                          >
                            {workflow.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                    Loại văn bản chưa gắn quy trình mặc định. Chọn một quy trình
                    có sẵn hoặc tạo luồng riêng cho hồ sơ này.
                  </div>

                  {selectedWorkflowId ? (
                    <WorkflowPreview workflowId={selectedWorkflowId} />
                  ) : (
                    <AdhocWorkflowBuilder
                      onBuild={(steps) => {
                        adhocStepsRef.current = steps;
                        setAdhocSteps(steps);
                      }}
                    />
                  )}
                </div>
              )}
              {Object.entries(stepErrors).some(([key]) =>
                key.startsWith("signer-"),
              ) && (
                <p className="text-sm text-destructive" role="alert">
                  Vui lòng hoàn thiện email và họ tên ngay tại bước ký ngoài hệ
                  thống.
                </p>
              )}
              {stepErrors.signerRequired && (
                <p className="text-sm text-destructive" role="alert">
                  {stepErrors.signerRequired}
                </p>
              )}
              {stepErrors.workflow && (
                <p className="text-sm text-destructive" role="alert">
                  {stepErrors.workflow}
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {currentStep === 3 && (
          <Card>
            <CardContent className="space-y-6 p-6">
              <div>
                <h3 className="text-lg font-semibold">
                  3. Thông báo và đính kèm
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Thêm lời nhắn cho người xử lý, người nhận bản sao và tài liệu
                  tham chiếu.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="sign-request-message">Lời nhắn</Label>
                <Textarea
                  id="sign-request-message"
                  value={message}
                  onChange={(event) => {
                    setMessage(event.target.value);
                    setHasUnsavedChanges(true);
                  }}
                  maxLength={4000}
                  rows={5}
                  placeholder="Nêu mục đích, nội dung cần lưu ý hoặc thời hạn xử lý..."
                />
                <p className="text-right text-xs text-slate-500">
                  {message.length}/4000
                </p>
              </div>

              <div className="border-t pt-5">
                <CCEmailsSection
                  emails={ccEmails}
                  onChange={(value) => {
                    setCcEmails(value);
                    setHasUnsavedChanges(true);
                  }}
                />
              </div>

              <div className="border-t pt-5">
                {isEditMode &&
                  existingAttachments &&
                  existingAttachments.length > 0 && (
                    <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                      <p className="text-sm font-medium text-slate-900">
                        File đính kèm hiện có ({existingAttachments.length})
                      </p>
                      <div className="mt-3 space-y-2">
                        {existingAttachments.map((attachment) => (
                          <div
                            key={attachment.id}
                            className="flex items-center justify-between rounded border bg-white px-3 py-2 text-sm"
                          >
                            <span className="truncate">
                              {attachment.file_name}
                            </span>
                            <span className="text-xs text-slate-500">
                              {attachment.file_type || "Tệp đính kèm"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                <AttachmentsSection
                  files={attachments}
                  onChange={(value) => {
                    setAttachments(value);
                    setHasUnsavedChanges(true);
                  }}
                />
              </div>
            </CardContent>
          </Card>
        )}

        {currentStep === 5 && (
          <Card>
            <CardContent className="space-y-5 p-6">
              <div>
                <h3 className="text-lg font-semibold">5. Kiểm tra và gửi</h3>
                <p className="mt-1 text-sm text-slate-500">
                  Xác nhận thông tin lần cuối trước khi bắt đầu quy trình.
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-semibold text-emerald-900">
                      Sẵn sàng{" "}
                      {submitIntentLabel[
                        workflowProfile.submit_intent
                      ].toLowerCase()}
                    </p>
                    <p className="mt-1 text-sm text-emerald-700">
                      {workflowProfile.has_signing
                        ? "Các bước ký đã được cấu hình; vị trí ký bắt buộc theo phương thức đã được kiểm tra."
                        : "Quy trình không có bước ký nên không cần đặt vị trí trên tài liệu."}
                    </p>
                  </div>
                  {isEditMode && workflowProfile.has_signing && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submissionLocked || createMutation.isPending}
                      onClick={reopenFieldEditor}
                      className="shrink-0 border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100"
                    >
                      <FilePenLine className="mr-2 h-4 w-4" />
                      Sửa vị trí ký
                    </Button>
                  )}
                </div>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border p-4 text-sm">
                  <h4 className="mb-3 font-semibold">Tài liệu</h4>
                  <p>
                    {file?.name ||
                      existingSignRequestData?.sign_request?.document
                        ?.original_file_name}
                  </p>
                  <p className="mt-1 text-slate-500">
                    {selectedDocType?.name || "Chưa chọn loại"}
                    {file
                      ? ` · ${(file.size / 1024 / 1024).toFixed(2)} MB`
                      : ""}
                  </p>
                  <p className="mt-2 text-slate-500">
                    Hiệu lực: {effectiveDate || "Không đặt"} · Hết hạn:{" "}
                    {expirationDate || "Không thời hạn"}
                  </p>
                </div>
                <div className="rounded-xl border p-4 text-sm">
                  <h4 className="mb-3 font-semibold">Thông báo</h4>
                  <p>
                    <strong>Nhận bản sao:</strong>{" "}
                    {ccEmails.length ? ccEmails.join(", ") : "Không có"}
                  </p>
                  <p className="mt-2 whitespace-pre-wrap text-slate-600">
                    {message.trim() || "Không có lời nhắn"}
                  </p>
                </div>
              </div>
              <div className="rounded-xl border p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-semibold">Quy trình xử lý</h4>
                  <span className="text-xs text-slate-500">
                    {effectiveWorkflowSteps.length} bước · Tuần tự
                  </span>
                </div>
                <ol className="space-y-2">
                  {effectiveWorkflowSteps.map((step: any, index: number) => (
                    <li
                      key={step.id || `${step.step_name}-${index}`}
                      className="flex items-center gap-3 rounded-lg bg-slate-50 p-3"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700">
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {step.step_name || `Bước ${index + 1}`}
                        </span>
                        <span className="text-xs text-slate-500">
                          {step.approver_name ||
                            step.assignments?.[0]?.role_label ||
                            "Người xử lý theo quy trình"}{" "}
                          · {step.due_in_days || 3} ngày
                        </span>
                      </span>
                      <span className="rounded-full border bg-white px-2 py-1 text-xs">
                        {step.step_type === "APPROVAL"
                          ? "Phê duyệt"
                          : step.step_type === "USB_TOKEN_SIGN"
                            ? "USB Token"
                            : step.step_type === "EXTERNAL_SIGN"
                              ? "Ký ngoài"
                              : "Ký điện tử"}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
              <div className="rounded-xl border p-4">
                <h4 className="font-semibold">
                  Tài liệu tham khảo (
                  {(existingAttachments?.length || 0) + attachments.length})
                </h4>
                <div className="mt-2 space-y-1 text-sm text-slate-600">
                  {[
                    ...(existingAttachments || []).map(
                      (item) => item.file_name,
                    ),
                    ...attachments.map((item) => item.name),
                  ].length ? (
                    [
                      ...(existingAttachments || []).map(
                        (item) => item.file_name,
                      ),
                      ...attachments.map((item) => item.name),
                    ].map((name) => <p key={name}>• {name}</p>)
                  ) : (
                    <p>Không có tệp đính kèm.</p>
                  )}
                </div>
              </div>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-slate-50 p-4 text-sm">
                <input
                  type="checkbox"
                  checked={reviewConfirmed}
                  onChange={(event) => setReviewConfirmed(event.target.checked)}
                  className="mt-0.5 h-4 w-4"
                />
                <span>
                  Tôi đã kiểm tra tài liệu, quy trình xử lý và danh sách người
                  nhận.
                </span>
              </label>
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                Sau khi gửi, quy trình và người tham gia không thể thay đổi. Hệ
                thống chỉ cho phép người đang được giao xử lý thực hiện hành
                động tương ứng.
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-4 sm:flex sm:border-0 sm:pt-0">
          <Button
            type="button"
            variant="outline"
            onClick={goBackInWizard}
            className="min-w-0 w-full sm:w-auto"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            {currentStep > 1 ? "Quay lại" : "Hủy"}
          </Button>
          {currentStep < 5 ? (
            <Button
              type="button"
              disabled={submissionLocked || createMutation.isPending}
              onClick={continueWizard}
              className="min-w-0 w-full bg-blue-600 hover:bg-blue-700 sm:w-auto"
            >
              {currentStep === 3 && workflowProfile.has_signing
                ? "Lưu và đặt trường ký"
                : "Tiếp tục"}{" "}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          ) : (
            <Button
              type="submit"
              disabled={
                !reviewConfirmed ||
                submissionLocked ||
                createMutation.isPending ||
                sendMutation.isPending ||
                (isEditMode && isLoadingExisting)
              }
              className="min-w-0 w-full bg-blue-600 hover:bg-blue-700 sm:w-auto"
            >
              {createMutation.isPending || sendMutation.isPending
                ? "Đang gửi..."
                : submitIntentLabel[workflowProfile.submit_intent]}
              {!createMutation.isPending && !sendMutation.isPending && (
                <ArrowRight className="ml-2 h-4 w-4" />
              )}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
