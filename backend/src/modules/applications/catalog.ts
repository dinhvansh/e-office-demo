import { randomUUID } from "node:crypto";
import { ApiError } from "../../core/errors/api-error";
import { type Binding } from "./candidate";
import { type ApplicationManifest, importManifest, exportManifest } from "./manifest";
import { type Actor, type State, type Member, type Version, changeMember, consumerManifest,
  makeDraft, describeDraft } from "./lifecycle";
import { type AppRole, environments, roles, requireAction } from "./policy";

export type Subject = { tenantId: number; userId: number; active: boolean; session: boolean; tenantOwner: boolean };
export type Membership = Member & { tenantId: number; appId: string; environment: string };
export type Entry = State & { name: string };
type Environment = typeof environments[number];

function verified(subject: Subject) {
  if (!subject.session || !subject.active) throw ApiError.forbidden("Active user session required", "APP_SESSION_REQUIRED");
}
function missing(): never {
  throw ApiError.notFound("Application unavailable", "APP_UNAVAILABLE");
}

// Resolve each responsibility from one membership. A tenant owner's catalog right
// does not confer any access to records or other users' application environments.
export function actorFor(subject: Subject, app: Entry, membership: Membership | null): Actor {
  verified(subject);
  const { tenantId, appId, environment } = app.scope;
  if (!membership || !environments.some(value => value === environment) ||
      (membership.role === "OWNER" && !subject.tenantOwner) ||
      subject.tenantId !== tenantId || membership.tenantId !== tenantId ||
      membership.appId !== appId || membership.environment !== environment || membership.user_id !== subject.userId ||
      !roles.includes(membership.role) || (membership.role === "OWNER") !== (app.ownerId === subject.userId)) missing();
  return { userId: subject.userId, role: membership.role };
}

export function initializeApp(subject: Subject, input: { name: string; code: string; environment: Environment; manifest: unknown },
  binding?: Binding, existing?: { id: string; tenantId: number; ownerId: number; code: string }) {
  verified(subject);
  if (!subject.tenantOwner) throw ApiError.forbidden("Tenant owner required", "APP_OWNER_REQUIRED");
  if (!environments.includes(input.environment)) throw ApiError.badRequest("Unknown environment", "APP_ENVIRONMENT_INVALID");
  const { manifest } = importManifest(input.manifest);
  if (manifest.name !== input.name || manifest.code !== input.code) throw ApiError.badRequest("Inconsistent identity", "APP_IDENTITY_INVALID");
  if (existing && (existing.code !== input.code || existing.tenantId !== subject.tenantId || existing.ownerId !== subject.userId)) missing();
  const scope = { tenantId: subject.tenantId, appId: existing?.id ?? randomUUID(), code: manifest.code, environment: input.environment };
  const actor = { userId: subject.userId, role: "OWNER" as const };
  const app: Entry = { scope, ownerId: actor.userId, name: manifest.name, draft: null, revision: 0, active: null };
  app.draft = makeDraft(app, actor, 0, manifest, binding);
  app.revision = app.draft.lock_version;
  const owner: Membership = { tenantId: subject.tenantId, appId: scope.appId, environment: scope.environment,
    user_id: subject.userId, role: "OWNER" };
  return { app, owner };
}

export function assignRole(app: Entry, actor: Actor, target: { tenantId: number; userId: number; active: boolean },
  role: Exclude<AppRole, "OWNER"> | "NONE") {
  requireAction(actor.role, "manage");
  if (app.scope.tenantId !== target.tenantId || (role !== "NONE" && !target.active)) missing();
  if (role !== "NONE" && !roles.includes(role)) throw ApiError.badRequest("Invalid role", "APP_ROLE_INVALID");
  const draft = changeMember(app, actor, target.userId, role);
  const { tenantId, appId, environment } = app.scope;
  return { draft, member: role === "NONE" ? null : { tenantId, appId, environment, user_id: target.userId, role } };
}

export function summary(app: Entry, actor: Actor) {
  return { id: app.scope.appId, code: app.scope.code, name: app.name, environment: app.scope.environment,
    role: actor.role, owner_id: app.ownerId, active_release_id: app.active?.id ?? null };
}

export function workspace(app: Entry, actor: Actor, versions: Array<Pick<Version, "id" | "version" | "hash"> & {created_at: Date}>,
  members: Member[]) {
  const restricted = actor.role === "USER" || actor.role === "STEWARD";
  requireAction(actor.role, restricted ? "records" : "inspect");
  const draft = restricted ? null : app.draft;
  const active: ApplicationManifest | null = app.active ?
    restricted ? consumerManifest(app.active.manifest) : exportManifest(app.active.manifest) : null;
  return {
    app: summary(app, actor), active,
    draft: draft ? { manifest: exportManifest(draft.manifest), hash: draft.hash, lock_version: draft.lock_version,
      author_id: draft.author_id, reviewer_id: draft.reviewer_id } : null,
    diff: restricted ? null : describeDraft(app),
    releases: restricted ? [] : versions.map(({ id, version, hash, created_at }) => ({ id, version, hash, created_at })),
    members: actor.role === "OWNER" ? members.map(({ user_id, role }) => ({ user_id, role })) : [],
  };
}
