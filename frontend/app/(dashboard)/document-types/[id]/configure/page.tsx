"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Braces,
  CheckCircle2,
  CircleDollarSign,
  Copy,
  Eye,
  FileCode2,
  FileText,
  GitBranch,
  GripVertical,
  Hash,
  ListChecks,
  Plus,
  Save,
  Search,
  Settings2,
  Table2,
  Trash2,
  Type,
  Users,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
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

type FieldType =
  | "TEXT"
  | "LONG_TEXT"
  | "NUMBER"
  | "MONEY"
  | "DATE"
  | "DATETIME"
  | "BOOLEAN"
  | "CHOICE"
  | "MULTI_CHOICE"
  | "USER"
  | "DEPARTMENT"
  | "POSITION"
  | "REFERENCE"
  | "FILE"
  | "ARRAY"
  | "COMPUTED"
  | "SYSTEM";
type FormulaOperation =
  | "ADD"
  | "SUBTRACT"
  | "MULTIPLY"
  | "DIVIDE"
  | "SUM"
  | "MIN"
  | "MAX"
  | "COUNT"
  | "ROUND"
  | "IF"
  | "AND"
  | "OR"
  | "DATE_DIFF";
type FormulaArg =
  { field: string } | { value: string | number | boolean | null };
type FormField = {
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  read_only: boolean;
  sensitive: boolean;
  width: "FULL" | "HALF" | "THIRD";
  review_status?: "NEEDS_REVIEW" | "REVIEWED";
  help_text?: string;
  reference_source?: string;
  options?: Array<{ value: string; label: string }>;
  children?: FormField[];
  formula?: { op: FormulaOperation; args: FormulaArg[] };
  validation?: {
    min?: number;
    max?: number;
    min_length?: number;
    max_length?: number;
    pattern?: string;
    scale?: number;
    rounding?: "HALF_UP" | "HALF_EVEN" | "DOWN" | "UP";
  };
};
type FormSection = {
  id: string;
  title: string;
  description?: string;
  columns: 1 | 2 | 3;
  fields: FormField[];
};
type FormDefinitionJson = { version: 1; sections: FormSection[] };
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

const fieldTypes: Array<{ value: FieldType; label: string }> = [
  ["TEXT", "Văn bản"],
  ["LONG_TEXT", "Văn bản dài"],
  ["NUMBER", "Số"],
  ["MONEY", "Tiền tệ"],
  ["DATE", "Ngày"],
  ["DATETIME", "Ngày giờ"],
  ["BOOLEAN", "Có / Không"],
  ["CHOICE", "Lựa chọn"],
  ["MULTI_CHOICE", "Nhiều lựa chọn"],
  ["USER", "Người dùng"],
  ["DEPARTMENT", "Phòng ban"],
  ["POSITION", "Chức danh"],
  ["REFERENCE", "Dữ liệu tham chiếu"],
  ["FILE", "Tệp đính kèm"],
  ["ARRAY", "Bảng lặp"],
  ["COMPUTED", "Giá trị tính toán"],
  ["SYSTEM", "Dữ liệu hệ thống"],
].map(([value, label]) => ({ value: value as FieldType, label }));

const componentGroups: Array<{ title: string; items: Array<{ type: FieldType; label: string; description: string; icon: typeof Type }> }> = [
  { title: "Cơ bản", items: [
    { type: "TEXT", label: "Câu trả lời ngắn", description: "Tên, mã hoặc thông tin ngắn", icon: Type },
    { type: "LONG_TEXT", label: "Nội dung dài", description: "Diễn giải, lý do hoặc ghi chú", icon: FileText },
    { type: "NUMBER", label: "Số lượng", description: "Số lượng hoặc giá trị đo lường", icon: Hash },
    { type: "MONEY", label: "Số tiền", description: "Đơn giá và giá trị thanh toán", icon: CircleDollarSign },
    { type: "DATE", label: "Ngày", description: "Ngày đề nghị hoặc ngày hạch toán", icon: CalendarDays },
    { type: "CHOICE", label: "Danh sách lựa chọn", description: "Chọn một giá trị trong danh sách", icon: ListChecks },
    { type: "MULTI_CHOICE", label: "Nhiều lựa chọn", description: "Chọn nhiều giá trị cùng lúc", icon: ListChecks },
    { type: "BOOLEAN", label: "Có / Không", description: "Xác nhận hoặc bật một tùy chọn", icon: CheckCircle2 },
  ] },
  { title: "Danh mục & tổ chức", items: [
    { type: "REFERENCE", label: "Dữ liệu tham chiếu", description: "Danh mục ERP: nhà cung cấp, mã hàng…", icon: FileCode2 },
    { type: "USER", label: "Người dùng", description: "Chọn người trong workspace", icon: Users },
    { type: "DEPARTMENT", label: "Phòng ban", description: "Chọn phòng ban trong workspace", icon: Users },
    { type: "POSITION", label: "Chức danh", description: "Chọn chức danh trong workspace", icon: Users },
  ] },
  { title: "Chuyên dụng", items: [
    { type: "ARRAY", label: "Bảng nhiều dòng", description: "Chi tiết chi phí hoặc danh sách hàng", icon: Table2 },
    { type: "COMPUTED", label: "Giá trị tự tính", description: "Tổng tiền và công thức từ trường khác", icon: Braces },
  ] },
];
const searchComponentText = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/đ/g, "d");

const emptyDefinition = (): FormDefinitionJson => ({
  version: 1,
  sections: [
    { id: "general", title: "Thông tin chung", columns: 2, fields: [] },
  ],
});
const emptyField = (): FormField => ({
  key: "",
  label: "",
  type: "TEXT",
  required: false,
  read_only: false,
  sensitive: false,
  width: "FULL",
});
const machineSegment = (label: string) =>
  label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);

const parseChoiceOptions = (source: string) =>
  source
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [value, ...label] = line.split("|");
      return {
        value: value.trim(),
        label: (label.join("|") || value).trim(),
      };
    });

const validationPatterns = {
  NONE: "",
  EMAIL: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$",
  PHONE: "^0[0-9]{9}$",
  TAX_CODE: "^[0-9]{10}(-[0-9]{3})?$",
  DIGITS: "^[0-9]+$",
} as const;

function DesignerFieldPreview({ field }: { field: FormField }) {
  if (field.type === "ARRAY")
    return (
      <div className="overflow-hidden rounded-lg border border-slate-200">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left">
            <thead className="bg-slate-50">
              <tr>
                {(field.children ?? []).slice(0, 6).map((child) => (
                  <th
                    key={child.key}
                    className="border-b border-r border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 last:border-r-0"
                  >
                    {child.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {(field.children ?? []).slice(0, 6).map((child) => (
                  <td
                    key={child.key}
                    className="border-r border-slate-200 px-3 py-3 text-xs text-slate-400 last:border-r-0"
                  >
                    {child.type === "MONEY"
                      ? "0"
                      : child.type === "DATE"
                        ? "dd/mm/yyyy"
                        : "Dữ liệu"}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-200 bg-white px-3 py-2 text-center text-xs font-medium text-blue-700">
          + Thêm dòng mới
        </div>
      </div>
    );
  if (field.type === "LONG_TEXT")
    return (
      <Textarea disabled rows={2} placeholder="Người dùng nhập nội dung" />
    );
  if (field.type === "BOOLEAN")
    return (
      <div className="flex h-10 items-center justify-between rounded-lg border border-slate-200 px-3">
        <span className="text-sm text-slate-500">Có / Không</span>
        <Switch disabled />
      </div>
    );
  if (["CHOICE", "MULTI_CHOICE", "REFERENCE"].includes(field.type))
    return (
      <Select disabled>
        <SelectTrigger>
          <SelectValue placeholder="Chọn một giá trị" />
        </SelectTrigger>
      </Select>
    );
  if (["COMPUTED", "SYSTEM"].includes(field.type))
    return (
      <div className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
        Giá trị được hệ thống tự tính
      </div>
    );
  return (
    <Input
      disabled
      className={["MONEY", "NUMBER"].includes(field.type) ? "text-right" : ""}
      placeholder={
        field.type === "DATE"
          ? "Chọn ngày"
          : field.type === "MONEY"
            ? "0 VNĐ"
            : "Người dùng nhập dữ liệu"
      }
    />
  );
}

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

function ArrayColumnsEditor({
  parentKey,
  columns,
  setColumns,
  readOnly,
}: {
  parentKey: string;
  columns: FormField[];
  setColumns: (updater: (current: FormField[]) => FormField[]) => void;
  readOnly: boolean;
}) {
  const updateColumn = (index: number, patch: Partial<FormField>) =>
    setColumns((current) =>
      current.map((column, columnIndex) =>
        columnIndex === index ? { ...column, ...patch } : column,
      ),
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Các cột trong bảng
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Đặt tên, kiểu dữ liệu, giới hạn ký tự và thứ tự hiển thị của từng
            cột. Mã kỹ thuật được tự tạo và nằm trong phần Nâng cao.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={readOnly}
          onClick={() =>
            setColumns((current) => [
              ...current,
              {
                key: `${parentKey.trim() || "table"}[].column_${current.length + 1}`,
                label: `Cột ${current.length + 1}`,
                type: "TEXT",
                required: false,
                read_only: false,
                sensitive: false,
                review_status: "REVIEWED",
                width: "FULL",
              },
            ])
          }
        >
          <Plus className="mr-2 h-4 w-4" />
          Thêm cột
        </Button>
      </div>

      {columns.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
          Chưa có cột. Bấm “Thêm cột” để bắt đầu thiết kế bảng.
        </div>
      ) : (
        <div className="space-y-4">
          {columns.map((column, index) => {
            const supportsLength = ["TEXT", "LONG_TEXT"].includes(column.type);
            return (
              <div
                key={`${column.key}-${index}`}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="mb-4 flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <Badge variant="outline">Cột {index + 1}</Badge>
                    <span className="truncate text-sm font-semibold text-slate-800">
                      {column.label || "Chưa đặt tên"}
                    </span>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Đưa ${column.label} lên`}
                      disabled={readOnly || index === 0}
                      onClick={() =>
                        setColumns((current) => {
                          const next = [...current];
                          [next[index - 1], next[index]] = [
                            next[index],
                            next[index - 1],
                          ];
                          return next;
                        })
                      }
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Đưa ${column.label} xuống`}
                      disabled={readOnly || index === columns.length - 1}
                      onClick={() =>
                        setColumns((current) => {
                          const next = [...current];
                          [next[index], next[index + 1]] = [
                            next[index + 1],
                            next[index],
                          ];
                          return next;
                        })
                      }
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="text-red-600"
                      aria-label={`Xóa cột ${column.label}`}
                      disabled={readOnly}
                      onClick={() =>
                        setColumns((current) =>
                          current.filter(
                            (_, columnIndex) => columnIndex !== index,
                          ),
                        )
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(240px,1fr)_220px_180px_160px]">
                  <div className="space-y-2">
                    <Label htmlFor={`column-label-${index}`}>Tên cột</Label>
                    <Input
                      id={`column-label-${index}`}
                      maxLength={120}
                      value={column.label}
                      disabled={readOnly}
                      onChange={(event) =>
                        updateColumn(index, { label: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Kiểu dữ liệu</Label>
                    <Select
                      value={column.type}
                      disabled={readOnly}
                      onValueChange={(type: FieldType) =>
                        updateColumn(index, {
                          type,
                          validation: ["TEXT", "LONG_TEXT"].includes(type)
                            ? column.validation
                            : {
                                ...column.validation,
                                min_length: undefined,
                                max_length: undefined,
                              },
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {fieldTypes
                          .filter((type) => type.value !== "ARRAY")
                          .map((type) => (
                            <SelectItem key={type.value} value={type.value}>
                              {type.label}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`column-max-${index}`}>Tối đa ký tự</Label>
                    <Input
                      id={`column-max-${index}`}
                      type="number"
                      min={1}
                      placeholder="Không giới hạn"
                      disabled={readOnly || !supportsLength}
                      value={column.validation?.max_length ?? ""}
                      onChange={(event) =>
                        updateColumn(index, {
                          validation: {
                            ...column.validation,
                            max_length:
                              event.target.value === ""
                                ? undefined
                                : Number(event.target.value),
                          },
                        })
                      }
                    />
                  </div>
                  <div className="flex items-end">
                    <div className="flex h-10 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3">
                      <Label htmlFor={`column-required-${index}`}>
                        Bắt buộc
                      </Label>
                      <Switch
                        id={`column-required-${index}`}
                        checked={column.required}
                        disabled={readOnly}
                        onCheckedChange={(required) =>
                          updateColumn(index, { required })
                        }
                      />
                    </div>
                  </div>
                </div>

                <details className="mt-4 rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-600">
                    Nâng cao · Stable key
                  </summary>
                  <div className="mt-3 max-w-2xl space-y-2">
                    <Label htmlFor={`column-key-${index}`}>Stable key</Label>
                    <Input
                      id={`column-key-${index}`}
                      value={column.key}
                      disabled={readOnly}
                      onChange={(event) =>
                        updateColumn(index, {
                          key: event.target.value.toLowerCase(),
                        })
                      }
                    />
                    <p className="text-xs text-slate-500">
                      Không đổi stable key sau khi đã publish vì DOCX, Condition
                      và ERP Mapping có thể đang sử dụng.
                    </p>
                  </div>
                </details>
              </div>
            );
          })}
        </div>
      )}
    </div>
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
  const [fieldDialog, setFieldDialog] = useState<{
    sectionId: string;
    index: number | null;
    value: FormField;
  } | null>(null);
  const [optionsText, setOptionsText] = useState("");
  const [arrayChildren, setArrayChildren] = useState<FormField[]>([]);
  const [autoFieldKey, setAutoFieldKey] = useState(false);
  const [customPatternMode, setCustomPatternMode] = useState(false);
  const [formulaOperation, setFormulaOperation] =
    useState<FormulaOperation>("ADD");
  const [formulaArgs, setFormulaArgs] = useState<
    Array<{ kind: "FIELD" | "NUMBER" | "TEXT"; value: string }>
  >([
    { kind: "FIELD", value: "" },
    { kind: "FIELD", value: "" },
  ]);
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

  const selectedSection = useMemo(
    () =>
      definition.sections.find((section) => section.id === selectedSectionId) ??
      definition.sections[0],
    [definition, selectedSectionId],
  );
  const componentWords = searchComponentText(componentSearch.trim()).split(/\s+/).filter(Boolean);
  const visibleComponentGroups = componentGroups.map((group) => ({ ...group, items: group.items.filter((item) => componentWords.every((word) => searchComponentText(`${item.label} ${item.description} ${group.title}`).includes(word))) })).filter((group) => group.items.length > 0);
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
          definition_json: source,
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
            definition_json: definition,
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
              definition_json: definition,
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
  const addSection = () => {
    const id = `section_${definition.sections.length + 1}`;
    setDefinition((current) => ({
      ...current,
      sections: [
        ...current.sections,
        {
          id,
          title: `Phần ${current.sections.length + 1}`,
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
    setSelectedSectionId(next[0].id);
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
    setFormulaOperation(value.formula?.op ?? "ADD");
    setFormulaArgs(
      value.formula?.args.map((arg) =>
        "field" in arg
          ? { kind: "FIELD" as const, value: arg.field }
          : typeof arg.value === "number"
            ? { kind: "NUMBER" as const, value: String(arg.value) }
            : { kind: "TEXT" as const, value: String(arg.value ?? "") },
      ) ?? [
        { kind: "FIELD", value: "" },
        { kind: "FIELD", value: "" },
      ],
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
    if (fieldDialog?.sectionId === sectionId && fieldDialog.index === index)
      setFieldDialog({ ...fieldDialog, index: target });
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
    if (fieldDialog?.sectionId === sectionId && fieldDialog.index === index)
      setFieldDialog(null);
    toast.success(`Đã xóa “${removed.label}”`, {
      action: {
        label: "Hoàn tác",
        onClick: () =>
          setDefinition((current) => ({
            ...current,
            sections: current.sections.map((item) => {
              if (item.id !== sectionId) return item;
              const fields = [...item.fields];
              fields.splice(Math.min(index, fields.length), 0, removed);
              return { ...item, fields };
            }),
          })),
      },
      duration: 8000,
    });
  };
  const persistField = () => {
    if (!fieldDialog) return;
    if (!fieldDialog.value.key.trim() || !fieldDialog.value.label.trim())
      return toast.error("Field key và nhãn là bắt buộc");
    const options = optionsText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [value, ...label] = line.split("|");
        return {
          value: value.trim(),
          label: (label.join("|") || value).trim(),
        };
      });
    const children = arrayChildren.map((child) => ({
      ...child,
      key: child.key.trim(),
      label: child.label.trim(),
      review_status: "REVIEWED" as const,
    }));
    if (
      fieldDialog.value.type === "ARRAY" &&
      children.some((child) => !child.key || !child.label)
    )
      return toast.error("Mỗi cột bảng phải có tên cột và stable key");
    const formula = {
      op: formulaOperation,
      args: formulaArgs
        .filter((arg) => arg.value.trim())
        .map((arg) =>
          arg.kind === "FIELD"
            ? { field: arg.value.trim() }
            : arg.kind === "NUMBER"
              ? { value: Number(arg.value) }
              : { value: arg.value },
        ) as FormulaArg[],
    };
    const nextField = {
      ...fieldDialog.value,
      review_status: "REVIEWED" as const,
      ...(["CHOICE", "MULTI_CHOICE"].includes(fieldDialog.value.type)
        ? { options }
        : { options: undefined }),
      ...(fieldDialog.value.type === "ARRAY"
        ? { children }
        : { children: undefined }),
      ...(fieldDialog.value.type === "COMPUTED"
        ? { formula, read_only: true }
        : { formula: undefined }),
    };
    updateSection(fieldDialog.sectionId, {
      fields: definition.sections
        .find((section) => section.id === fieldDialog.sectionId)!
        .fields.map((item, index) =>
          fieldDialog.index === index ? nextField : item,
        ),
    });
    if (fieldDialog.index === null)
      updateSection(fieldDialog.sectionId, {
        fields: [
          ...definition.sections.find(
            (section) => section.id === fieldDialog.sectionId,
          )!.fields,
          nextField,
        ],
      });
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

  if (fieldDialog && ["ARRAY"].includes(fieldDialog.value.type)) {
    const readOnly = !draftVersion;
    return (
      <div className="space-y-5 pb-24">
        <DashboardHeaderPortal
          icon={Braces}
          title={`Thiết kế bảng · ${fieldDialog.value.label || "Bảng mới"}`}
          description={`${documentType.name} · Dynamic Form`}
        />

        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              className="shrink-0"
              onClick={() => setFieldDialog(null)}
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Quay lại
            </Button>
            <div className="hidden min-w-0 border-l border-slate-200 pl-3 sm:block">
              <p className="truncate font-semibold text-slate-900">
                {fieldDialog.value.label || "Bảng mới"}
              </p>
              <p className="text-xs text-slate-500">
                {arrayChildren.length} cột
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              className={
                readOnly
                  ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-100"
                  : "bg-amber-100 text-amber-700 hover:bg-amber-100"
              }
            >
              {readOnly ? "Published · chỉ xem" : "Draft · đang chỉnh sửa"}
            </Badge>
            <Button
              type="button"
              onClick={persistField}
              disabled={readOnly}
              className="hidden sm:inline-flex"
            >
              <Save className="mr-2 h-4 w-4" />
              Áp dụng vào form
            </Button>
          </div>
        </div>

        {readOnly && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
          >
            Version này đã Published nên chỉ có thể xem. Hãy clone release để
            tạo Draft mới trước khi chỉnh sửa bảng.
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Thông tin bảng</CardTitle>
            <CardDescription>
              Tên này hiển thị trên form người dùng. Bảng luôn chiếm toàn hàng
              để đủ chỗ cho các cột.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="array-field-label">Tên hiển thị</Label>
              <Input
                id="array-field-label"
                maxLength={120}
                value={fieldDialog.value.label}
                disabled={readOnly}
                onChange={(event) => {
                  const label = event.target.value;
                  const section = definition.sections.find(
                    (item) => item.id === fieldDialog.sectionId,
                  );
                  const prefix =
                    section?.fields[0]?.key.split(".")[0] || "form";
                  setFieldDialog({
                    ...fieldDialog,
                    value: {
                      ...fieldDialog.value,
                      label,
                      key: autoFieldKey
                        ? `${prefix}.${machineSegment(label) || `field_${(section?.fields.length ?? 0) + 1}`}`
                        : fieldDialog.value.key,
                    },
                  });
                }}
              />
            </div>
            <div className="space-y-2">
              <Label>Độ rộng</Label>
              <Select value="FULL" disabled>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="FULL">Toàn hàng</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <details className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 md:col-span-2">
              <summary className="cursor-pointer text-sm font-semibold text-slate-600">
                Nâng cao · Mã kỹ thuật
              </summary>
              <div className="mt-3 max-w-2xl space-y-2">
                <Label htmlFor="array-field-key">Stable key</Label>
                <Input
                  id="array-field-key"
                  value={fieldDialog.value.key}
                  disabled={readOnly}
                  placeholder="payment.expense_lines"
                  onChange={(event) => {
                    setAutoFieldKey(false);
                    setFieldDialog({
                      ...fieldDialog,
                      value: {
                        ...fieldDialog.value,
                        key: event.target.value.toLowerCase(),
                      },
                    });
                  }}
                />
                <p className="text-xs text-slate-500">
                  Không đổi mã này sau khi đã publish vì DOCX, Condition và ERP
                  Mapping có thể đang sử dụng.
                </p>
              </div>
            </details>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 sm:p-6">
            <ArrayColumnsEditor
              parentKey={fieldDialog.value.key}
              columns={arrayChildren}
              setColumns={setArrayChildren}
              readOnly={readOnly}
            />
          </CardContent>
        </Card>

        <div className="fixed inset-x-3 bottom-32 z-30 rounded-xl border border-slate-200 bg-white p-3 shadow-lg sm:static sm:flex sm:justify-end sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none">
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button
              type="button"
              variant="outline"
              onClick={() => setFieldDialog(null)}
            >
              Hủy
            </Button>
            <Button type="button" onClick={persistField} disabled={readOnly}>
              <Save className="mr-2 h-4 w-4" />
              Áp dụng
            </Button>
          </div>
        </div>
      </div>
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
                    <Card
                      className={`${studioPane === "COMPONENTS" ? "block" : "hidden"} xl:sticky xl:top-0 xl:block`}
                    >
                      <CardHeader className="pb-3">
                        <CardTitle className="text-base">Thành phần</CardTitle>
                        <CardDescription>
                          Bấm để thêm vào phần đang chọn.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-5">
                        <div className="space-y-2">
                          <Label htmlFor="component-search">Tìm thành phần</Label>
                          <div className="relative">
                            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
                            <Input id="component-search" className="pl-9" placeholder="Tên, tiền, nhà cung cấp…" value={componentSearch} onChange={(event) => setComponentSearch(event.target.value)} />
                          </div>
                          {componentSearch && <Button type="button" variant="ghost" size="sm" onClick={() => setComponentSearch("")}>Xóa tìm kiếm</Button>}
                        </div>
                        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800" role="status">
                          <span className="block font-semibold">Thêm vào phần</span>
                          <Select value={selectedSection?.id ?? ""} onValueChange={(id) => { setSelectedSectionId(id); setFieldDialog(null); }}>
                            <SelectTrigger className="mt-2 bg-white text-slate-900" aria-label="Phần nhận thành phần"><SelectValue placeholder="Chọn phần" /></SelectTrigger>
                            <SelectContent>{definition.sections.map((section) => <SelectItem key={section.id} value={section.id}>{section.title}</SelectItem>)}</SelectContent>
                          </Select>
                          {!draftVersion && <span className="mt-2 block">Tạo bản nháp Form để thêm thành phần.</span>}
                        </div>
                        {visibleComponentGroups.map((group) => (
                          <div key={group.title} className="space-y-2">
                            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{group.title}</p>
                            {group.items.map(({ type, label, description, icon: Icon }) => (
                              <Button key={type} type="button" variant="outline" disabled={!draftVersion || !selectedSection} onClick={() => startNewField(type, label)} aria-label={`Thêm ${label}`} className="h-auto min-h-14 w-full justify-start whitespace-normal px-3 py-3 text-left hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800">
                                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{label}</span><span className="mt-1 block text-xs font-normal leading-5 text-slate-500">{description}</span></span>
                                <Plus className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                              </Button>
                            ))}
                          </div>
                        ))}
                        {!visibleComponentGroups.length && <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500" role="status">Không tìm thấy thành phần phù hợp. Thử “số tiền”, “phòng ban” hoặc xóa tìm kiếm.</div>}
                        <div className="border-t border-slate-200 pt-4">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                            Các phần
                          </p>
                          <div className="space-y-2">
                            {definition.sections.map((section) => (
                              <button
                                key={section.id}
                                type="button"
                                onClick={() => {
                                  setSelectedSectionId(section.id);
                                  setFieldDialog(null);
                                  setStudioPane("FORM");
                                }}
                                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm ${section.id === selectedSection?.id ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
                              >
                                <span className="truncate">
                                  {section.title}
                                </span>
                                <Badge variant="outline">
                                  {section.fields.length}
                                </Badge>
                              </button>
                            ))}
                            <Button
                              type="button"
                              variant="outline"
                              className="w-full"
                              disabled={!draftVersion}
                              onClick={addSection}
                            >
                              <Plus className="mr-2 h-4 w-4" />
                              Thêm phần
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    <Card
                      className={`${studioPane === "FORM" ? "block" : "hidden"} min-w-0 xl:block`}
                    >
                      <CardHeader className="border-b border-slate-200 py-3">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <CardTitle className="text-base">
                              Phiếu đang thiết kế
                            </CardTitle>
                            <CardDescription>
                              Chọn trực tiếp nội dung trên phiếu để chỉnh sửa.
                            </CardDescription>
                          </div>
                          <Badge variant="outline">
                            {definition.sections.length} phần
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="bg-slate-100 p-3 sm:p-5">
                        <div className="mx-auto min-h-[760px] max-w-3xl overflow-hidden border border-slate-200 bg-white px-4 py-7 shadow-sm sm:px-7 sm:py-9">
                          <div className="mb-8 text-center">
                            <h1 className="text-xl font-bold uppercase tracking-tight text-slate-950 sm:text-2xl">
                              {documentType.name}
                            </h1>
                            <p className="mt-1 text-xs text-slate-500">
                              Biểu mẫu điện tử · {documentType.code}
                            </p>
                          </div>

                          <div className="space-y-8">
                            {definition.sections.map((section) => {
                              const sectionSelected =
                                section.id === selectedSection?.id;
                              return (
                                <section
                                  key={section.id}
                                  className="min-w-0 space-y-4"
                                >
                                  <div
                                    className={`group flex items-start gap-2 border-b pb-2 ${sectionSelected ? "border-blue-300" : "border-slate-200"}`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <Input
                                        value={section.title}
                                        disabled={!draftVersion}
                                        onFocus={() =>
                                          setSelectedSectionId(section.id)
                                        }
                                        onChange={(event) =>
                                          updateSection(section.id, {
                                            title: event.target.value,
                                          })
                                        }
                                        aria-label={`Tên phần ${section.title}`}
                                        className="h-auto border-0 px-0 py-0 text-base font-bold uppercase text-blue-700 shadow-none focus-visible:ring-0"
                                      />
                                      {(section.description ||
                                        sectionSelected) && (
                                        <Input
                                          value={section.description ?? ""}
                                          disabled={!draftVersion}
                                          onFocus={() =>
                                            setSelectedSectionId(section.id)
                                          }
                                          onChange={(event) =>
                                            updateSection(section.id, {
                                              description: event.target.value,
                                            })
                                          }
                                          placeholder="Mô tả ngắn cho phần này"
                                          aria-label={`Mô tả phần ${section.title}`}
                                          className="mt-1 h-7 border-0 px-0 text-xs text-slate-500 shadow-none focus-visible:ring-0"
                                        />
                                      )}
                                    </div>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      disabled={!draftVersion}
                                      aria-label={`Xóa phần ${section.title}`}
                                      onClick={() => removeSection(section.id)}
                                      className="h-8 w-8 opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </div>

                                  {section.fields.length === 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedSectionId(section.id);
                                        setStudioPane("COMPONENTS");
                                      }}
                                      className="w-full rounded-lg border border-dashed border-slate-300 px-4 py-8 text-sm text-slate-500 hover:border-blue-300 hover:bg-blue-50"
                                    >
                                      + Thêm nội dung vào phần này
                                    </button>
                                  ) : (
                                    <div className="grid min-w-0 gap-x-4 gap-y-3 sm:grid-cols-2">
                                      {section.fields.map((field, index) => {
                                        const selected =
                                          fieldDialog?.sectionId ===
                                            section.id &&
                                          fieldDialog.index === index;
                                        const displayField = selected
                                          ? fieldDialog.value
                                          : field;
                                        const fullWidth =
                                          displayField.width === "FULL" ||
                                          ["ARRAY", "LONG_TEXT"].includes(
                                            displayField.type,
                                          );
                                        return (
                                          <div
                                            key={`${field.key}-${index}`}
                                            role="button"
                                            tabIndex={0}
                                            aria-label={`Cấu hình ${field.label}`}
                                            onClick={() => {
                                              setSelectedSectionId(section.id);
                                              openField(
                                                section.id,
                                                index,
                                                field,
                                              );
                                              setStudioPane("PROPERTIES");
                                            }}
                                            onKeyDown={(event) => {
                                              if (
                                                event.key !== "Enter" &&
                                                event.key !== " "
                                              )
                                                return;
                                              event.preventDefault();
                                              setSelectedSectionId(section.id);
                                              openField(
                                                section.id,
                                                index,
                                                field,
                                              );
                                              setStudioPane("PROPERTIES");
                                            }}
                                            className={`${fullWidth ? "sm:col-span-2" : ""} group relative min-w-0 rounded-lg border p-3 outline-none transition ${selected ? "border-blue-500 bg-blue-50/30 ring-2 ring-blue-500" : "border-transparent hover:border-slate-300"}`}
                                          >
                                            <div className="mb-2 flex min-w-0 items-center gap-2 pr-20">
                                              <Label className="truncate text-sm font-semibold text-slate-900">
                                                {displayField.label ||
                                                  "Chưa đặt tên"}
                                                {displayField.required
                                                  ? " *"
                                                  : ""}
                                              </Label>
                                            </div>
                                            <div
                                              className={`absolute right-1 top-1 z-10 flex rounded-lg border border-slate-200 bg-white shadow-sm ${selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
                                            >
                                              <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-8 w-8"
                                                aria-label={`Đưa ${field.label} lên`}
                                                disabled={
                                                  !draftVersion || index === 0
                                                }
                                                onClick={(event) => {
                                                  event.stopPropagation();
                                                  moveField(
                                                    section.id,
                                                    index,
                                                    -1,
                                                  );
                                                }}
                                              >
                                                <ArrowUp className="h-3.5 w-3.5" />
                                              </Button>
                                              <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-8 w-8"
                                                aria-label={`Sao chép ${field.label}`}
                                                disabled={!draftVersion}
                                                onClick={(event) => {
                                                  event.stopPropagation();
                                                  duplicateField(
                                                    section.id,
                                                    index,
                                                  );
                                                }}
                                              >
                                                <Copy className="h-3.5 w-3.5" />
                                              </Button>
                                              <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-8 w-8"
                                                aria-label={`Đưa ${field.label} xuống`}
                                                disabled={
                                                  !draftVersion ||
                                                  index ===
                                                    section.fields.length - 1
                                                }
                                                onClick={(event) => {
                                                  event.stopPropagation();
                                                  moveField(
                                                    section.id,
                                                    index,
                                                    1,
                                                  );
                                                }}
                                              >
                                                <ArrowDown className="h-3.5 w-3.5" />
                                              </Button>
                                              <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-8 w-8 text-red-600"
                                                aria-label={`Xóa ${field.label}`}
                                                disabled={!draftVersion}
                                                onClick={(event) => {
                                                  event.stopPropagation();
                                                  deleteField(
                                                    section.id,
                                                    index,
                                                  );
                                                }}
                                              >
                                                <Trash2 className="h-3.5 w-3.5" />
                                              </Button>
                                            </div>
                                            <div className="pointer-events-none">
                                              <DesignerFieldPreview
                                                field={displayField}
                                              />
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {fieldDialog?.sectionId === section.id &&
                                    fieldDialog.index === null &&
                                    fieldDialog.value.type !== "ARRAY" && (
                                      <div className="rounded-lg border border-blue-500 bg-blue-50/30 p-3 ring-2 ring-blue-500">
                                        <Label className="mb-2 block font-semibold text-slate-900">
                                          {fieldDialog.value.label ||
                                            "Field mới"}
                                          {fieldDialog.value.required
                                            ? " *"
                                            : ""}
                                        </Label>
                                        <div className="pointer-events-none">
                                          <DesignerFieldPreview
                                            field={fieldDialog.value}
                                          />
                                        </div>
                                      </div>
                                    )}
                                  {section.fields.length > 0 && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      className="w-full border-dashed"
                                      disabled={!draftVersion}
                                      onClick={() => {
                                        setSelectedSectionId(section.id);
                                        setStudioPane("COMPONENTS");
                                      }}
                                    >
                                      <Plus className="mr-2 h-4 w-4" />
                                      Thêm nội dung vào phần này
                                    </Button>
                                  )}
                                </section>
                              );
                            })}
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    <Card
                      className={`${studioPane === "PROPERTIES" ? "block" : "hidden"} xl:sticky xl:top-0 xl:block`}
                    >
                      <CardHeader className="pb-3">
                        <CardTitle className="text-base">Cấu hình</CardTitle>
                        <CardDescription>
                          {fieldDialog
                            ? `Đang chỉnh “${fieldDialog.value.label}”. Thay đổi được áp dụng ngay.`
                            : "Chọn một trường trên form hoặc thêm thành phần để bắt đầu."}
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        {!fieldDialog ? (
                          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                            Chưa chọn trường. Chọn nội dung trên phiếu để sửa tên, bố cục và kiểm tra dữ liệu.
                          </div>
                        ) : (
                          <div className="space-y-5">
                            <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                              {[
                                ["GENERAL", "Chung"],
                                ["VALIDATION", "Kiểm tra"],
                                ["ADVANCED", "Nâng cao"],
                              ].map(([value, label]) => (
                                <Button
                                  key={value}
                                  type="button"
                                  size="sm"
                                  variant={
                                    propertyTab === value ? "default" : "ghost"
                                  }
                                  onClick={() =>
                                    setPropertyTab(value as typeof propertyTab)
                                  }
                                >
                                  {label}
                                </Button>
                              ))}
                            </div>
                            <div
                              className={
                                propertyTab === "GENERAL"
                                  ? "space-y-2"
                                  : "hidden"
                              }
                            >
                              <Label htmlFor="studio-field-label">
                                Tên hiển thị
                              </Label>
                              <Input
                                id="studio-field-label"
                                maxLength={120}
                                value={fieldDialog.value.label}
                                disabled={!draftVersion}
                                onChange={(event) => {
                                  const label = event.target.value;
                                  const prefix =
                                    selectedSection?.fields[0]?.key.split(
                                      ".",
                                    )[0] || "form";
                                  updateFieldDraft({
                                    label,
                                    key: autoFieldKey
                                      ? availableFieldKey(`${prefix}.${machineSegment(label) || `field_${(selectedSection?.fields.length ?? 0) + 1}`}`, fieldDialog.sectionId, fieldDialog.index)
                                      : fieldDialog.value.key,
                                  });
                                }}
                              />
                            </div>
                            <div
                              className={
                                propertyTab === "GENERAL"
                                  ? "space-y-2"
                                  : "hidden"
                              }
                            >
                              <Label>Loại dữ liệu</Label>
                              <Select
                                value={fieldDialog.value.type}
                                disabled={!draftVersion}
                                onValueChange={(type: FieldType) =>
                                  updateFieldDraft({
                                    type,
                                    width:
                                      type === "ARRAY" || type === "LONG_TEXT"
                                        ? "FULL"
                                        : fieldDialog.value.width,
                                  })
                                }
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {fieldTypes.map((type) => (
                                    <SelectItem
                                      key={type.value}
                                      value={type.value}
                                    >
                                      {type.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            {fieldDialog.value.type === "ARRAY" ? (
                              <Button
                                type="button"
                                variant="outline"
                                className={
                                  propertyTab === "GENERAL"
                                    ? "w-full"
                                    : "hidden"
                                }
                                onClick={() => setStudioPane("FORM")}
                              >
                                <Table2 className="mr-2 h-4 w-4" />
                                Mở màn thiết kế bảng
                              </Button>
                            ) : (
                              <>
                                {["TEXT", "LONG_TEXT"].includes(
                                  fieldDialog.value.type,
                                ) && (
                                  <div
                                    className={
                                      propertyTab === "VALIDATION"
                                        ? "space-y-2"
                                        : "hidden"
                                    }
                                  >
                                    <Label htmlFor="studio-max-length">
                                      Số ký tự tối đa
                                    </Label>
                                    <Input
                                      id="studio-max-length"
                                      type="number"
                                      min={1}
                                      placeholder="Không giới hạn"
                                      value={
                                        fieldDialog.value.validation
                                          ?.max_length ?? ""
                                      }
                                      disabled={!draftVersion}
                                      onChange={(event) =>
                                        updateFieldDraft({
                                          validation: {
                                            ...fieldDialog.value.validation,
                                            max_length:
                                              event.target.value === ""
                                                ? undefined
                                                : Number(event.target.value),
                                          },
                                        })
                                      }
                                    />
                                  </div>
                                )}
                                {["NUMBER", "MONEY"].includes(
                                  fieldDialog.value.type,
                                ) && (
                                  <div
                                    className={
                                      propertyTab === "VALIDATION"
                                        ? "grid grid-cols-2 gap-3"
                                        : "hidden"
                                    }
                                  >
                                    <div className="space-y-2">
                                      <Label>Nhỏ nhất</Label>
                                      <Input
                                        type="number"
                                        value={
                                          fieldDialog.value.validation?.min ??
                                          ""
                                        }
                                        disabled={!draftVersion}
                                        onChange={(event) =>
                                          updateFieldDraft({
                                            validation: {
                                              ...fieldDialog.value.validation,
                                              min:
                                                event.target.value === ""
                                                  ? undefined
                                                  : Number(event.target.value),
                                            },
                                          })
                                        }
                                      />
                                    </div>
                                    <div className="space-y-2">
                                      <Label>Lớn nhất</Label>
                                      <Input
                                        type="number"
                                        value={
                                          fieldDialog.value.validation?.max ??
                                          ""
                                        }
                                        disabled={!draftVersion}
                                        onChange={(event) =>
                                          updateFieldDraft({
                                            validation: {
                                              ...fieldDialog.value.validation,
                                              max:
                                                event.target.value === ""
                                                  ? undefined
                                                  : Number(event.target.value),
                                            },
                                          })
                                        }
                                      />
                                    </div>
                                  </div>
                                )}
                                {fieldDialog.value.type === "CHOICE" && (
                                  <div
                                    className={
                                      propertyTab === "GENERAL"
                                        ? "space-y-2"
                                        : "hidden"
                                    }
                                  >
                                    <Label htmlFor="studio-options">
                                      Các lựa chọn
                                    </Label>
                                    <Textarea
                                      id="studio-options"
                                      value={optionsText}
                                      disabled={!draftVersion}
                                      onChange={(event) => {
                                        const source = event.target.value;
                                        setOptionsText(source);
                                        updateFieldDraft({
                                          options: parseChoiceOptions(source),
                                        });
                                      }}
                                      placeholder={
                                        "Trong nước|Trong nước\nNước ngoài|Nước ngoài"
                                      }
                                    />
                                    <p className="text-xs text-slate-500">
                                      Mỗi lựa chọn một dòng.
                                    </p>
                                  </div>
                                )}
                                <div
                                  className={`${propertyTab === "GENERAL" ? "flex" : "hidden"} items-center justify-between rounded-lg border border-slate-200 px-3 py-3`}
                                >
                                  <Label htmlFor="studio-required">
                                    Bắt buộc
                                  </Label>
                                  <Switch
                                    id="studio-required"
                                    checked={fieldDialog.value.required}
                                    disabled={!draftVersion}
                                    onCheckedChange={(required) =>
                                      updateFieldDraft({ required })
                                    }
                                  />
                                </div>
                              </>
                            )}
                            <details
                              open
                              className={
                                propertyTab === "ADVANCED" ||
                                propertyTab === "VALIDATION"
                                  ? "rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                                  : "hidden"
                              }
                            >
                              <summary className="cursor-pointer text-sm font-semibold text-slate-600">
                                {propertyTab === "ADVANCED"
                                  ? "Thiết lập kỹ thuật"
                                  : "Định dạng dữ liệu"}
                              </summary>
                              <div className="mt-4 space-y-4">
                                <div
                                  className={
                                    propertyTab === "ADVANCED"
                                      ? "space-y-2"
                                      : "hidden"
                                  }
                                >
                                  <Label>Mã kỹ thuật</Label>
                                  <Input
                                    value={fieldDialog.value.key}
                                    disabled={!draftVersion}
                                    onChange={(event) => {
                                      setAutoFieldKey(false);
                                      updateFieldDraft({
                                        key: event.target.value.toLowerCase(),
                                      });
                                    }}
                                  />
                                </div>
                                {["TEXT", "LONG_TEXT"].includes(
                                  fieldDialog.value.type,
                                ) && (
                                  <div
                                    className={
                                      propertyTab === "VALIDATION"
                                        ? "space-y-2"
                                        : "hidden"
                                    }
                                  >
                                    <Label>Định dạng dữ liệu</Label>
                                    <Select
                                      value={
                                        customPatternMode
                                          ? "CUSTOM"
                                          : (Object.entries(
                                              validationPatterns,
                                            ).find(
                                              ([, pattern]) =>
                                                pattern ===
                                                (fieldDialog.value.validation
                                                  ?.pattern ?? ""),
                                            )?.[0] ?? "NONE")
                                      }
                                      disabled={!draftVersion}
                                      onValueChange={(preset) => {
                                        setCustomPatternMode(
                                          preset === "CUSTOM",
                                        );
                                        updateFieldDraft({
                                          validation: {
                                            ...fieldDialog.value.validation,
                                            pattern:
                                              preset === "CUSTOM"
                                                ? fieldDialog.value.validation
                                                    ?.pattern
                                                : validationPatterns[
                                                    preset as keyof typeof validationPatterns
                                                  ] || undefined,
                                          },
                                        });
                                      }}
                                    >
                                      <SelectTrigger>
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="NONE">
                                          Không giới hạn
                                        </SelectItem>
                                        <SelectItem value="EMAIL">
                                          Email
                                        </SelectItem>
                                        <SelectItem value="PHONE">
                                          Số điện thoại
                                        </SelectItem>
                                        <SelectItem value="TAX_CODE">
                                          Mã số thuế
                                        </SelectItem>
                                        <SelectItem value="DIGITS">
                                          Chỉ gồm chữ số
                                        </SelectItem>
                                        <SelectItem value="CUSTOM">
                                          Tùy chỉnh kỹ thuật
                                        </SelectItem>
                                      </SelectContent>
                                    </Select>
                                    {customPatternMode && (
                                      <div className="space-y-2 pt-2">
                                        <Label htmlFor="studio-custom-pattern">
                                          Biểu thức tùy chỉnh
                                        </Label>
                                        <Input
                                          id="studio-custom-pattern"
                                          value={
                                            fieldDialog.value.validation
                                              ?.pattern ?? ""
                                          }
                                          disabled={!draftVersion}
                                          placeholder="Chỉ dành cho người quản trị kỹ thuật"
                                          onChange={(event) =>
                                            updateFieldDraft({
                                              validation: {
                                                ...fieldDialog.value.validation,
                                                pattern:
                                                  event.target.value ||
                                                  undefined,
                                              },
                                            })
                                          }
                                        />
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </details>
                            <p className="border-t border-slate-200 pt-4 text-center text-xs text-slate-500">
                              Thay đổi được áp dụng ngay và tự động lưu.
                            </p>
                            <div className="grid grid-cols-1 gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                  setFieldDialog(null);
                                  setStudioPane("FORM");
                                }}
                              >
                                Đóng cấu hình
                              </Button>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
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

      <Dialog
        open={false}
        onOpenChange={(open) => !open && setFieldDialog(null)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {fieldDialog?.index === null ? "Thêm field" : "Cấu hình field"}
            </DialogTitle>
            <DialogDescription>
              Chọn tên hiển thị và kiểu dữ liệu. Các thiết lập kỹ thuật được giữ
              trong mục Nâng cao.
            </DialogDescription>
          </DialogHeader>
          {fieldDialog && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="field-label">Tên hiển thị</Label>
                <Input
                  id="field-label"
                  maxLength={120}
                  value={fieldDialog.value.label}
                  onChange={(event) =>
                    setFieldDialog(() => {
                      const label = event.target.value;
                      const section = definition.sections.find(
                        (item) => item.id === fieldDialog.sectionId,
                      );
                      const prefix =
                        section?.fields[0]?.key.split(".")[0] || "form";
                      return {
                        ...fieldDialog,
                        value: {
                          ...fieldDialog.value,
                          label,
                          key: autoFieldKey
                            ? `${prefix}.${machineSegment(label) || `field_${(section?.fields.length ?? 0) + 1}`}`
                            : fieldDialog.value.key,
                        },
                      };
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Kiểu dữ liệu</Label>
                <Select
                  value={fieldDialog.value.type}
                  onValueChange={(value: FieldType) =>
                    setFieldDialog({
                      ...fieldDialog,
                      value: { ...fieldDialog.value, type: value },
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {fieldTypes.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Độ rộng</Label>
                <Select
                  value={fieldDialog.value.width}
                  onValueChange={(value: FormField["width"]) =>
                    setFieldDialog({
                      ...fieldDialog,
                      value: { ...fieldDialog.value, width: value },
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="FULL">Toàn hàng</SelectItem>
                    <SelectItem value="HALF">1/2 hàng</SelectItem>
                    <SelectItem value="THIRD">1/3 hàng</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <details className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 sm:col-span-2">
                <summary className="cursor-pointer text-sm font-semibold text-slate-600">
                  Nâng cao · Mã kỹ thuật
                </summary>
                <div className="mt-3 space-y-2">
                  <Label htmlFor="field-key">Stable key</Label>
                  <Input
                    id="field-key"
                    value={fieldDialog.value.key}
                    placeholder="payment.vendor_code"
                    onChange={(event) => {
                      setAutoFieldKey(false);
                      setFieldDialog({
                        ...fieldDialog,
                        value: {
                          ...fieldDialog.value,
                          key: event.target.value.toLowerCase(),
                        },
                      });
                    }}
                  />
                  <p className="text-xs text-slate-500">
                    Không đổi mã này sau khi đã publish vì DOCX, Condition và
                    ERP Mapping có thể đang sử dụng.
                  </p>
                </div>
              </details>
              {fieldDialog.value.type === "REFERENCE" && (
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="reference-source">Reference source</Label>
                  <Input
                    id="reference-source"
                    value={fieldDialog.value.reference_source ?? ""}
                    placeholder="ERP_VENDOR"
                    onChange={(event) =>
                      setFieldDialog({
                        ...fieldDialog,
                        value: {
                          ...fieldDialog.value,
                          reference_source: event.target.value,
                        },
                      })
                    }
                  />
                </div>
              )}
              {["CHOICE", "MULTI_CHOICE"].includes(fieldDialog.value.type) && (
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="choice-options">
                    Lựa chọn — mỗi dòng value|label
                  </Label>
                  <Textarea
                    id="choice-options"
                    value={optionsText}
                    onChange={(event) => setOptionsText(event.target.value)}
                    placeholder={"DOMESTIC|Trong nước\nOVERSEAS|Nước ngoài"}
                  />
                </div>
              )}
              {fieldDialog.value.type === "ARRAY" && (
                <div className="space-y-3 sm:col-span-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <Label>Các cột trong bảng</Label>
                      <p className="mt-1 text-xs text-slate-500">
                        Kéo thứ tự bằng nút lên/xuống. Stable key nằm trong phần
                        Nâng cao và được tự tạo cho cột mới.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const parentKey =
                          fieldDialog.value.key.trim() || "table";
                        setArrayChildren((current) => [
                          ...current,
                          {
                            key: `${parentKey}[].column_${current.length + 1}`,
                            label: `Cột ${current.length + 1}`,
                            type: "TEXT",
                            required: false,
                            read_only: false,
                            sensitive: false,
                            review_status: "REVIEWED",
                          } as FormField,
                        ]);
                      }}
                    >
                      <Plus className="mr-2 h-4 w-4" />
                      Thêm cột
                    </Button>
                  </div>
                  {arrayChildren.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                      Chưa có cột. Bấm “Thêm cột” để bắt đầu.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {arrayChildren.map((child, index) => {
                        const supportsLength = ["TEXT", "LONG_TEXT"].includes(
                          child.type,
                        );
                        return (
                          <div
                            key={`${child.key}-${index}`}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                          >
                            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_140px_auto] sm:items-end">
                              <div className="space-y-2">
                                <Label htmlFor={`column-label-${index}`}>
                                  Tên cột
                                </Label>
                                <Input
                                  id={`column-label-${index}`}
                                  maxLength={120}
                                  value={child.label}
                                  onChange={(event) =>
                                    setArrayChildren((current) =>
                                      current.map((item, itemIndex) =>
                                        itemIndex === index
                                          ? {
                                              ...item,
                                              label: event.target.value,
                                            }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </div>
                              <div className="space-y-2">
                                <Label>Kiểu dữ liệu</Label>
                                <Select
                                  value={child.type}
                                  onValueChange={(type: FieldType) =>
                                    setArrayChildren((current) =>
                                      current.map((item, itemIndex) =>
                                        itemIndex === index
                                          ? {
                                              ...item,
                                              type,
                                              validation: [
                                                "TEXT",
                                                "LONG_TEXT",
                                              ].includes(type)
                                                ? item.validation
                                                : {
                                                    ...item.validation,
                                                    min_length: undefined,
                                                    max_length: undefined,
                                                  },
                                            }
                                          : item,
                                      ),
                                    )
                                  }
                                >
                                  <SelectTrigger>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {fieldTypes
                                      .filter((type) => type.value !== "ARRAY")
                                      .map((type) => (
                                        <SelectItem
                                          key={type.value}
                                          value={type.value}
                                        >
                                          {type.label}
                                        </SelectItem>
                                      ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-2">
                                <Label htmlFor={`column-max-${index}`}>
                                  Tối đa ký tự
                                </Label>
                                <Input
                                  id={`column-max-${index}`}
                                  type="number"
                                  min={1}
                                  placeholder="Không giới hạn"
                                  disabled={!supportsLength}
                                  value={child.validation?.max_length ?? ""}
                                  onChange={(event) =>
                                    setArrayChildren((current) =>
                                      current.map((item, itemIndex) =>
                                        itemIndex === index
                                          ? {
                                              ...item,
                                              validation: {
                                                ...item.validation,
                                                max_length:
                                                  event.target.value === ""
                                                    ? undefined
                                                    : Number(
                                                        event.target.value,
                                                      ),
                                              },
                                            }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </div>
                              <div className="flex gap-1">
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label={`Đưa ${child.label} lên`}
                                  disabled={index === 0}
                                  onClick={() =>
                                    setArrayChildren((current) => {
                                      const next = [...current];
                                      [next[index - 1], next[index]] = [
                                        next[index],
                                        next[index - 1],
                                      ];
                                      return next;
                                    })
                                  }
                                >
                                  <ArrowUp className="h-4 w-4" />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label={`Đưa ${child.label} xuống`}
                                  disabled={index === arrayChildren.length - 1}
                                  onClick={() =>
                                    setArrayChildren((current) => {
                                      const next = [...current];
                                      [next[index], next[index + 1]] = [
                                        next[index + 1],
                                        next[index],
                                      ];
                                      return next;
                                    })
                                  }
                                >
                                  <ArrowDown className="h-4 w-4" />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="text-red-600"
                                  aria-label={`Xóa cột ${child.label}`}
                                  onClick={() =>
                                    setArrayChildren((current) =>
                                      current.filter(
                                        (_, itemIndex) => itemIndex !== index,
                                      ),
                                    )
                                  }
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>
                            <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                              <Label htmlFor={`column-required-${index}`}>
                                Bắt buộc nhập
                              </Label>
                              <Switch
                                id={`column-required-${index}`}
                                checked={child.required}
                                onCheckedChange={(required) =>
                                  setArrayChildren((current) =>
                                    current.map((item, itemIndex) =>
                                      itemIndex === index
                                        ? { ...item, required }
                                        : item,
                                    ),
                                  )
                                }
                              />
                            </div>
                            <details className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
                              <summary className="cursor-pointer text-xs font-semibold text-slate-600">
                                Nâng cao · Stable key
                              </summary>
                              <div className="mt-3 space-y-2">
                                <Label htmlFor={`column-key-${index}`}>
                                  Stable key
                                </Label>
                                <Input
                                  id={`column-key-${index}`}
                                  value={child.key}
                                  onChange={(event) =>
                                    setArrayChildren((current) =>
                                      current.map((item, itemIndex) =>
                                        itemIndex === index
                                          ? {
                                              ...item,
                                              key: event.target.value.toLowerCase(),
                                            }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                                <p className="text-xs text-slate-500">
                                  Không đổi stable key sau khi đã publish vì
                                  DOCX, Condition và ERP Mapping đang tham chiếu
                                  key này.
                                </p>
                              </div>
                            </details>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              {fieldDialog.value.type === "COMPUTED" && (
                <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4 sm:col-span-2">
                  <div className="space-y-2">
                    <Label>Phép tính allowlist</Label>
                    <Select
                      value={formulaOperation}
                      onValueChange={(value: FormulaOperation) =>
                        setFormulaOperation(value)
                      }
                    >
                      <SelectTrigger className="bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[
                          "ADD",
                          "SUBTRACT",
                          "MULTIPLY",
                          "DIVIDE",
                          "SUM",
                          "MIN",
                          "MAX",
                          "COUNT",
                          "ROUND",
                          "IF",
                          "AND",
                          "OR",
                          "DATE_DIFF",
                        ].map((operation) => (
                          <SelectItem key={operation} value={operation}>
                            {operation}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {formulaArgs.map((arg, index) => (
                    <div
                      key={index}
                      className="grid gap-2 sm:grid-cols-[140px_1fr_auto]"
                    >
                      <Select
                        value={arg.kind}
                        onValueChange={(kind: "FIELD" | "NUMBER" | "TEXT") =>
                          setFormulaArgs((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, kind } : item,
                            ),
                          )
                        }
                      >
                        <SelectTrigger className="bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="FIELD">Field</SelectItem>
                          <SelectItem value="NUMBER">Hằng số</SelectItem>
                          <SelectItem value="TEXT">Văn bản</SelectItem>
                        </SelectContent>
                      </Select>
                      <Input
                        className="bg-white"
                        value={arg.value}
                        placeholder={
                          arg.kind === "FIELD" ? "payment.amount" : "0"
                        }
                        onChange={(event) =>
                          setFormulaArgs((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, value: event.target.value }
                                : item,
                            ),
                          )
                        }
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Xóa toán hạng ${index + 1}`}
                        onClick={() =>
                          setFormulaArgs((current) =>
                            current.filter(
                              (_, itemIndex) => itemIndex !== index,
                            ),
                          )
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setFormulaArgs((current) => [
                        ...current,
                        { kind: "FIELD", value: "" },
                      ])
                    }
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Thêm toán hạng
                  </Button>
                </div>
              )}
              <div className="space-y-2">
                <Label>Số ký tự tối thiểu</Label>
                <Input
                  type="number"
                  min={0}
                  value={fieldDialog.value.validation?.min_length ?? ""}
                  onChange={(event) =>
                    setFieldDialog({
                      ...fieldDialog,
                      value: {
                        ...fieldDialog.value,
                        validation: {
                          ...fieldDialog.value.validation,
                          min_length:
                            event.target.value === ""
                              ? undefined
                              : Number(event.target.value),
                        },
                      },
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Số ký tự tối đa</Label>
                <Input
                  type="number"
                  min={1}
                  value={fieldDialog.value.validation?.max_length ?? ""}
                  onChange={(event) =>
                    setFieldDialog({
                      ...fieldDialog,
                      value: {
                        ...fieldDialog.value,
                        validation: {
                          ...fieldDialog.value.validation,
                          max_length:
                            event.target.value === ""
                              ? undefined
                              : Number(event.target.value),
                        },
                      },
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Giá trị nhỏ nhất</Label>
                <Input
                  type="number"
                  value={fieldDialog.value.validation?.min ?? ""}
                  onChange={(event) =>
                    setFieldDialog({
                      ...fieldDialog,
                      value: {
                        ...fieldDialog.value,
                        validation: {
                          ...fieldDialog.value.validation,
                          min:
                            event.target.value === ""
                              ? undefined
                              : Number(event.target.value),
                        },
                      },
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Giá trị lớn nhất</Label>
                <Input
                  type="number"
                  value={fieldDialog.value.validation?.max ?? ""}
                  onChange={(event) =>
                    setFieldDialog({
                      ...fieldDialog,
                      value: {
                        ...fieldDialog.value,
                        validation: {
                          ...fieldDialog.value.validation,
                          max:
                            event.target.value === ""
                              ? undefined
                              : Number(event.target.value),
                        },
                      },
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Số chữ số thập phân</Label>
                <Input
                  type="number"
                  min={0}
                  max={12}
                  value={fieldDialog.value.validation?.scale ?? ""}
                  onChange={(event) =>
                    setFieldDialog({
                      ...fieldDialog,
                      value: {
                        ...fieldDialog.value,
                        validation: {
                          ...fieldDialog.value.validation,
                          scale:
                            event.target.value === ""
                              ? undefined
                              : Number(event.target.value),
                        },
                      },
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="field-pattern">Regex validation</Label>
                <Input
                  id="field-pattern"
                  value={fieldDialog.value.validation?.pattern ?? ""}
                  onChange={(event) =>
                    setFieldDialog({
                      ...fieldDialog,
                      value: {
                        ...fieldDialog.value,
                        validation: {
                          ...fieldDialog.value.validation,
                          pattern: event.target.value || undefined,
                        },
                      },
                    })
                  }
                />
              </div>
              <div className="space-y-3 sm:col-span-2">
                {[
                  ["required", "Bắt buộc"],
                  ["read_only", "Chỉ đọc"],
                  ["sensitive", "Dữ liệu nhạy cảm"],
                ].map(([key, label]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <Label>{label}</Label>
                    <Switch
                      checked={Boolean(
                        fieldDialog.value[key as keyof FormField],
                      )}
                      onCheckedChange={(checked) =>
                        setFieldDialog({
                          ...fieldDialog,
                          value: { ...fieldDialog.value, [key]: checked },
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setFieldDialog(null)}>
              Hủy
            </Button>
            <Button onClick={persistField}>Lưu field</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
