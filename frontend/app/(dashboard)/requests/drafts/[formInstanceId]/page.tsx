"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Braces,
  CheckCircle2,
  Eye,
  FileOutput,
  RefreshCw,
  Save,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import {
  DynamicFormRenderer,
  type RuntimeDefinition,
  type ValidationIssue,
} from "@/components/dynamic-forms/dynamic-form-renderer";
import { DashboardHeaderPortal } from "@/components/ui/dashboard-header-portal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { FormAttachments } from "@/components/dynamic-forms/form-attachments";
import { useDynamicFormCapabilities } from "@/components/dynamic-forms/use-dynamic-form-capabilities";
type FormInstance = {
  id: number;
  status: string;
  lock_version: number;
  user_input_json: Record<string, unknown>;
  computed_json: Record<string, unknown>;
  release: { version_no: number };
  form_schema_version: {
    compiled_schema_json: { definition: RuntimeDefinition };
  };
  document?: { status?: string | null } | null;
};
type GenerationRun = {
  id: number;
  purpose: "PREVIEW" | "OFFICIAL";
  status: string;
  output_page_count?: number | null;
  last_error_message_sanitized?: string | null;
};
export default function FormDraftPage() {
  const { formInstanceId } = useParams<{ formInstanceId: string }>();
  const id = Number(formInstanceId);
  const router = useRouter();
  const client = useQueryClient();
  const { fetchJson, fetchMedia } = useAuth();
  const capabilityQuery = useDynamicFormCapabilities();
  const [userInput, setUserInput] = useState<Record<string, unknown>>({});
  const [computed, setComputed] = useState<Record<string, unknown>>({});
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const query = useQuery({
    queryKey: ["form-instance", id],
    queryFn: () => fetchJson<FormInstance>(`/form-instances/${id}`),
    enabled:
      capabilityQuery.capabilities.dynamic_forms &&
      Number.isInteger(id) &&
      id > 0,
  });
  const runs = useQuery({
    queryKey: ["form-generation-runs", id],
    queryFn: () =>
      fetchJson<GenerationRun[]>(`/form-instances/${id}/generation-runs`),
    enabled: query.isSuccess,
    refetchInterval: (state) =>
      state.state.data?.some((run) =>
        ["PENDING", "PROCESSING", "RETRYABLE_FAILED"].includes(run.status),
      )
        ? 2000
        : false,
  });
  useEffect(() => {
    if (!query.data) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        setUserInput(query.data!.user_input_json);
        setComputed(query.data!.computed_json);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [query.data]);
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["form-instance", id] }),
      client.invalidateQueries({ queryKey: ["form-generation-runs", id] }),
    ]);
  const validate = useMutation({
    mutationFn: () =>
      fetchJson<{
        valid: boolean;
        issues: ValidationIssue[];
        computed: Record<string, unknown>;
      }>(`/form-instances/${id}/validate`, {
        method: "POST",
        body: JSON.stringify({ user_input: userInput }),
      }),
    onSuccess: (value) => {
      setIssues(value.issues);
      setComputed(value.computed);
      value.valid
        ? toast.success("Dữ liệu hợp lệ")
        : toast.error(`Còn ${value.issues.length} lỗi cần xử lý`);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const save = useMutation({
    mutationFn: () =>
      fetchJson<{
        instance: FormInstance;
        validation: { issues: ValidationIssue[] };
      }>(`/form-instances/${id}/data`, {
        method: "PUT",
        body: JSON.stringify({
          expected_lock_version: query.data!.lock_version,
          user_input: userInput,
        }),
      }),
    onSuccess: async (value) => {
      setIssues(value.validation.issues);
      setComputed(value.instance.computed_json);
      toast.success("Đã lưu bản nháp");
      await refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const generate = useMutation({
    mutationFn: () =>
      fetchJson(`/form-instances/${id}/generate`, {
        method: "POST",
        body: JSON.stringify({
          expected_lock_version: query.data!.lock_version,
          purpose: "OFFICIAL",
          idempotency_key: crypto.randomUUID(),
        }),
      }),
    onSuccess: async () => {
      toast.success("Đã xếp hàng tạo PDF chính thức");
      await refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const preview = useMutation({
    mutationFn: () =>
      fetchJson(`/form-instances/${id}/generate`, {
        method: "POST",
        body: JSON.stringify({
          expected_lock_version: query.data!.lock_version,
          purpose: "PREVIEW",
          idempotency_key: crypto.randomUUID(),
        }),
      }),
    onSuccess: async () => {
      toast.success("Đã xếp hàng tạo PDF preview có watermark");
      await refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const retryGeneration = useMutation({
    mutationFn: (runId: number) =>
      fetchJson(`/form-instances/${id}/generation-runs/${runId}/retry`, {
        method: "POST",
        body: JSON.stringify({
          expected_lock_version: query.data!.lock_version,
          idempotency_key: crypto.randomUUID(),
        }),
      }),
    onSuccess: async () => {
      toast.success("Đã xếp hàng retry generation");
      await refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const openArtifact = async (runId: number) => {
    try {
      const blob = await fetchMedia(
        `/form-instances/${id}/generation-runs/${runId}/pdf`,
      );
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể mở PDF");
    }
  };
  const materialize = useMutation({
    mutationFn: () =>
      fetchJson<{ id: number }>(`/form-instances/${id}/materialize`, {
        method: "POST",
        body: JSON.stringify({
          expected_lock_version: query.data!.lock_version,
          idempotency_key: crypto.randomUUID(),
        }),
      }),
    onSuccess: (document) => {
      toast.success("Đã tạo hồ sơ draft");
      router.push(`/documents/${document.id}`);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const cancel = useMutation({
    mutationFn: () =>
      fetchJson(`/form-instances/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({
          expected_lock_version: query.data!.lock_version,
        }),
      }),
    onSuccess: async () => {
      toast.success("Đã hủy bản nháp");
      await refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const revise = useMutation({
    mutationFn: () =>
      fetchJson<{ id: number }>(`/form-instances/${id}/revisions`, {
        method: "POST",
        body: JSON.stringify({ idempotency_key: crypto.randomUUID() }),
      }),
    onSuccess: (revision) => {
      toast.success("Đã tạo revision mới");
      router.push(`/requests/drafts/${revision.id}`);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  if (capabilityQuery.isLoading || query.isLoading)
    return (
      <div className="space-y-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-96" />
      </div>
    );
  if (!capabilityQuery.capabilities.dynamic_forms)
    return (
      <Card>
        <CardContent className="py-12">
          <EmptyState
            icon={Braces}
            title="Dynamic Form chưa được bật"
            description="Bản nháp được giữ nguyên và có thể mở lại khi capability được bật."
          />
        </CardContent>
      </Card>
    );
  if (query.isError || !query.data)
    return (
      <Card>
        <CardContent className="py-12">
          <EmptyState
            icon={Braces}
            title="Không thể mở bản nháp"
            description="Bản nháp không tồn tại hoặc bạn không có quyền truy cập."
          />
        </CardContent>
      </Card>
    );
  const instance = query.data;
  const isDirty = JSON.stringify(userInput) !== JSON.stringify(instance.user_input_json);
  const definition =
    instance.form_schema_version.compiled_schema_json?.definition;
  const official = runs.data?.find((run) => run.purpose === "OFFICIAL");
  const previewRun = runs.data?.find((run) => run.purpose === "PREVIEW");
  if (!definition)
    return (
      <Card>
        <CardContent className="py-12">
          <EmptyState
            icon={Braces}
            title="Form Schema chưa sẵn sàng"
            description="Admin cần compile Form Schema trước khi người dùng nhập dữ liệu."
          />
        </CardContent>
      </Card>
    );
  return (
    <div className="space-y-5 pb-44 md:pb-24">
      <DashboardHeaderPortal
        icon={Braces}
        title={`Dynamic Form #${instance.id}`}
        description={`Release v${instance.release.version_no} · backend giữ nguồn sự thật`}
      />
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push("/requests/create")}
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Quay lại
          </Button>
          <Badge variant="outline">{instance.status}</Badge>
          {instance.status === "DRAFT" && isDirty && (
            <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100">
              Có thay đổi chưa lưu
            </Badge>
          )}
          {issues.length === 0 && (
            <Badge className="max-sm:basis-full bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
              <CheckCircle2 className="mr-1 h-3 w-3" />
              Không có lỗi hiện tại
            </Badge>
          )}
        </div>
        <div className="hidden w-auto flex-wrap gap-2 sm:flex">
          <Button
            className="w-full sm:w-auto"
            variant="outline"
            onClick={() => validate.mutate()}
            disabled={validate.isPending || instance.status !== "DRAFT"}
          >
            Kiểm tra
          </Button>
          <Button
            className="w-full sm:w-auto"
            variant="outline"
            onClick={() => save.mutate()}
            disabled={save.isPending || instance.status !== "DRAFT"}
          >
            <Save className="mr-2 h-4 w-4" />
            Lưu bản nháp
          </Button>
          <Button
            className="w-full sm:w-auto"
            variant="outline"
            onClick={() => preview.mutate()}
            disabled={preview.isPending || instance.status !== "DRAFT" || isDirty}
          >
            <Eye className="mr-2 h-4 w-4" />
            Preview
          </Button>
          <Button
            className="w-full sm:w-auto"
            onClick={() => generate.mutate()}
            disabled={generate.isPending || instance.status !== "DRAFT" || isDirty}
          >
            <FileOutput className="mr-2 h-4 w-4" />
            Tạo PDF
          </Button>
          {instance.status === "READY" && (
            <Button
              className="col-span-2 w-full sm:w-auto"
              onClick={() => materialize.mutate()}
              disabled={materialize.isPending}
            >
              Tạo hồ sơ / Tiếp tục
            </Button>
          )}
          {["DRAFT", "GENERATION_PENDING", "GENERATION_FAILED"].includes(
            instance.status,
          ) && (
            <Button
              variant="ghost"
              className="col-span-2 w-full text-red-600 sm:w-auto"
              onClick={() => cancel.mutate()}
              disabled={cancel.isPending}
            >
              <XCircle className="mr-2 h-4 w-4" />
              Hủy
            </Button>
          )}
          {instance.status === "MATERIALIZED" &&
            ["rejected", "cancelled"].includes(
              (instance.document?.status || "").toLowerCase(),
            ) && (
              <Button
                className="col-span-2 w-full sm:w-auto"
                onClick={() => revise.mutate()}
                disabled={revise.isPending}
              >
                Tạo revision mới
              </Button>
            )}
        </div>
      </div>
      <DynamicFormRenderer
        definition={definition}
        userInput={userInput}
        computed={computed}
        issues={issues}
        disabled={instance.status !== "DRAFT"}
        instanceId={instance.id}
        onChange={setUserInput}
      />
      <FormAttachments
        instanceId={instance.id}
        editable={instance.status === "DRAFT"}
      />
      <Card
        className={
          official?.status === "READY"
            ? "border-emerald-200 bg-emerald-50"
            : "border-blue-200 bg-blue-50"
        }
      >
        <CardContent className="space-y-3 py-4 text-sm">
          <div>
            <strong>Official generation:</strong>{" "}
            {official
              ? `${official.status}${official.output_page_count ? ` · ${official.output_page_count} trang` : ""}`
              : "Chưa tạo PDF chính thức"}
            {official?.last_error_message_sanitized && (
              <p className="mt-1 text-red-700">
                {official.last_error_message_sanitized}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {previewRun?.status === "READY" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void openArtifact(previewRun.id)}
              >
                <Eye className="mr-1 h-4 w-4" />
                Mở Preview
              </Button>
            )}
            {official?.status === "READY" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void openArtifact(official.id)}
              >
                <FileOutput className="mr-1 h-4 w-4" />
                Mở PDF chính thức
              </Button>
            )}
            {official &&
              ["PERMANENT_FAILED", "RETRYABLE_FAILED"].includes(
                official.status,
              ) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => retryGeneration.mutate(official.id)}
                  disabled={retryGeneration.isPending}
                >
                  <RefreshCw className="mr-1 h-4 w-4" />
                  Retry generation
                </Button>
              )}
          </div>
        </CardContent>
      </Card>
      {instance.status === "DRAFT" && (
        <div className="fixed inset-x-3 bottom-20 z-30 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-xl backdrop-blur md:hidden">
          <div className="mb-2 flex items-center justify-between gap-3 px-1 text-xs">
            <span className="font-medium text-slate-700">{isDirty ? "Có thay đổi chưa lưu" : "Bản nháp đã đồng bộ"}</span>
            <span className={issues.length ? "font-semibold text-red-600" : "text-slate-500"}>{issues.length ? `${issues.length} lỗi cần sửa` : "Sẵn sàng kiểm tra"}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => save.mutate()} disabled={save.isPending || !isDirty}>
              <Save className="mr-2 h-4 w-4" />
              {save.isPending ? "Đang lưu…" : "Lưu nháp"}
            </Button>
            <Button onClick={() => generate.mutate()} disabled={generate.isPending || isDirty}>
              <FileOutput className="mr-2 h-4 w-4" />
              {isDirty ? "Lưu trước" : "Tạo PDF"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
