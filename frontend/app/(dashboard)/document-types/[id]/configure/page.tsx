"use client";

import { useI18n } from "@/components/providers/i18n-provider";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useFormDraft, type FormPreview } from "@/features/form-builder/hooks/useFormDraft";
import {
  ArrowLeft,
  Braces,
  Eye,
  FileCode2,
  FileText,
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
import { TabsContent } from "@/components/ui/tabs";
import { ConfigurationTabs } from "@/features/form-builder/components/ConfigurationTabs";
import { FormPreviewPanel } from "@/features/form-builder/components/FormPreviewPanel";
import { useDynamicFormCapabilities } from "@/components/dynamic-forms/use-dynamic-form-capabilities";

import { ComponentPalette } from "@/features/form-builder/components/ComponentPalette";
import { ArrayProperties } from "@/features/form-builder/components/ArrayProperties";
import { FieldProperties } from "@/features/form-builder/components/FieldProperties";
import { FormCanvas, type FieldSelection } from "@/features/form-builder/components/FormCanvas";
import {
  emptyField,
  machineSegment,
  parseChoiceOptions,
  validationPatterns,
  type FieldType,
  type FormField,
  type FormSection,
} from "@/features/form-builder/model/fields";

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
  return <ConfigurationStudio key={documentTypeId} documentTypeId={documentTypeId} />;
}

function ConfigurationStudio({ documentTypeId }: { documentTypeId: number }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { hasPermission } = useAuth();
  const capabilityQuery = useDynamicFormCapabilities();
  const [fieldDialog, setFieldDialog] = useState<FieldSelection | null>(null);
  const [optionsText, setOptionsText] = useState("");
  const [arrayChildren, setArrayChildren] = useState<FormField[]>([]);
  const [autoFieldKey, setAutoFieldKey] = useState(false);
  const [customPatternMode, setCustomPatternMode] = useState(false);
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
  const [confirmReload, setConfirmReload] = useState(false);
  const {
    configurationQuery, releasesQuery, formQuery, dependenciesQuery, form, draftVersion, latestVersion,
    definition, setDefinition, selectedSectionId, setSelectedSectionId, lastSavedAt, hasUnsavedChanges,
    createForm, pending, failed, conflict, submit, previewPending,
  } = useFormDraft(documentTypeId, fieldDialog?.value.type === "ARRAY", (result) => {
    setPreviewResult(result);
    setPreviewInput(result.user_input);
    setBuilderMode("PREVIEW");
  });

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
          title: t("dynamicForm.section", { number }),
          columns: 2,
          fields: [],
        },
      ],
    }));
    setSelectedSectionId(id);
  };
  const removeSection = (id: string) => {
    if (definition.sections.length === 1)
      return toast.error(t("dynamicForm.sectionRequired"));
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
      label: t("dynamicForm.copy", { name: source.label }),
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
    toast.success(t("dynamicForm.deleted", { name: removed.label }), {
      action: {
        label: t("dynamicForm.undo"),
        onClick: () => {
          const latest = currentForm.current;
          const owner = latest.definition.sections.find((item) => item.id === sectionId);
          if (!owner || !draftVersion || latest.versionId !== draftVersion.id ||
            latest.definition.sections.some((item) => item.fields.some((field) => field.key === removed.key))) {
            toast.error(t("dynamicForm.undoError"));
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
    if (!owner || !value.key.trim() || !value.label.trim()) return toast.error(t("dynamicForm.tableRequired"));
    if (availableFieldKey(value.key, sectionId, index) !== value.key) return toast.error(t("dynamicForm.tableDuplicate"));
    const children = arrayChildren.map((child) => ({
      ...child, key: child.key.trim(), label: child.label.trim(), review_status: "REVIEWED" as const,
    }));
    if (!children.length || children.some((child) => !child.label || !child.key.startsWith(value.key + "[].") || child.key.endsWith(".")))
      return toast.error(t("dynamicForm.columnRequired"));
    if (new Set(children.map((child) => child.key)).size !== children.length)
      return toast.error(t("dynamicForm.columnDuplicate"));
    const fields = [...owner.fields];
    fields[index ?? fields.length] = { ...value, children, review_status: "REVIEWED" };
    updateSection(sectionId, { fields });
    setFieldDialog(null);
  };

  if (
    capabilityQuery.isLoading ||
    configurationQuery.isLoading ||
    releasesQuery.isLoading ||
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
        title={t("dynamicForm.disabled")}
        description={t("dynamicForm.disabledHint")}
      />
    );
  if (configurationQuery.isError || formQuery.isError || releasesQuery.isError)
    return (
      <PhaseGate
        icon={Settings2}
        title={t("dynamicForm.loadError")}
        description={t("dynamicForm.loadHint")}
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
        title={t("dynamicForm.title", { name: documentType.name })}
        description={t("dynamicForm.subtitle", { code: documentType.code })}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button
          variant="ghost"
          className="w-fit"
          onClick={() => router.push("/document-types")}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          {t("dynamicForm.back")}
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">
            {documentType.is_active ? t("dynamicForm.active") : t("dynamicForm.inactive")}
          </Badge>
          {currentRelease ? (
            <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
              {t("dynamicForm.published", { version: currentRelease.version_no })}
            </Badge>
          ) : (
            <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100">
              {t("dynamicForm.noRelease")}
            </Badge>
          )}
        </div>
      </div>

      <ConfigurationTabs
        documentTypeId={documentTypeId} capabilities={capabilityQuery.capabilities}
        releases={releasesQuery.data ?? []} currentRelease={currentRelease} form={form}
        blocked={hasUnsavedChanges || conflict || Boolean(draftVersion && pending)}
      >
        <TabsContent value="form" className="space-y-4">
          {!form ? (
            <Card>
              <CardContent className="py-12">
                <EmptyState
                  icon={Braces}
                  title={t("dynamicForm.noForm")}
                  description={t("dynamicForm.createHint")}
                  action={
                    hasPermission("form_definition:create")
                      ? {
                          label: createForm.isPending
                            ? t("dynamicForm.creating")
                            : t("dynamicForm.create"),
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
                        {t("dynamicForm.checked")}
                      </Badge>
                    )}
                  </div>
                  <p role="status" className="mt-1 text-sm text-slate-500">
                    {conflict ? t("dynamicForm.stale")
                      : failed && hasUnsavedChanges ? t("dynamicForm.failed")
                      : pending ? (previewPending ? t("dynamicForm.previewing") : t("dynamicForm.saving"))
                      : hasUnsavedChanges ? t("dynamicForm.unsaved")
                      : lastSavedAt ? t("dynamicForm.savedAt", { time: lastSavedAt.toLocaleTimeString(locale === "vi" ? "vi-VN" : "en-US", { hour: "2-digit", minute: "2-digit" }) })
                      : t("dynamicForm.autosave")}
                  </p>
                  {conflict && (
                    <Button variant="outline" onClick={() => setConfirmReload(true)}>{t("dynamicForm.reload")}</Button>
                  )}
                  <Dialog open={confirmReload} onOpenChange={setConfirmReload}>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>{t("dynamicForm.reloadTitle")}</DialogTitle>
                        <DialogDescription>{t("dynamicForm.reloadBody")}</DialogDescription>
                      </DialogHeader>
                      <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirmReload(false)}>{t("dynamicForm.cancel")}</Button>
                        <Button onClick={() => window.location.reload()}>{t("dynamicForm.discard")}</Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    onClick={() => submit({ kind: "save" })}
                    disabled={!draftVersion || pending || conflict || !hasUnsavedChanges}
                  >
                    <Save className="mr-2 h-4 w-4" />
                    {t("dynamicForm.save")}
                  </Button>
                  <Button
                    onClick={() => submit({ kind: "compile" })}
                    disabled={!draftVersion || pending || conflict}
                  >
                    <FileCode2 className="mr-2 h-4 w-4" />
                    {t("dynamicForm.validate")}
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
                    submit({ kind: "preview",
                      sampleData: {},
                      saveSource: Boolean(draftVersion),
                    });
                  }}
                  disabled={pending || (conflict && builderMode !== "PREVIEW")}
                >
                  <Eye className="mr-2 h-4 w-4" />
                  {previewPending
                    ? t("dynamicForm.previewing")
                    : builderMode === "PREVIEW"
                      ? t("dynamicForm.designBack")
                      : t("dynamicForm.preview")}
                </Button>
                <span className="text-xs text-slate-500">
                  {t("dynamicForm.summary", { total: builderFieldSummary.total, computed: builderFieldSummary.computed })}
                </span>
              </div>
              {needsReviewCount > 0 && (
                <div
                  role="status"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
                >
                  {t("dynamicForm.reviewFields", { count: needsReviewCount })}
                </div>
              )}
              {dependenciesQuery.data && (
                <details className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <summary className="cursor-pointer text-sm font-semibold text-slate-700">
                    {t("dynamicForm.technical")}
                  </summary>
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-lg bg-slate-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {t("dynamicForm.status")}
                      </p>
                      <p className="mt-1 text-sm font-medium text-slate-800">
                        {dependenciesQuery.data.compiled
                          ? t("dynamicForm.compiled")
                          : t("dynamicForm.uncompiled")}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {t("dynamicForm.order")}
                      </p>
                      <p className="mt-1 text-sm text-slate-700">
                        {dependenciesQuery.data.computed_order.join(" → ") ||
                          t("dynamicForm.none")}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {t("dynamicForm.review")}
                      </p>
                      <p className="mt-1 text-sm text-slate-700">
                        {dependenciesQuery.data.review_required_fields.length}
                      </p>
                    </div>
                  </div>
                </details>
              )}
              {builderMode === "PREVIEW" && previewResult ? (
                <FormPreviewPanel
                  result={previewResult} input={previewInput} onChange={setPreviewInput}
                  pending={previewPending} disabled={pending || conflict}
                  onCheck={() => submit({ kind: "preview", sampleData: previewInput, saveSource: false })}
                />
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1 xl:hidden">
                    {[
                      ["COMPONENTS", t("dynamicForm.components")],
                      ["FORM", t("dynamicForm.design")],
                      ["PROPERTIES", t("dynamicForm.settings")],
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
      </ConfigurationTabs>
    </div>
  );
}
