"use client";
import { generationLabels } from '@/features/requests/model/records';
import { useI18n } from '@/components/providers/i18n-provider';
import { useState } from "react";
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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
  const { user, tenant } = useAuth();
  return <DraftEditor key={[tenant?.id, user?.id, id].join("/")} id={id} />;
}

function DraftEditor({ id }: { id: number }) {
  const { t } = useI18n();
  const router = useRouter();
  const client = useQueryClient();
  const { fetchJson, fetchMedia, tenant, user, hasPermission } = useAuth();
  const capabilityQuery = useDynamicFormCapabilities();
  const [edit, setEdit] = useState<{ version: number; values: Record<string, unknown> }>();
  const [validation, setValidation] = useState<Record<string, unknown>>();
  const [denied, setDenied] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [reloading, setReloading] = useState(false);
  const key = ["form-instance", id, tenant?.id, user?.id];
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const query = useQuery({
    queryKey: key,
    refetchOnWindowFocus: !edit,
    refetchOnReconnect: !edit,
    retry: false,
    refetchInterval: state => !edit && ["GENERATION_PENDING", "GENERATING"].includes(state.state.data?.status ?? "") ? 4000 : false,
    queryFn: () => fetchJson<FormInstance>(`/form-instances/${id}`),
    enabled:
      capabilityQuery.capabilities.dynamic_forms &&
      Number.isInteger(id) &&
      id > 0,
  });
  const runs = useQuery({
    queryKey: ["form-generation-runs", id, tenant?.id, user?.id],
    queryFn: () =>
      fetchJson<GenerationRun[]>(`/form-instances/${id}/generation-runs`),
    enabled: query.isSuccess && !denied && capabilityQuery.capabilities.dynamic_forms,
    refetchInterval: (state) =>
      state.state.data?.some((run) =>
        ["PENDING", "PROCESSING", "RETRYABLE_FAILED"].includes(run.status),
      )
        ? 2000
        : false,
  });
  const userInput = edit?.values ?? query.data?.user_input_json ?? {};
  const computed = validation ?? query.data?.computed_json ?? {};
  const stale = conflict || Boolean(edit && edit.version !== query.data?.lock_version);
  const handleError = (error: Error & { status?: number }) => {
    if (error.status === 403 || error.status === 404) setDenied(true);
    else if (error.status === 409) setConflict(true);
    else toast.error(t('workspace.updateError'));
  };
  const reload = async () => {
    setReloading(true);
    const result = await query.refetch();
    if (result.isSuccess) {
      setEdit(undefined);
      setValidation(undefined);
      setIssues([]);
      setConflict(false);
    } else toast.error(t('workspace.reloadError'));
    setReloading(false);
  };
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: key }),
      client.invalidateQueries({ queryKey: ["my-records", tenant?.id, user?.id] }),
      client.invalidateQueries({ queryKey: ["my-record", tenant?.id, user?.id, id] }),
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
      setValidation(value.computed);
      value.valid
        ? toast.success(t('workspace.valid'))
        : toast.error(t('workspace.issueCount', { count: value.issues.length }));
    },
    onError: handleError,
  });
  const save = useMutation({
    mutationFn: () =>
      fetchJson<{
        instance: FormInstance;
        validation: { issues: ValidationIssue[] };
      }>(`/form-instances/${id}/data`, {
        method: "PUT",
        body: JSON.stringify({
          expected_lock_version: edit?.version ?? query.data!.lock_version,
          user_input: userInput,
        }),
      }),
    onSuccess: async (value) => {
      setIssues(value.validation.issues);
      client.setQueryData<FormInstance>(key, current => current && ({ ...current, ...value.instance }));
      setEdit(undefined);
      setValidation(undefined);
      toast.success(t('workspace.saved'));
      await refresh();
    },
    onError: handleError,
  });
  const generate = useMutation({
    mutationFn: () =>
      fetchJson(`/form-instances/${id}/generate`, {
        method: "POST",
        body: JSON.stringify({
          expected_lock_version: edit?.version ?? query.data!.lock_version,
          purpose: "OFFICIAL",
          idempotency_key: crypto.randomUUID(),
        }),
      }),
    onSuccess: async () => {
      toast.success(t('workspace.officialQueued'));
      await refresh();
    },
    onError: handleError,
  });
  const preview = useMutation({
    mutationFn: () =>
      fetchJson(`/form-instances/${id}/generate`, {
        method: "POST",
        body: JSON.stringify({
          expected_lock_version: edit?.version ?? query.data!.lock_version,
          purpose: "PREVIEW",
          idempotency_key: crypto.randomUUID(),
        }),
      }),
    onSuccess: async () => {
      toast.success(t('workspace.previewQueued'));
      await refresh();
    },
    onError: handleError,
  });
  const retryGeneration = useMutation({
    mutationFn: (runId: number) =>
      fetchJson(`/form-instances/${id}/generation-runs/${runId}/retry`, {
        method: "POST",
        body: JSON.stringify({
          expected_lock_version: edit?.version ?? query.data!.lock_version,
          idempotency_key: crypto.randomUUID(),
        }),
      }),
    onSuccess: async () => {
      toast.success(t('workspace.retryQueued'));
      await refresh();
    },
    onError: handleError,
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
      toast.error(error instanceof Error ? error.message : t('workspace.openPdfError'));
    }
  };
  const materialize = useMutation({
    mutationFn: () =>
      fetchJson<{ id: number }>(`/form-instances/${id}/materialize`, {
        method: "POST",
        body: JSON.stringify({
          expected_lock_version: edit?.version ?? query.data!.lock_version,
          idempotency_key: crypto.randomUUID(),
        }),
      }),
    onSuccess: (document) => {
      toast.success(t('workspace.newDraft'));
      void client.invalidateQueries({ queryKey: ["my-records", tenant?.id, user?.id] });
      router.push(hasPermission("documents:read") ? "/documents/" + document.id + "/flow" : "/requests/" + id);
    },
    onError: handleError,
  });
  const cancel = useMutation({
    mutationFn: () =>
      fetchJson(`/form-instances/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({
          expected_lock_version: edit?.version ?? query.data!.lock_version,
        }),
      }),
    onSuccess: async () => {
      toast.success(t('workspace.draftCancelled'));
      await refresh();
    },
    onError: handleError,
  });
  const revise = useMutation({
    mutationFn: () =>
      fetchJson<{ id: number }>(`/form-instances/${id}/revisions`, {
        method: "POST",
        body: JSON.stringify({ idempotency_key: crypto.randomUUID() }),
      }),
    onSuccess: (revision) => {
      toast.success(t('workspace.newRevision'));
      router.push(`/requests/drafts/${revision.id}`);
    },
    onError: handleError,
  });
  if (capabilityQuery.isLoading || query.isLoading)
    return (
      <div className="space-y-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-96" />
      </div>
    );
  if (capabilityQuery.isError || !capabilityQuery.capabilities.dynamic_forms)
    return (
      <Card>
        <CardContent className="py-12">
          <EmptyState
            icon={Braces}
            title={t('workspace.disabled')}
            description={t('workspace.disabledHint')}
          />
        </CardContent>
      </Card>
    );
  if (denied || !query.data || (query.isError && (!edit || [401, 403, 404].includes((query.error as Error & { status?: number }).status ?? 0))))
    return (
      <Card>
        <CardContent className="py-12">
          <EmptyState
            icon={Braces}
            title={t('workspace.cannotOpen')}
            description={t('workspace.missingDraft')}
          />
        </CardContent>
      </Card>
    );
  const instance = query.data;
  const isDirty = JSON.stringify(userInput) !== JSON.stringify(instance.user_input_json);
  const definition =
    instance.form_schema_version.compiled_schema_json?.definition;
  const official = runs.data?.find((run) => run.purpose === "OFFICIAL");
  const officialLabel = official && generationLabels[official.status];
  const previewRun = runs.data?.find((run) => run.purpose === "PREVIEW");
  if (!definition)
    return (
      <Card>
        <CardContent className="py-12">
          <EmptyState
            icon={Braces}
            title={t('workspace.schemaUnavailable')}
            description={t('workspace.schemaHint')}
          />
        </CardContent>
      </Card>
    );
  return (
    <div className="space-y-5 pb-44 md:pb-24">
      <DashboardHeaderPortal
        icon={Braces}
        title={`Dynamic Form #${instance.id}`}
        description={`${t('workspace.version')} ${instance.release.version_no}`}
      />
      {stale && (
        <Card role="alert" className="space-y-3 border-amber-300 bg-amber-50 p-4 text-sm">
          <p>{t('workspace.stale')}</p>
          <Button variant="outline" disabled={reloading} onClick={() => setConfirmReload(true)}>{t('workspace.latest')}</Button>
        </Card>
      )}
      <ConfirmDialog open={confirmLeave} onOpenChange={setConfirmLeave} variant="warning" icon="warning"
        title={t('workspace.leaveTitle')} description={t('workspace.leaveHint')}
        confirmText={t('workspace.leave')} cancelText={t('workspace.stay')} onConfirm={() => router.push("/requests")} />
      <ConfirmDialog open={confirmReload} onOpenChange={setConfirmReload} variant="warning" icon="warning"
        title={t('workspace.reloadTitle')} description={t('workspace.reloadHint')}
        confirmText={t('workspace.reload')} cancelText={t('workspace.keep')} onConfirm={() => void reload()} />
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => isDirty ? setConfirmLeave(true) : router.push("/requests")}
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t('workspace.mine')}
          </Button>
          <Badge variant="outline">{instance.status}</Badge>
          {instance.status === "DRAFT" && isDirty && (
            <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100">
              {t('workspace.dirty')}
            </Badge>
          )}
          {issues.length === 0 && !stale && instance.status === "DRAFT" && (
            <Badge className="max-sm:basis-full bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
              <CheckCircle2 className="mr-1 h-3 w-3" />
              {t('workspace.noErrors')}
            </Badge>
          )}
        </div>
        <div className={instance.status === "DRAFT" ? "hidden w-auto flex-wrap gap-2 md:flex" : "flex w-auto flex-wrap gap-2"}>
          {instance.status === "DRAFT" && <>
          <Button
            className="w-full sm:w-auto"
            variant="outline"
            onClick={() => validate.mutate()}
            disabled={stale || validate.isPending || instance.status !== "DRAFT"}
          >
            {t('workspace.validate')}
          </Button>
          <Button
            className="w-full sm:w-auto"
            variant="outline"
            onClick={() => save.mutate()}
            disabled={stale || save.isPending || instance.status !== "DRAFT"}
          >
            <Save className="mr-2 h-4 w-4" />
            {t('workspace.saveDraft')}
          </Button>
          <Button
            className="w-full sm:w-auto"
            variant="outline"
            onClick={() => preview.mutate()}
            disabled={stale || preview.isPending || instance.status !== "DRAFT" || isDirty}
          >
            <Eye className="mr-2 h-4 w-4" />
            {t('workspace.preview')}
          </Button>
          <Button
            className="w-full sm:w-auto"
            onClick={() => generate.mutate()}
            disabled={stale || generate.isPending || instance.status !== "DRAFT" || isDirty}
          >
            <FileOutput className="mr-2 h-4 w-4" />
            {t('workspace.generate')}
          </Button>
          </>}
          {instance.status === "READY" && (
            <Button
              className="col-span-2 w-full sm:w-auto"
              onClick={() => materialize.mutate()}
              disabled={stale || materialize.isPending}
            >
              {t('workspace.materialize')}
            </Button>
          )}
          {["DRAFT", "GENERATION_PENDING", "GENERATION_FAILED"].includes(
            instance.status,
          ) && (
            <Button
              variant="ghost"
              className="col-span-2 w-full text-red-600 sm:w-auto"
              onClick={() => cancel.mutate()}
              disabled={stale || cancel.isPending}
            >
              <XCircle className="mr-2 h-4 w-4" />
              {t('workspace.cancel')}
            </Button>
          )}
          {instance.status === "MATERIALIZED" &&
            ["rejected", "cancelled"].includes(
              (instance.document?.status || "").toLowerCase(),
            ) && (
              <Button
                className="col-span-2 w-full sm:w-auto"
                onClick={() => revise.mutate()}
                disabled={stale || revise.isPending}
              >
                {t('workspace.revise')}
              </Button>
            )}
        </div>
      </div>
      <DynamicFormRenderer
        definition={definition}
        userInput={userInput}
        computed={computed}
        issues={issues}
        disabled={stale || save.isPending || instance.status !== "DRAFT"}
        instanceId={instance.id}
        onChange={values => setEdit({ version: edit?.version ?? instance.lock_version, values })}
      />
      <FormAttachments
        instanceId={instance.id}
        editable={!stale && instance.status === "DRAFT"}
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
            <strong>{t('workspace.official')}</strong>{" "}
            {official
              ? `${officialLabel ? t(officialLabel) : official.status}${official.output_page_count ? ` · ${official.output_page_count} ${t(official.output_page_count === 1 ? 'workspace.onePage' : 'workspace.pages')}` : ""}`
              : t('workspace.noPdf')}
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
                {t('workspace.openPreview')}
              </Button>
            )}
            {official?.status === "READY" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void openArtifact(official.id)}
              >
                <FileOutput className="mr-1 h-4 w-4" />
                {t('workspace.openOfficial')}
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
                  disabled={stale || retryGeneration.isPending || !["GENERATION_FAILED", "GENERATION_PENDING"].includes(instance.status)}
                >
                  <RefreshCw className="mr-1 h-4 w-4" />
                  {t('workspace.retry')}
                </Button>
              )}
          </div>
        </CardContent>
      </Card>
      {instance.status === "DRAFT" && !stale && (
        <div className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-xl backdrop-blur md:hidden">
          <div className="mb-2 flex items-center justify-between gap-3 px-1 text-xs">
            <span className="font-medium text-slate-700">{isDirty ? t('workspace.dirty') : t('workspace.synced')}</span>
            <span className={issues.length ? "font-semibold text-red-600" : "text-slate-500"}>{issues.length ? t('workspace.fixCount', { count: issues.length }) : t('workspace.checkReady')}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => save.mutate()} disabled={stale || save.isPending || !isDirty}>
              <Save className="mr-2 h-4 w-4" />
              {save.isPending ? t('workspace.saving') : t('workspace.save')}
            </Button>
            <Button onClick={() => generate.mutate()} disabled={stale || generate.isPending || isDirty}>
              <FileOutput className="mr-2 h-4 w-4" />
              {isDirty ? t('workspace.saveFirst') : t('workspace.generate')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
