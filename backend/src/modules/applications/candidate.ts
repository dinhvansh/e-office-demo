import type { document_type_releases } from "@prisma/client";
import { ApiError } from "../../core/errors/api-error";
import { canonicalizeJson } from "../dynamicForms/canonicalJson";
import { compileManifest, diffManifest, type ApplicationManifest } from "./manifest";
import { requireAction, verifyCandidate } from "./policy";

export type AppScope = { tenantId: number; appId: string; environment: string; code: string };
export type Binding = Pick<document_type_releases, "id" | "tenant_id" | "document_type_id" | "status" | "version_no" |
  "dependency_manifest_json" | "release_hash" | "base_workflow_id" | "template_version_id" | "integration_mapping_version_id">;
type LegacyManifest = { tenant_id?: number; document_type_id?: number; version_no?: number;
  base_workflow?: { id?: number }; template?: { id?: number }; integration_mapping?: { id?: number } };

function unavailable(): never {
  throw ApiError.badRequest("Published dependency unavailable", "APP_DEPENDENCY_UNAVAILABLE");
}

// The registry is tenant-scoped and authorized before this pure check. No access to tasks, files or credentials.
export function resolveCandidate(scope: AppScope, input: unknown, active: ApplicationManifest | null, release?: Binding) {
  const { manifest, hash, dependencies } = compileManifest(input);
  if (manifest.code !== scope.code) throw ApiError.badRequest("Application code cannot change", "APP_CODE_MISMATCH");
  const pins = dependencies.map(dep => {
    if (!release || release.status !== "PUBLISHED" || release.tenant_id !== scope.tenantId ||
        dep.ref !== "release:" + release.id || !release.release_hash ||
        canonicalizeJson(release.dependency_manifest_json).hash !== release.release_hash) unavailable();
    const data = release.dependency_manifest_json as LegacyManifest;
    if (!data || data.tenant_id !== scope.tenantId || data.document_type_id !== release.document_type_id ||
        data.version_no !== release.version_no) unavailable();
    const [stored, actual] = dep.kind === "workflow" ? [data.base_workflow?.id, release.base_workflow_id] :
      dep.kind === "documentTemplate" ? [data.template?.id, release.template_version_id] :
      [data.integration_mapping?.id, release.integration_mapping_version_id];
    if (!stored || stored !== actual) unavailable();
    return { ...dep, document_type_id: data.document_type_id, digest: release.release_hash };
  });
  const digest = canonicalizeJson({ scope, manifest: hash, pins }).hash;
  return { manifest, hash: digest, pins, diff: diffManifest(active, manifest) };
}

export type Candidate = ReturnType<typeof resolveCandidate>;
export type DraftState = Parameters<typeof verifyCandidate>[0] & { manifest: unknown };
export type Decision = { hash: string; lock_version: number };

export function prepareDecision(actor: { userId: number; role: string }, draft: DraftState, request: Decision,
  candidate: Candidate, action: "review" | "publish") {
  requireAction(actor.role, action);
  verifyCandidate(draft, request, actor.userId, candidate.hash, action === "publish");
  if (!candidate.diff.compatible) throw ApiError.conflict("Explicit migration required", "APP_MIGRATION_REQUIRED");
  return { hash: candidate.hash, lock_version: draft.lock_version, actor_id: actor.userId };
}
