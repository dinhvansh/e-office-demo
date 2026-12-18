'use client';

import { useI18n } from "@/components/providers/i18n-provider";
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PackageCheck, Save } from 'lucide-react';
import { ReleaseDependencyStatus, releaseDependenciesReady } from './ReleaseDependencyStatus';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import type { Release } from '@/features/form-builder/hooks/useFormDraft';
type FormVersion = { id: number; version_no: number; status: string; compiled_schema_json?: unknown };
type FormDefinition = { versions: FormVersion[] };
type TemplateVersion = { id: number; version_no: number; status: string; binding_config_json?: unknown };
type Template = { versions: TemplateVersion[] };
type Workflow = { id: number; name: string; is_active: boolean; document_type_id?: number | null; blocks?: unknown[] };
type Configuration = { configuration: { lock_version: number; current_release_id?: number | null } | null };

const unwrapWorkflows = (value: unknown): Workflow[] => Array.isArray(value) ? value as Workflow[] : value && typeof value === 'object' && Array.isArray((value as { workflows?: unknown }).workflows) ? (value as { workflows: Workflow[] }).workflows : [];

export function ReleaseManagement({ documentTypeId, releases, blocked, docxEnabled, mode = 'configure' }: { blocked: boolean; docxEnabled: boolean; documentTypeId: number; releases: Release[]; mode?: 'configure' | 'publish' }) {
  const { t } = useI18n();
  const { fetchJson, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const draft = releases.find((release) => release.status === 'DRAFT') ?? null;
  const published = releases.find((release) => release.status === 'PUBLISHED') ?? null;
  const formQuery = useQuery({ queryKey: ['form-definition', documentTypeId], queryFn: () => fetchJson<FormDefinition | null>(`/form-definitions/by-document-type/${documentTypeId}`) });
  const templateQuery = useQuery({ queryKey: ['document-template', documentTypeId], enabled: docxEnabled, queryFn: () => fetchJson<Template | null>(`/document-templates/by-document-type/${documentTypeId}`) });
  const workflowQuery = useQuery({ queryKey: ['workflows', 'release', documentTypeId], queryFn: async () => unwrapWorkflows(await fetchJson<unknown>('/workflows')) });
  const configurationQuery = useQuery({ queryKey: ['document-type-configuration', documentTypeId], queryFn: () => fetchJson<Configuration>(`/document-types/${documentTypeId}/configuration`) });
  const formVersions = formQuery.data?.versions.filter((version) => Boolean(version.compiled_schema_json)) ?? [];
  const templateVersions = docxEnabled ? templateQuery.data?.versions.filter((version) => Boolean(version.binding_config_json)) ?? [] : [];
  const workflows = (workflowQuery.data ?? []).filter((workflow) => workflow.is_active && workflow.document_type_id === documentTypeId);

  if (formQuery.isLoading || templateQuery.isLoading || workflowQuery.isLoading || configurationQuery.isLoading) return <Card><CardContent className="p-8 text-sm text-slate-500">{t("dynamicForm.loadingRelease")}</CardContent></Card>;
  const errors = [formQuery, workflowQuery, configurationQuery, ...(docxEnabled ? [templateQuery] : [])].filter(query => query.isError);
  if (errors.length) return <Card><CardContent role="alert" className="p-4">
    {t("dynamicForm.releaseError")} <Button variant="outline" onClick={() => errors.forEach(query => void query.refetch())}>{t("dynamicForm.retry")}</Button>
  </CardContent></Card>;
  return <ReleaseForm blocked={blocked} key={`${draft?.id ?? 'new'}-${draft?.lock_version ?? 0}`} documentTypeId={documentTypeId} draft={draft} published={published} formVersions={formVersions} templateVersions={templateVersions} workflows={workflows} configurationLockVersion={configurationQuery.data?.configuration?.lock_version ?? (configurationQuery.data?.configuration === null ? 0 : null)} canUpdate={hasPermission('document_type_release:update_draft')} canPublish={hasPermission('document_type_release:publish')} mode={mode} fetchJson={fetchJson} queryClient={queryClient} />;
}

function ReleaseForm({ blocked, documentTypeId, draft, published, formVersions, templateVersions, workflows, configurationLockVersion, canUpdate, canPublish, mode, fetchJson, queryClient }: { blocked: boolean; documentTypeId: number; draft: Release | null; published: Release | null; formVersions: FormVersion[]; templateVersions: TemplateVersion[]; workflows: Workflow[]; configurationLockVersion: number | null; canUpdate: boolean; canPublish: boolean; mode: 'configure' | 'publish'; fetchJson: ReturnType<typeof useAuth>['fetchJson']; queryClient: ReturnType<typeof useQueryClient> }) {
  const { t } = useI18n();
  const statusLabel = (value: string) => value === "DRAFT" || value === "PUBLISHED" || value === "RETIRED"
    ? t(`dynamicForm.status.${value}`) : value;
  const [value, setValue] = useState({ creation_mode: draft?.creation_mode ?? 'FORM_ONLY' as Release['creation_mode'], form_schema_version_id: draft?.form_schema_version_id ?? formVersions[0]?.id ?? null, template_version_id: draft?.template_version_id ?? templateVersions[0]?.id ?? null, base_workflow_id: draft?.base_workflow_id ?? workflows[0]?.id ?? null });
  const selection = mode === 'publish' && draft ? draft : value;
  const isForm = selection.creation_mode !== 'UPLOAD_ONLY';
  const dependencies = {
    isForm,
    formReady: formVersions.some(item => item.id === selection.form_schema_version_id),
    templateReady: templateVersions.some(item => item.id === selection.template_version_id),
    workflowReady: workflows.some(item => item.id === selection.base_workflow_id),
    hasConditionPlan: Boolean(draft?.form_workflow_plan_version_id),
    hasErpMapping: Boolean(draft?.integration_mapping_version_id),
  };
  const validDependencies = releaseDependenciesReady(dependencies);
  const invalidate = async () => Promise.all([queryClient.invalidateQueries({ queryKey: ['document-type-releases', documentTypeId] }), queryClient.invalidateQueries({ queryKey: ['document-type-configuration', documentTypeId] })]);
  const create = useMutation({ mutationFn: () => fetchJson(`/document-types/${documentTypeId}/releases`, { method: 'POST', body: JSON.stringify({ creation_mode: value.creation_mode, base_workflow_id: isForm ? value.base_workflow_id : null, form_schema_version_id: isForm ? value.form_schema_version_id : null, template_version_id: isForm ? value.template_version_id : null }) }), onSuccess: async () => { toast.success(t("dynamicForm.releaseCreated")); await invalidate(); }, onError: (error: Error) => toast.error(error.message) });
  const save = useMutation({ mutationFn: () => fetchJson(`/document-types/${documentTypeId}/releases/${draft!.id}`, { method: 'PUT', body: JSON.stringify({ expected_lock_version: draft!.lock_version, creation_mode: value.creation_mode, base_workflow_id: isForm ? value.base_workflow_id : null, form_schema_version_id: isForm ? value.form_schema_version_id : null, template_version_id: isForm ? value.template_version_id : null }) }), onSuccess: async () => { toast.success(t("dynamicForm.releaseSaved")); await invalidate(); }, onError: (error: Error) => toast.error(error.message) });
  const clone = useMutation({ mutationFn: () => fetchJson(`/document-types/${documentTypeId}/releases/${published!.id}/clone`, { method: 'POST', body: JSON.stringify({ idempotency_key: crypto.randomUUID() }) }), onSuccess: async () => { toast.success(t("dynamicForm.releaseCopied")); await invalidate(); }, onError: (error: Error) => toast.error(error.message) });
  const validate = useMutation({ mutationFn: () => fetchJson<{ valid: boolean; releaseHash: string }>(`/document-types/${documentTypeId}/releases/${draft!.id}/validate`, { method: 'POST', body: JSON.stringify({ expected_lock_version: draft!.lock_version }) }), onSuccess: () => toast.success(t("dynamicForm.releaseValid")), onError: (error: Error) => toast.error(error.message) });
  const publish = useMutation({ mutationFn: () => { if (configurationLockVersion === null) throw new Error(t("dynamicForm.lockMissing")); return fetchJson(`/document-types/${documentTypeId}/releases/${draft!.id}/publish`, { method: 'POST', body: JSON.stringify({ expected_lock_version: draft!.lock_version, expected_configuration_lock_version: configurationLockVersion, idempotency_key: crypto.randomUUID() }) }); }, onSuccess: async () => { toast.success(t("dynamicForm.released")); await invalidate(); await queryClient.invalidateQueries({ queryKey: ['form-definition', documentTypeId] }); }, onError: (error: Error) => toast.error(error.message) });

  const busy = create.isPending || clone.isPending || save.isPending || validate.isPending || publish.isPending;
  return <Card><CardHeader><CardTitle>{draft ? t("dynamicForm.draft", { version: draft.version_no }) : t("dynamicForm.newRelease")}</CardTitle><CardDescription>{t("dynamicForm.releaseDescription")}</CardDescription></CardHeader><CardContent className="space-y-4">
    <div className="grid gap-3 md:grid-cols-2"><div className="space-y-2"><Label>{t("dynamicForm.mode")}</Label><Select disabled={mode === "publish" || busy} value={selection.creation_mode} onValueChange={(creation_mode: Release['creation_mode']) => setValue({ ...value, creation_mode })}><SelectTrigger aria-label={t("dynamicForm.mode")}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="UPLOAD_ONLY">{t("dynamicForm.upload")}</SelectItem><SelectItem value="FORM_ONLY">{t("dynamicForm.formOnly")}</SelectItem><SelectItem value="UPLOAD_OR_FORM">{t("dynamicForm.both")}</SelectItem></SelectContent></Select></div>{isForm && <><div className="space-y-2"><Label>{t("dynamicForm.formVersion")}</Label><Select disabled={mode === "publish" || busy} value={String(selection.form_schema_version_id ?? '')} onValueChange={(id) => setValue({ ...value, form_schema_version_id: Number(id) })}><SelectTrigger aria-label={t("dynamicForm.formVersion")}><SelectValue placeholder={t("dynamicForm.chooseForm")} /></SelectTrigger><SelectContent>{formVersions.map((version) => <SelectItem key={version.id} value={String(version.id)}>{t("dynamicForm.formVersionName", { version: version.version_no })} · {statusLabel(version.status)}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label>{t("dynamicForm.templateVersion")}</Label><Select disabled={mode === "publish" || busy} value={String(selection.template_version_id ?? '')} onValueChange={(id) => setValue({ ...value, template_version_id: Number(id) })}><SelectTrigger aria-label={t("dynamicForm.templateVersion")}><SelectValue placeholder={t("dynamicForm.chooseTemplate")} /></SelectTrigger><SelectContent>{templateVersions.map((version) => <SelectItem key={version.id} value={String(version.id)}>{t("dynamicForm.templateVersionName", { version: version.version_no })} · {statusLabel(version.status)}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label>{t("dynamicForm.workflow")}</Label><Select disabled={mode === "publish" || busy} value={String(selection.base_workflow_id ?? '')} onValueChange={(id) => setValue({ ...value, base_workflow_id: Number(id) })}><SelectTrigger aria-label={t("dynamicForm.workflow")}><SelectValue placeholder={t("dynamicForm.chooseWorkflow")} /></SelectTrigger><SelectContent>{workflows.map((workflow) => <SelectItem key={workflow.id} value={String(workflow.id)}>{workflow.name}</SelectItem>)}</SelectContent></Select></div></>}</div>
    <ReleaseDependencyStatus {...dependencies} />
    {blocked && <p role="status" className="text-sm text-amber-700">{t("dynamicForm.releaseBlocked")}</p>}
    {mode === 'configure' ? <div className="flex flex-wrap gap-2">{!draft ? <Button onClick={() => create.mutate()} disabled={blocked || busy || !canUpdate || !validDependencies}><PackageCheck className="mr-2 h-4 w-4" />{t("dynamicForm.newRelease")}</Button> : <Button onClick={() => save.mutate()} disabled={blocked || busy || !canUpdate || !validDependencies}><Save className="mr-2 h-4 w-4" />{t("dynamicForm.saveRelease")}</Button>}{!draft && published && <Button variant="outline" onClick={() => clone.mutate()} disabled={blocked || busy || !canUpdate}>{t("dynamicForm.clone", { version: published.version_no })}</Button>}</div> : draft ? <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => validate.mutate()} disabled={blocked || busy || !validDependencies}><CheckCircle2 className="mr-2 h-4 w-4" />{t("dynamicForm.validateRelease")}</Button><Button onClick={() => publish.mutate()} disabled={blocked || busy || !canPublish || configurationLockVersion === null || !validDependencies}><PackageCheck className="mr-2 h-4 w-4" />{t("dynamicForm.publish")}</Button></div> : <p className="text-sm text-amber-700">{t("dynamicForm.nothingToPublish")}</p>}
  </CardContent></Card>;
}
