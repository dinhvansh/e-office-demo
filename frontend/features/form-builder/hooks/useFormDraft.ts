"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import type { RuntimeDefinition, ValidationIssue } from "@/components/dynamic-forms/dynamic-form-renderer";
import { emptyDefinition, toFormPayload, type FormDefinitionJson } from "../model/fields";

type ConfigurationResponse = {
  documentType: { id: number; code: string; name: string; is_active: boolean };
  configuration: {
    id: number;
    lock_version: number;
    current_release_id: number | null;
    current_release?: Release | null;
  } | null;
};
export type Release = {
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
export type FormDefinition = {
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
export type FormPreview = {
  definition: RuntimeDefinition;
  user_input: Record<string, unknown>;
  computed: Record<string, unknown>;
  valid: boolean;
  issues: ValidationIssue[];
  compiled_hash: string;
  dependency_hash: string;
};

type Action =
  | { kind: "save" | "auto" | "compile" }
  | { kind: "preview"; sampleData: Record<string, unknown>; saveSource: boolean };

export function useFormDraft(documentTypeId: number, paused: boolean, onPreview: (result: FormPreview) => void) {
  const { fetchJson } = useAuth();
  const queryClient = useQueryClient();
  const [definition, setDefinition] = useState(emptyDefinition);
  const [selectedSectionId, setSelectedSectionId] = useState("general");
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [baseline, setBaseline] = useState<FormVersion | null>(null);
  const [failure, setFailure] = useState<"failed" | "conflict" | null>(null);
  const busy = useRef(false);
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


  const hasUnsavedChanges = Boolean(baseline && definition !== baseline.definition_json &&
    JSON.stringify(definition) !== JSON.stringify(baseline.definition_json));
  // The edit token belongs to the loaded snapshot, never to a background refetch.
  const changedVersion = Boolean(baseline && formQuery.isSuccess &&
    (baseline.id !== latestVersion?.id || baseline.status !== latestVersion?.status));
  const conflict = failure === "conflict" || (changedVersion && (hasUnsavedChanges || !latestVersion));

  useEffect(() => {
    if (!latestVersion || (baseline?.id === latestVersion.id && baseline.status === latestVersion.status) || hasUnsavedChanges || busy.current) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setDefinition(latestVersion.definition_json);
      setBaseline(latestVersion);
      setSelectedSectionId(latestVersion.definition_json.sections[0]?.id ?? "general");
      setLastSavedAt(null);
      setFailure(null);
    });
    return () => { cancelled = true; };
  }, [baseline?.id, baseline?.status, latestVersion, hasUnsavedChanges]);

  const { mutate, isPending, variables } = useMutation({
    retry: false,
    mutationFn: async ({ action, source, version }: { action: Action; source: FormDefinitionJson; version: FormVersion }) => {
      let saved = version;
      let accepted = source;
      const accept = (next: FormVersion) => {
        const previous = accepted;
        accepted = next.definition_json;
        setBaseline(next);
        setDefinition(current => current === previous ? next.definition_json : current);
        setLastSavedAt(new Date());
        queryClient.setQueryData<FormDefinition | null>(["form-definition", documentTypeId], current =>
          current && { ...current, versions: current.versions.map(item =>
            item.id === next.id && item.lock_version <= next.lock_version ? next : item) });
      };
      if (action.kind !== "preview" || action.saveSource) {
        if (version.status !== "DRAFT") throw new Error("Không thể sửa phiên bản đã phát hành.");
        saved = await fetchJson<FormVersion>(`/form-definition-versions/${version.id}`, {
          method: "PUT",
          body: JSON.stringify({ expected_lock_version: version.lock_version, definition_json: toFormPayload(source) }),
        });
        accept(saved);
      }
      if (action.kind === "compile") {
        const result = await fetchJson<{ version: FormVersion }>(`/form-definition-versions/${saved.id}/compile`, {
          method: "POST",
          body: JSON.stringify({ expected_lock_version: saved.lock_version, expected_definition_hash: saved.definition_hash }),
        });
        accept(result.version);
      }
      if (action.kind === "preview") {
        return fetchJson<FormPreview>(`/form-definition-versions/${saved.id}/preview`, {
          method: "POST", body: JSON.stringify({ sample_data: action.sampleData }),
        });
      }
    },
    onSuccess: (result, { action }) => {
      setFailure(null);
      if (result) onPreview(result);
      if (action.kind === "save") toast.success("Đã lưu bản nháp");
      if (action.kind === "compile") toast.success("Form Schema hợp lệ và đã compile");
    },
    onError: (error: Error) => {
      const stale = "status" in error && error.status === 409;
      setFailure(stale ? "conflict" : "failed");
      toast.error(stale ? "Bản nháp đã thay đổi. Vui lòng kiểm tra trước khi tải lại." : error.message);
    },
    onSettled: async () => {
      try {
        await queryClient.invalidateQueries({ queryKey: ["form-definition", documentTypeId] });
      } finally {
        busy.current = false;
      }
    },
  });

  const pending = isPending || !baseline || changedVersion;
  function submit(action: Action) {
    if (!baseline || busy.current || pending || conflict) return;
    busy.current = true;
    mutate({ action, source: definition, version: baseline });
  }

  useEffect(() => {
    if (!baseline || !draftVersion || paused || pending || failure || !hasUnsavedChanges) return;
    const timer = window.setTimeout(() => {
      if (busy.current) return;
      busy.current = true;
      mutate({ action: { kind: "auto" }, source: definition, version: baseline });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [baseline, definition, draftVersion, failure, hasUnsavedChanges, mutate, paused, pending]);

  return {
    configurationQuery, releasesQuery, formQuery, dependenciesQuery, form, draftVersion, latestVersion,
    definition, setDefinition, selectedSectionId, setSelectedSectionId, lastSavedAt, hasUnsavedChanges,
    createForm, createRelease, pending, failed: failure === "failed", conflict, submit,
    previewPending: isPending && variables?.action.kind === "preview",
  };
}
