import { ApiError } from "../../core/errors/api-error";
import { type AppScope, type Binding, type Decision, prepareDecision, resolveCandidate } from "./candidate";
import { type ApplicationManifest, compileManifest, diffManifest, rollbackManifest } from "./manifest";
import { type AppRole, requireAction } from "./policy";

export type Member = { user_id: number; role: AppRole };
export type Draft = {
  author_id: number; reviewer_id: number | null; reviewed_hash: string | null; reviewed_version: number | null;
  lock_version: number; manifest: ApplicationManifest; hash: string;
};
export type Version = { id: string; version: number; hash: string; manifest: ApplicationManifest };
export type Actor = { userId: number; role: AppRole };
export type State = {
  scope: AppScope;
  ownerId: number;
  active: Version | null;
  draft: Draft | null;
  revision: number;
};
const clearReview = { reviewer_id: null, reviewed_hash: null, reviewed_version: null };

function exactDraft(state: State, version: number) {
  if (!state.draft || state.draft.lock_version !== version) {
    throw ApiError.conflict("Reload the current draft", "APP_STALE_DRAFT");
  }
  return state.draft;
}

export function makeDraft(state: State, actor: Actor, version: number, raw: unknown, binding?: Binding): Draft {
  requireAction(actor.role, "edit");
  if ((state.draft?.lock_version ?? 0) !== version) throw ApiError.conflict("Reload before saving", "APP_STALE_DRAFT");
  const candidate = resolveCandidate(state.scope, raw, state.active?.manifest ?? null, binding);
  return { ...clearReview, manifest: candidate.manifest, hash: candidate.hash, lock_version: state.revision + 1, author_id: actor.userId };
}

export function restoreDraft(state: State, actor: Actor, version: number, expectedActive: string, previous: Version, binding?: Binding) {
  requireAction(actor.role, "edit");
  if (!state.active || state.active.id !== expectedActive || previous.id === state.active.id ||
      previous.version >= state.active.version ||
      resolveCandidate(state.scope, previous.manifest, null, binding).hash !== previous.hash) {
    throw ApiError.conflict("Select a prior version of the active release", "APP_STALE_RELEASE");
  }
  return makeDraft(state, actor, version, rollbackManifest(state.active.manifest, previous.manifest), binding);
}

export function reviewDraft(state: State, actor: Actor, request: Decision, binding?: Binding): Draft {
  requireAction(actor.role, "review");
  const draft = exactDraft(state, request.lock_version);
  const candidate = resolveCandidate(state.scope, draft.manifest, state.active?.manifest ?? null, binding);
  prepareDecision(actor, draft, request, candidate, "review");
  if (draft.reviewer_id) throw ApiError.conflict("Draft already reviewed", "APP_ALREADY_REVIEWED");
  return { ...draft, reviewer_id: actor.userId, reviewed_hash: draft.hash, reviewed_version: draft.lock_version };
}

export function publishDraft(state: State, actor: Actor, request: Decision, reviewer: Member | null, binding?: Binding) {
  requireAction(actor.role, "publish");
  const draft = exactDraft(state, request.lock_version);
  const candidate = resolveCandidate(state.scope, draft.manifest, state.active?.manifest ?? null, binding);
  prepareDecision(actor, draft, request, candidate, "publish");
  if (!reviewer || reviewer.role !== "REVIEWER" || reviewer.user_id !== draft.reviewer_id) {
    throw ApiError.conflict("Review is no longer valid", "APP_REVIEW_REQUIRED");
  }
  return {
    version: (state.active?.version ?? 0) + 1, hash: candidate.hash, manifest: candidate.manifest,
    pins: candidate.pins, author_id: draft.author_id, reviewer_id: reviewer.user_id, published_by: actor.userId,
  };
}

export function changeMember(state: State, actor: Actor, targetId: number, role: Exclude<AppRole, "OWNER"> | "NONE") {
  requireAction(actor.role, "manage");
  if (actor.userId !== state.ownerId || targetId === state.ownerId || (role as string) === "OWNER") {
    throw ApiError.forbidden("Owner membership cannot be reassigned", "APP_PROTECTED_OWNER");
  }
  const draft = state.draft;
  return draft && draft.reviewer_id === targetId && role !== "REVIEWER" ? { ...draft, ...clearReview } : draft;
}

export function describeDraft(state: State) {
  const { draft, active } = state;
  return draft ? diffManifest(active?.manifest ?? null, draft.manifest) : null;
}

// Record consumers never receive studio-only dependency references or hidden metadata.
export function consumerManifest(raw: unknown): ApplicationManifest {
  const { manifest } = compileManifest(raw);
  // Internal routing, role suggestions and document bindings are for designers only.
  if (manifest.guides) manifest.guides = manifest.guides.map(g => ({ entity: g.entity, checklist: g.checklist, steps: [], mappings: [], roles: [] }));
  delete manifest.workflowRef;
  delete manifest.documentTemplateRef;
  delete manifest.integrationRef;
  for (const entity of manifest.entities) {
    entity.fields = entity.fields.filter(field => !field.sensitive);
    for (const field of entity.fields) {
      if (field.children) field.children = field.children.filter(child => !child.sensitive);
    }
    const allowed = new Set(entity.fields.map(field => field.key));
    const form = manifest.forms.find(item => item.entity === entity.key);
    if (form) form.sections = form.sections.map(section => ({ ...section, fields: section.fields.filter(key => allowed.has(key)) }))
      .filter(section => section.fields.length);
  }
  return manifest;
}
