"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Braces,
  CheckCircle2,
  Eye,
  FileCode2,
  FileText,
  GitBranch,
  Save,
  Settings2,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { DashboardHeaderPortal } from "@/components/ui/dashboard-header-portal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DocumentTemplateTab } from "@/components/dynamic-forms/document-template-tab";
import { FormWorkflowPlanEditor } from "@/components/dynamic-forms/form-workflow-plan-editor";
import { ErpIntegrationTab } from "@/components/dynamic-forms/erp-integration-tab";
import { ReleaseManagement } from "@/components/dynamic-forms/release-management";
import {
  DynamicFormRenderer,
  type RuntimeDefinition,
  type ValidationIssue,
} from "@/components/dynamic-forms/dynamic-form-renderer";
import { useDynamicFormCapabilities } from "@/components/dynamic-forms/use-dynamic-form-capabilities";

import { ComponentPalette } from "@/features/form-builder/components/ComponentPalette";
import { ArrayProperties } from "@/features/form-builder/components/ArrayProperties";
import { FieldProperties } from "@/features/form-builder/components/FieldProperties";
import { FormCanvas, type FieldSelection } from "@/features/form-builder/components/FormCanvas";
import {
  emptyDefinition,
  emptyField,
  machineSegment,
  parseChoiceOptions,
  validationPatterns,
  toFormPayload,
  type FieldType,
  type FormDefinitionJson,
  type FormField,
  type FormSection,
} from "@/features/form-builder/model/fields";

type ConfigurationResponse = {
  documentType: { id: number; code: string; name: string; is_active: boolean };
  configuration: {
    id: number;
    lock_version: number;
    current_release_id: number | null;
    current_release?: Release | null;
  } | null;
};
type Release = {
  id: number;
  version_no: number;
  status: "DRAFT" | "PUBLISHED" | "RETIRED";
  creation_mode: "UPLOAD_ONLY" | "FORM_ONLY" | "UPLOAD_OR_FORM";
  lock_version: number;
  release_hash?: string | null;
  base_workflow_id?: number | null;
  form_schema_version_id?: number | null;
  template_version_id?: number | null;
  form_workflow_plan_version_id?: number | null;
  integration_mapping_version_id?: number | null;
};
type FormVersion = {
  id: number;
  version_no: number;
  status: "DRAFT" | "PUBLISHED" | "RETIRED";
  definition_json: FormDefinitionJson;
  definition_hash: string;
  compiled_schema_json?: unknown;
  lock_version: number;
  updated_at: string;
};
type FormDefinition = {
  id: number;
  code: string;
  name: string;
  versions: FormVersion[];
};
type FormDependencies = {
  compiled: boolean;
  field_catalog: Array<{ key: string; type: string }>;
  computed_order: string[];
  review_required_fields: string[];
  dependency_manifest: unknown;
};
type FormPreview = {
  definition: RuntimeDefinition;
  user_input: Record<string, unknown>;
  computed: Record<string, unknown>;
  valid: boolean;
  issues: ValidationIssue[];
  compiled_hash: string;
  dependency_hash: string;
};

function PhaseGate({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof FileText;
  title: string;
  description: string;
}) {
  return (
    <Card>
      <CardContent className="py-12">
        <EmptyState icon={Icon} title={title} description={description} />
      </CardContent>
    </Card>
  );
}

export default function DocumentTypeConfigurationPage() {
  const params = useParams<{ id: string }>();
  const documentTypeId = Number(params.id);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { fetchJson, hasPermission } = useAuth();
  const capabilityQuery = useDynamicFormCapabilities();
  const [definition, setDefinition] =
    useState<FormDefinitionJson>(emptyDefinition());
  const [selectedSectionId, setSelectedSectionId] = useState("general");
  const [fieldDialog, setFieldDialog] = useState<FieldSelection | null>(null);
  const [optionsText, setOptionsText] = useState("");
  const [arrayChildren, setArrayChildren] = useState<FormField[]>([]);
  const [autoFieldKey, setAutoFieldKey] = useState(false);
  const [customPatternMode, setCustomPatternMode] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewResult, setPreviewResult] = useState<FormPreview | null>(null);
  const [previewInput, setPreviewInput] = useState<Record<string, unknown>>({});
  const [studioPane, setStudioPane] = useState<
    "COMPONENTS" | "FORM" | "PROPERTIES"
  >("FORM");
  const [componentSearch, setComponentSearch] = useState("");
  const [builderMode, setBuilderMode] = useState<"DESIGN" | "PREVIEW">(
    "DESIGN",
  );
  const [propertyTab, setPropertyTab] = useState<
    "GENERAL" | "VALIDATION" | "ADVANCED"
  >("GENERAL");
  const [lastSavedFingerprint, setLastSavedFingerprint] = useState("");
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const hydratedVersionId = useRef<number | null>(null);

  const configurationQuery = useQuery({
    queryKey: ["document-type-configuration", documentTypeId],
    queryFn: () =>
      fetchJson<ConfigurationResponse>(
        `/document-types/${documentTypeId}/configuration`,
      ),
    enabled: Number.isInteger(documentTypeId) && documentTypeId > 0,
  });
  const releasesQuery = useQuery({
    queryKey: ["document-type-releases", documentTypeId],
    queryFn: () =>
      fetchJson<Release[]>(`/document-types/${documentTypeId}/releases`),
    enabled: configurationQuery.isSuccess,
  });
  const formQuery = useQuery({
    queryKey: ["form-definition", documentTypeId],
    queryFn: () =>
      fetchJson<FormDefinition | null>(
        `/form-definitions/by-document-type/${documentTypeId}`,
      ),
    enabled: configurationQuery.isSuccess,
  });
  const form = formQuery.data;
  const draftVersion =
    form?.versions.find((version) => version.status === "DRAFT") ?? null;
  const latestVersion = draftVersion ?? form?.versions[0] ?? null;
  const dependenciesQuery = useQuery({
    queryKey: [
      "form-version-dependencies",
      latestVersion?.id,
      latestVersion?.definition_hash,
    ],
    queryFn: () =>
      fetchJson<FormDependencies>(
        `/form-definition-versions/${latestVersion!.id}/dependencies`,
      ),
    enabled: Boolean(latestVersion),
  });

  const definitionFingerprint = useMemo(
    () => JSON.stringify(definition),
    [definition],
  );
  const hasUnsavedChanges = Boolean(
    draftVersion &&
    lastSavedFingerprint &&
    definitionFingerprint !== lastSavedFingerprint,
  );

  useEffect(() => {
    if (!latestVersion?.definition_json) return;
    const incomingFingerprint = JSON.stringify(latestVersion.definition_json);
    if (hydratedVersionId.current === latestVersion.id) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setDefinition(latestVersion.definition_json);
      setLastSavedFingerprint(incomingFingerprint);
      hydratedVersionId.current = latestVersion.id;
      setSelectedSectionId(
        latestVersion.definition_json.sections[0]?.id ?? "general",
      );
    });
    return () => {
      cancelled = true;
    };
  }, [latestVersion?.definition_json, latestVersion?.id]);

  useEffect(() => {
    if (fieldDialog?.value.type !== "ARRAY") return;
    const frame = window.requestAnimationFrame(() => {
      document.querySelector("main")?.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [fieldDialog?.index, fieldDialog?.sectionId, fieldDialog?.value.type]);

  // Undo can run after further edits or a draft change.
  const currentForm = useRef({ definition, versionId: draftVersion?.id });
  useEffect(() => {
    currentForm.current = { definition, versionId: draftVersion?.id };
  }, [definition, draftVersion?.id]);
  const selectedSection = useMemo(
    () =>
      definition.sections.find((section) => section.id === selectedSectionId) ??
      definition.sections[0],
    [definition, selectedSectionId],
  );
  const needsReviewCount = useMemo(
    () =>
      definition.sections.reduce(
        (count, section) =>
          count +
          section.fields.reduce(
            (fieldCount, field) =>
              fieldCount +
              (field.review_status === "NEEDS_REVIEW" ? 1 : 0) +
              (field.children?.filter(
                (child) => child.review_status === "NEEDS_REVIEW",
              ).length ?? 0),
            0,
          ),
        0,
      ),
    [definition],
  );
  const builderFieldSummary = useMemo(
    () =>
      definition.sections.reduce(
        (summary, section) => {
          section.fields.forEach((field) => {
            summary.total += 1 + (field.children?.length ?? 0);
            if (field.type === "COMPUTED") summary.computed += 1;
            summary.computed +=
              field.children?.filter((child) => child.type === "COMPUTED")
                .length ?? 0;
          });
          return summary;
        },
        { total: 0, computed: 0 },
      ),
    [definition],
  );

  const createForm = useMutation({
    mutationFn: async () => {
      const created = await fetchJson<{ id: number }>("/form-definitions", {
        method: "POST",
        body: JSON.stringify({
          document_type_id: documentTypeId,
          code: `form_${configurationQuery.data!.documentType.code.toLowerCase().replace(/[^a-z0-9_]/g, "_")}`,
          name: configurationQuery.data!.documentType.name,
        }),
      });
      return fetchJson(`/form-definitions/${created.id}/versions`, {
        method: "POST",
        body: JSON.stringify({ definition_json: emptyDefinition() }),
      });
    },
    onSuccess: async () => {
      toast.success("Đã tạo Dynamic Form draft");
      await queryClient.invalidateQueries({
        queryKey: ["form-definition", documentTypeId],
      });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const saveForm = useMutation({
    mutationFn: ({
      source,
      silent,
    }: {
      source: FormDefinitionJson;
      silent: boolean;
    }) => {
      if (!draftVersion)
        throw new Error(
          "Version đã publish không thể chỉnh sửa. Hãy clone release để tạo draft mới.",
        );
      return fetchJson(`/form-definition-versions/${draftVersion.id}`, {
        method: "PUT",
        body: JSON.stringify({
          expected_lock_version: draftVersion.lock_version,
          definition_json: toFormPayload(source),
        }),
      });
    },
    onSuccess: async (_result, variables) => {
      setLastSavedFingerprint(JSON.stringify(variables.source));
      setLastSavedAt(new Date());
      if (!variables.silent) toast.success("Đã lưu bản nháp");
      await queryClient.invalidateQueries({
        queryKey: ["form-definition", documentTypeId],
      });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  useEffect(() => {
    if (
      !draftVersion ||
      !hasUnsavedChanges ||
      saveForm.isPending ||
      fieldDialog?.value.type === "ARRAY"
    )
      return;
    const source = structuredClone(definition);
    const timeout = window.setTimeout(
      () => saveForm.mutate({ source, silent: true }),
      1500,
    );
    return () => window.clearTimeout(timeout);
  }, [
    definition,
    draftVersion,
    fieldDialog?.value.type,
    hasUnsavedChanges,
    saveForm,
    saveForm.isPending,
  ]);

  const compileForm = useMutation({
    mutationFn: async () => {
      if (!draftVersion) throw new Error("Không có Form draft để compile");
      const saved = await fetchJson<FormVersion>(
        `/form-definition-versions/${draftVersion.id}`,
        {
          method: "PUT",
          body: JSON.stringify({
            expected_lock_version: draftVersion.lock_version,
            definition_json: toFormPayload(definition),
          }),
        },
      );
      return fetchJson(`/form-definition-versions/${saved.id}/compile`, {
        method: "POST",
        body: JSON.stringify({
          expected_lock_version: saved.lock_version,
          expected_definition_hash: saved.definition_hash,
        }),
      });
    },
    onSuccess: async () => {
      toast.success("Form Schema hợp lệ và đã compile");
      await queryClient.invalidateQueries({
        queryKey: ["form-definition", documentTypeId],
      });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const previewForm = useMutation({
    mutationFn: async ({
      sampleData,
      saveSource,
    }: {
      sampleData: Record<string, unknown>;
      saveSource: boolean;
    }) => {
      let version = latestVersion;
      if (saveSource) {
        if (!draftVersion)
          throw new Error(
            "Version Published chỉ có thể preview dữ liệu đã lưu",
          );
        version = await fetchJson<FormVersion>(
          `/form-definition-versions/${draftVersion.id}`,
          {
            method: "PUT",
            body: JSON.stringify({
              expected_lock_version: draftVersion.lock_version,
              definition_json: toFormPayload(definition),
            }),
          },
        );
      }
      if (!version) throw new Error("Chưa có Form version để preview");
      return fetchJson<FormPreview>(
        `/form-definition-versions/${version.id}/preview`,
        { method: "POST", body: JSON.stringify({ sample_data: sampleData }) },
      );
    },
    onSuccess: async (result) => {
      setPreviewResult(result);
      setPreviewInput(result.user_input);
      setPreviewOpen(false);
      setBuilderMode("PREVIEW");
      await queryClient.invalidateQueries({
        queryKey: ["form-definition", documentTypeId],
      });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const createRelease = useMutation({
    mutationFn: () =>
      fetchJson(`/document-types/${documentTypeId}/releases`, {
        method: "POST",
        body: JSON.stringify({ creation_mode: "UPLOAD_ONLY" }),
      }),
    onSuccess: async () => {
      toast.success("Đã tạo Release draft");
      await queryClient.invalidateQueries({
        queryKey: ["document-type-releases", documentTypeId],
      });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const updateSection = (sectionId: string, patch: Partial<FormSection>) =>
    setDefinition((current) => ({
      ...current,
      sections: current.sections.map((section) =>
        section.id === sectionId ? { ...section, ...patch } : section,
      ),
    }));
  const lastSectionNumber = useRef(0);
  const addSection = () => {
    let number = Math.max(lastSectionNumber.current, definition.sections.length) + 1;
    while (definition.sections.some((section) => section.id === `section_${number}`)) number++;
    lastSectionNumber.current = number;
    const id = `section_${number}`;
    setDefinition((current) => ({
      ...current,
      sections: [
        ...current.sections,
        {
          id,
          title: `Phần ${number}`,
          columns: 2,
          fields: [],
        },
      ],
    }));
    setSelectedSectionId(id);
  };
  const removeSection = (id: string) => {
    if (definition.sections.length === 1)
      return toast.error("Form phải có ít nhất một phần");
    const next = definition.sections.filter((section) => section.id !== id);
    setDefinition((current) => ({ ...current, sections: next }));
    if (fieldDialog?.sectionId === id) setFieldDialog(null);
    if (selectedSectionId === id) setSelectedSectionId(next[0].id);
  };
  const openField = (
    sectionId: string,
    index: number | null,
    value = emptyField(),
  ) => {
    setPropertyTab("GENERAL");
    setFieldDialog({ sectionId, index, value: structuredClone(value) });
    setAutoFieldKey(index === null);
    setOptionsText(
      (value.options ?? [])
        .map((item) => `${item.value}|${item.label}`)
        .join("\n"),
    );
    setArrayChildren(structuredClone(value.children ?? []));
    setCustomPatternMode(
      Boolean(
        value.validation?.pattern &&
        !Object.values(validationPatterns).includes(
          value.validation
            .pattern as (typeof validationPatterns)[keyof typeof validationPatterns],
        ),
      ),
    );
  };
  const availableFieldKey = (baseKey: string, sectionId?: string, index?: number | null) => {
    const keys = new Set(definition.sections.flatMap((section) => section.fields.filter((_, fieldIndex) => section.id !== sectionId || fieldIndex !== index).map((field) => field.key)));
    let key = baseKey;
    let suffix = 1;
    while (keys.has(key)) key = `${baseKey}_${++suffix}`;
    return key;
  };
  const startNewField = (type: FieldType, label: string) => {
    if (!selectedSection || !draftVersion) return;
    const prefix = selectedSection.fields[0]?.key.split(".")[0] || "form";
    const value: FormField = {
      ...emptyField(),
      type,
      label,
      key: availableFieldKey(`${prefix}.${machineSegment(label) || `field_${selectedSection.fields.length + 1}`}`),
      width: type === "ARRAY" || type === "LONG_TEXT" ? "FULL" : "HALF",
      read_only: type === "COMPUTED" || type === "SYSTEM",
      review_status: "REVIEWED",
      ...(type === "COMPUTED"
        ? {
            formula: {
              op: "ADD" as const,
              args: [{ value: 0 }, { value: 0 }],
            },
          }
        : {}),
    };
    if (type === "ARRAY") {
      openField(selectedSection.id, null, value);
      setStudioPane("PROPERTIES");
      return;
    }
    const index = selectedSection.fields.length;
    updateSection(selectedSection.id, {
      fields: [...selectedSection.fields, value],
    });
    openField(selectedSection.id, index, value);
    setAutoFieldKey(true);
    setStudioPane("PROPERTIES");
  };
  const updateFieldDraft = (patch: Partial<FormField>) =>
    setFieldDialog((current) => {
      if (!current) return current;
      const value = {
        ...current.value,
        ...patch,
        review_status: "REVIEWED" as const,
      };
      if (current.index !== null)
        setDefinition((source) => ({
          ...source,
          sections: source.sections.map((section) =>
            section.id === current.sectionId
              ? {
                  ...section,
                  fields: section.fields.map((field, index) =>
                    index === current.index ? value : field,
                  ),
                }
              : section,
          ),
        }));
      return { ...current, value };
    });
  const moveField = (sectionId: string, index: number, direction: -1 | 1) => {
    const section = definition.sections.find((item) => item.id === sectionId);
    const target = index + direction;
    if (!section || target < 0 || target >= section.fields.length) return;
    const fields = [...section.fields];
    [fields[index], fields[target]] = [fields[target], fields[index]];
    updateSection(sectionId, { fields });
    if (fieldDialog?.sectionId === sectionId) {
      if (fieldDialog.index === index) setFieldDialog({ ...fieldDialog, index: target });
      if (fieldDialog.index === target) setFieldDialog({ ...fieldDialog, index });
    }
  };
  const duplicateField = (sectionId: string, index: number) => {
    const section = definition.sections.find((item) => item.id === sectionId);
    const source = section?.fields[index];
    if (!section || !source) return;
    const baseKey = source.key.replace(/_copy_\d+$/, "");
    let suffix = 1;
    let key = `${baseKey}_copy_${suffix}`;
    const keys = new Set(
      definition.sections.flatMap((item) =>
        item.fields.map((field) => field.key),
      ),
    );
    while (keys.has(key)) key = `${baseKey}_copy_${++suffix}`;
    const copy = structuredClone({
      ...source,
      key,
      label: `${source.label} (bản sao)`,
      review_status: "REVIEWED" as const,
      children: source.children?.map((child) => ({
        ...child,
        key: child.key.replace(`${source.key}[].`, `${key}[].`),
      })),
    });
    const fields = [...section.fields];
    fields.splice(index + 1, 0, copy);
    updateSection(sectionId, { fields });
    openField(sectionId, index + 1, copy);
    setStudioPane("PROPERTIES");
  };
  const deleteField = (sectionId: string, index: number) => {
    const section = definition.sections.find((item) => item.id === sectionId);
    const removed = section?.fields[index];
    if (!section || !removed) return;
    updateSection(sectionId, {
      fields: section.fields.filter((_, itemIndex) => itemIndex !== index),
    });
    setFieldDialog((current) => {
      if (current?.sectionId !== sectionId || current.index === null || current.index < index) return current;
      return current.index === index ? null : { ...current, index: current.index - 1 };
    });
    toast.success(`Đã xóa “${removed.label}”`, {
      action: {
        label: "Hoàn tác",
        onClick: () => {
          const latest = currentForm.current;
          const owner = latest.definition.sections.find((item) => item.id === sectionId);
          if (!owner || !draftVersion || latest.versionId !== draftVersion.id ||
            latest.definition.sections.some((item) => item.fields.some((field) => field.key === removed.key))) {
            toast.error("Không thể hoàn tác vì phần hoặc mã trường đã thay đổi.");
            return;
          }
          const fields = [...owner.fields];
          const insertion = Math.min(index, fields.length);
          fields.splice(insertion, 0, removed);
          updateSection(sectionId, { fields });
          setFieldDialog((current) =>
            current?.sectionId === sectionId && current.index !== null && current.index >= insertion
              ? { ...current, index: current.index + 1 }
              : current,
          );
        },
      },
      duration: 8000,
    });
  };
  const changeType = (type: FieldType) => {
    if (!fieldDialog || !draftVersion || type === fieldDialog.value.type) return;
    const previous = fieldDialog.value;
    const patch: Partial<FormField> = {
      type,
      width: type === "ARRAY" || type === "LONG_TEXT" ? "FULL" : previous.width,
      formula: type === "COMPUTED" ? { op: "ADD", args: [{ value: 0 }, { value: 0 }] } : undefined,
      read_only: type === "COMPUTED" || type === "SYSTEM" ||
        (!["COMPUTED", "SYSTEM"].includes(previous.type) && previous.read_only),
      options: ["CHOICE", "MULTI_CHOICE"].includes(type) ? parseChoiceOptions(optionsText) : undefined,
    };
    if (type === "ARRAY") {
      // A table remains local until Apply, including conversions from scalar fields.
      setArrayChildren([]);
      setFieldDialog({ ...fieldDialog, value: { ...previous, ...patch } });
      return;
    }
    updateFieldDraft(patch);
  };

  const persistField = () => {
    if (!draftVersion || !fieldDialog || fieldDialog.value.type !== "ARRAY") return;
    const { sectionId, index, value } = fieldDialog;
    const owner = definition.sections.find((section) => section.id === sectionId);
    if (!owner || !value.key.trim() || !value.label.trim()) return toast.error("Mã và tên bảng là bắt buộc");
    if (availableFieldKey(value.key, sectionId, index) !== value.key) return toast.error("Mã bảng đã được sử dụng");
    const children = arrayChildren.map((child) => ({
      ...child, key: child.key.trim(), label: child.label.trim(), review_status: "REVIEWED" as const,
    }));
    if (!children.length || children.some((child) => !child.label || !child.key.startsWith(value.key + "[].") || child.key.endsWith(".")))
      return toast.error("Mỗi bảng cần ít nhất một cột có tên và mã thuộc bảng");
    if (new Set(children.map((child) => child.key)).size !== children.length)
      return toast.error("Mã cột trong bảng không được trùng nhau");
    const fields = [...owner.fields];
    fields[index ?? fields.length] = { ...value, children, review_status: "REVIEWED" };
    updateSection(sectionId, { fields });
    setFieldDialog(null);
  };

  if (
    capabilityQuery.isLoading ||
    configurationQuery.isLoading ||
    formQuery.isLoading
  )
    return (
      <div className="space-y-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-96" />
      </div>
    );
  if (!capabilityQuery.capabilities.dynamic_forms)
    return (
      <PhaseGate
        icon={Settings2}
        title="Dynamic Form chưa được bật"
        description="Tính năng đang tắt theo capability của hệ thống. Luồng upload PDF hiện tại vẫn hoạt động bình thường."
      />
    );
  if (configurationQuery.isError)
    return (
      <PhaseGate
        icon={Settings2}
        title="Không thể tải cấu hình"
        description="Kiểm tra quyền truy cập hoặc thử tải lại trang."
      />
    );
  const documentType = configurationQuery.data!.documentType;
  const currentRelease =
    configurationQuery.data!.configuration?.current_release;

  if (fieldDialog?.value.type === "ARRAY") {
    return (
      <ArrayProperties
        definition={definition} documentType={documentType} fieldDialog={fieldDialog}
        readOnly={!draftVersion} autoFieldKey={autoFieldKey} setAutoFieldKey={setAutoFieldKey}
        availableFieldKey={availableFieldKey} setFieldDialog={setFieldDialog}
        arrayChildren={arrayChildren} setArrayChildren={setArrayChildren}
        close={() => setFieldDialog(null)} persistField={persistField}
      />
    );
  }

  return (
    <div className="space-y-5 pb-20">
      <DashboardHeaderPortal
        icon={Braces}
        title={`Cấu hình nghiệp vụ · ${documentType.name}`}
        description={`${documentType.code} · Dynamic Form, DOCX, Workflow và ERP`}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button
          variant="ghost"
          className="w-fit"
          onClick={() => router.push("/document-types")}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Quay lại loại văn bản
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">
            {documentType.is_active ? "Đang hoạt động" : "Tạm dừng"}
          </Badge>
          {currentRelease ? (
            <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
              Release v{currentRelease.version_no} · Published
            </Badge>
          ) : (
            <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100">
              Chưa có release hiện hành
            </Badge>
          )}
        </div>
      </div>

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="h-auto w-full justify-start gap-0 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[
            ["overview", "Tổng quan"],
            ["form", "Dynamic Form"],
            ...(capabilityQuery.capabilities.docx_template
              ? [["template", "DOCX Template"]]
              : []),
            ...(capabilityQuery.capabilities.form_workflow_conditions
              ? [["workflow", "Workflow & Conditions"]]
              : []),
            ...(capabilityQuery.capabilities.erp_integration
              ? [["erp", "ERP Integration"]]
              : []),
            ["publish", "Test & Publish"],
            ["versions", "Versions"],
          ].map(([value, label]) => (
            <TabsTrigger
              key={value}
              value={value}
              className="whitespace-nowrap"
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          {currentRelease && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-center gap-2 font-semibold text-emerald-800">
                <CheckCircle2 className="h-5 w-5" />
                Release v{currentRelease.version_no} đang hiện hành
              </div>
              <p className="mt-2 text-sm text-emerald-700">
                Creation mode: {currentRelease.creation_mode}
              </p>
            </div>
          )}
          <ReleaseManagement
            documentTypeId={documentTypeId}
            releases={releasesQuery.data ?? []}
          />
        </TabsContent>

        <TabsContent value="form" className="space-y-4">
          {!form ? (
            <Card>
              <CardContent className="py-12">
                <EmptyState
                  icon={Braces}
                  title="Chưa có Dynamic Form"
                  description="Tạo Form Definition đầu tiên. Form chỉ ở trạng thái draft và chưa ảnh hưởng luồng upload hiện tại."
                  action={
                    hasPermission("form_definition:create")
                      ? {
                          label: createForm.isPending
                            ? "Đang tạo..."
                            : "Tạo Dynamic Form",
                          onClick: () => createForm.mutate(),
                        }
                      : undefined
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-semibold text-slate-900">
                      {form.name}
                    </h2>
                    <Badge variant="outline">
                      v{latestVersion?.version_no}
                    </Badge>
                    {Boolean(latestVersion?.compiled_schema_json) && (
                      <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
                        Đã kiểm tra
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    {saveForm.isPending
                      ? "Đang lưu thay đổi…"
                      : hasUnsavedChanges
                        ? "Có thay đổi chưa lưu"
                        : lastSavedAt
                          ? `Đã lưu lúc ${lastSavedAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`
                          : "Mọi thay đổi sẽ được tự động lưu"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    onClick={() =>
                      saveForm.mutate({
                        source: structuredClone(definition),
                        silent: false,
                      })
                    }
                    disabled={
                      !draftVersion || saveForm.isPending || !hasUnsavedChanges
                    }
                  >
                    <Save className="mr-2 h-4 w-4" />
                    Lưu ngay
                  </Button>
                  <Button
                    onClick={() => compileForm.mutate()}
                    disabled={
                      !draftVersion ||
                      compileForm.isPending ||
                      saveForm.isPending
                    }
                  >
                    <FileCode2 className="mr-2 h-4 w-4" />
                    Kiểm tra form
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    if (builderMode === "PREVIEW") {
                      setBuilderMode("DESIGN");
                      return;
                    }
                    previewForm.mutate({
                      sampleData: {},
                      saveSource: Boolean(draftVersion),
                    });
                  }}
                  disabled={previewForm.isPending || saveForm.isPending}
                >
                  <Eye className="mr-2 h-4 w-4" />
                  {previewForm.isPending
                    ? "Đang dựng preview…"
                    : builderMode === "PREVIEW"
                      ? "Quay lại thiết kế"
                      : "Xem như người dùng"}
                </Button>
                <span className="text-xs text-slate-500">
                  {builderFieldSummary.total} trường ·{" "}
                  {builderFieldSummary.computed} giá trị tự tính
                </span>
              </div>
              {needsReviewCount > 0 && (
                <div
                  role="status"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
                >
                  <strong>{needsReviewCount} field cần rà soát.</strong> Mở từng
                  field, xác nhận key/kiểu dữ liệu rồi lưu trước khi Compile
                  &amp; Validate.
                </div>
              )}
              {dependenciesQuery.data && (
                <details className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <summary className="cursor-pointer text-sm font-semibold text-slate-700">
                    Thông tin kiểm tra kỹ thuật
                  </summary>
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-lg bg-slate-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Trạng thái
                      </p>
                      <p className="mt-1 text-sm font-medium text-slate-800">
                        {dependenciesQuery.data.compiled
                          ? "Compiled"
                          : "Chưa compile"}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Computed order
                      </p>
                      <p className="mt-1 text-sm text-slate-700">
                        {dependenciesQuery.data.computed_order.join(" → ") ||
                          "Không có"}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Cần rà soát
                      </p>
                      <p className="mt-1 text-sm text-slate-700">
                        {dependenciesQuery.data.review_required_fields.length}
                      </p>
                    </div>
                  </div>
                </details>
              )}
              {builderMode === "PREVIEW" && previewResult ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Xem như người dùng</CardTitle>
                    <CardDescription>
                      Đây là renderer thật của Form. Dữ liệu thử không được lưu
                      vào hồ sơ.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <DynamicFormRenderer
                      definition={previewResult.definition}
                      userInput={previewInput}
                      computed={previewResult.computed}
                      issues={previewResult.issues}
                      onChange={setPreviewInput}
                    />
                  </CardContent>
                </Card>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1 xl:hidden">
                    {[
                      ["COMPONENTS", "Thành phần"],
                      ["FORM", "Thiết kế"],
                      ["PROPERTIES", "Cấu hình"],
                    ].map(([pane, label]) => (
                      <Button
                        key={pane}
                        type="button"
                        size="sm"
                        variant={studioPane === pane ? "default" : "ghost"}
                        onClick={() =>
                          setStudioPane(
                            pane as "COMPONENTS" | "FORM" | "PROPERTIES",
                          )
                        }
                      >
                        {label}
                      </Button>
                    ))}
                  </div>

                  <div className="grid items-start gap-4 xl:grid-cols-[240px_minmax(0,1fr)_280px]">
                    <ComponentPalette
                      active={studioPane === "COMPONENTS"}
                      readOnly={!draftVersion}
                      sections={definition.sections}
                      selectedSectionId={selectedSection?.id}
                      search={componentSearch}
                      onSearchChange={setComponentSearch}
                      onAddField={startNewField}
                      onAddSection={addSection}
                      onSelectSection={(id) => {
                        setSelectedSectionId(id);
                        setFieldDialog(null);
                      }}
                      onOpenSection={(id) => {
                        setSelectedSectionId(id);
                        setFieldDialog(null);
                        setStudioPane("FORM");
                      }}
                    />

                    <FormCanvas
                      visible={studioPane === "FORM"}
                      readOnly={!draftVersion}
                      documentType={documentType}
                      definition={definition}
                      selectedSectionId={selectedSection?.id}
                      fieldDialog={fieldDialog}
                      setSelectedSectionId={setSelectedSectionId}
                      setStudioPane={setStudioPane}
                      updateSection={updateSection}
                      removeSection={removeSection}
                      openField={openField}
                      moveField={moveField}
                      duplicateField={duplicateField}
                      deleteField={deleteField}
                    />

                    <FieldProperties
                      visible={studioPane === "PROPERTIES"} readOnly={!draftVersion}
                      fieldDialog={fieldDialog} selectedSection={definition.sections.find((item) => item.id === fieldDialog?.sectionId)}
                      propertyTab={propertyTab} setPropertyTab={setPropertyTab}
                      autoFieldKey={autoFieldKey} setAutoFieldKey={setAutoFieldKey}
                      availableFieldKey={availableFieldKey} optionsText={optionsText}
                      setOptionsText={setOptionsText} customPatternMode={customPatternMode}
                      setCustomPatternMode={setCustomPatternMode} updateFieldDraft={updateFieldDraft}
                      changeType={changeType}
                      close={() => { setFieldDialog(null); setStudioPane("FORM"); }}
                    />
                  </div>
                </>
              )}
            </>
          )}
        </TabsContent>
        {capabilityQuery.capabilities.docx_template && (
          <TabsContent value="template">
            <DocumentTemplateTab documentTypeId={documentTypeId} />
          </TabsContent>
        )}
        {capabilityQuery.capabilities.form_workflow_conditions && (
          <TabsContent value="workflow">
            <FormWorkflowPlanEditor
              documentTypeId={documentTypeId}
              releases={releasesQuery.data ?? []}
            />
          </TabsContent>
        )}
        {capabilityQuery.capabilities.erp_integration && (
          <TabsContent value="erp">
            <ErpIntegrationTab
              documentTypeId={documentTypeId}
              releases={releasesQuery.data ?? []}
            />
          </TabsContent>
        )}
        <TabsContent value="publish">
          <ReleaseManagement
            documentTypeId={documentTypeId}
            releases={releasesQuery.data ?? []}
            mode="publish"
          />
        </TabsContent>
        <TabsContent value="versions">
          <Card>
            <CardHeader>
              <CardTitle>Lịch sử version</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {(form?.versions ?? []).map((version) => (
                <div
                  key={version.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-4"
                >
                  <div>
                    <p className="font-medium">Form v{version.version_no}</p>
                    <p className="text-xs text-slate-500">
                      {version.definition_hash.slice(0, 12)}…
                    </p>
                  </div>
                  <Badge variant="outline">{version.status}</Badge>
                </div>
              ))}
              {(releasesQuery.data ?? []).map((release) => (
                <div
                  key={`release-${release.id}`}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-4"
                >
                  <div>
                    <p className="font-medium">Release v{release.version_no}</p>
                    <p className="text-xs text-slate-500">
                      {release.creation_mode}
                    </p>
                  </div>
                  <Badge variant="outline">{release.status}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Preview User Form</DialogTitle>
            <DialogDescription>
              Preview dùng Form source đã lưu và backend compiler/runtime thật.
              Hành động này không tạo Form Instance, PDF, Workflow hoặc outbox
              event.
            </DialogDescription>
          </DialogHeader>
          {previewResult && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center gap-2">
                  <Badge
                    className={
                      previewResult.valid
                        ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-100"
                        : "bg-amber-100 text-amber-700 hover:bg-amber-100"
                    }
                  >
                    {previewResult.valid
                      ? "Dữ liệu hợp lệ"
                      : `${previewResult.issues.length} lỗi validation`}
                  </Badge>
                  <span className="text-xs text-slate-500">
                    Compiler {previewResult.compiled_hash.slice(0, 12)}…
                  </span>
                </div>
                <Button
                  variant="outline"
                  onClick={() =>
                    previewForm.mutate({
                      sampleData: previewInput,
                      saveSource: false,
                    })
                  }
                  disabled={previewForm.isPending}
                >
                  {previewForm.isPending
                    ? "Đang kiểm tra…"
                    : "Kiểm tra dữ liệu mẫu"}
                </Button>
              </div>
              <DynamicFormRenderer
                definition={previewResult.definition}
                userInput={previewInput}
                computed={previewResult.computed}
                issues={previewResult.issues}
                onChange={setPreviewInput}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewOpen(false)}>
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
