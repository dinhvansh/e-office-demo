import { Prisma } from "@prisma/client";
import { env } from "../../config/env";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { actorFor, assignRole, initializeApp, summary, workspace, type Entry, type Subject } from "./catalog";
import { resolveCandidate, type Binding, type Decision } from "./candidate";
import { makeDraft, publishDraft, restoreDraft, reviewDraft, type Actor, type Draft, type Member, type Version } from "./lifecycle";
import { exportManifest, importManifest } from "./manifest";
import { requireAction, type AppRole } from "./policy";
import { PostgresRecords } from "./record.postgres";
import { previewRecord, type RecordContext } from "./record.service";

type Tx = Prisma.TransactionClient;
type Session = Pick<Subject, "tenantId" | "userId" | "session">;
type Target = { appId: string; environment: string };
type Context = { tx: Tx; subject: Subject; actor: Actor; app: Entry; scope: Prisma.Sql };
const missing = () => ApiError.notFound("Application unavailable", "APP_UNAVAILABLE");

async function transaction<T>(session: Session, run: (tx: Tx, subject: Subject) => Promise<T>) {
  if (!session.session) throw ApiError.forbidden("Session required", "APP_SESSION_REQUIRED");
  const { tenantId, userId } = session;
  try {
    return await prisma.$transaction(async tx => {
      // Ownership transfers and account changes must not race an authorized operation.
      const users = await tx.$queryRaw<{ id: number }[]>`SELECT u.id FROM tenants t
        JOIN users u ON u.tenant_id=t.id WHERE t.id=${tenantId} AND u.id=${userId}
        AND t.status='active' AND u.status='active' FOR SHARE OF t,u`;
      if (!users.length) throw ApiError.forbidden("Active account required", "APP_SESSION_REQUIRED");
      const owners = await tx.$queryRaw<{ user_id: number }[]>`SELECT user_id FROM tenant_owners
        WHERE tenant_id=${tenantId} AND user_id=${userId} FOR SHARE`;
      return run(tx, { ...session, active: true, tenantOwner: !!owners.length });
    }, { timeout: 30000 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2002" || error.code === "P2034" || ["23505", "40001", "40P01"].includes(String(error.meta?.code)))) {
      throw ApiError.conflict("Duplicate or concurrent application change", "APP_CONFLICT");
    }
    throw error;
  }
}

function scoped(tenantId: number, { appId, environment }: Target) {
  return Prisma.sql`tenant_id=${tenantId} AND app_id=${appId}::uuid AND environment=${environment}`;
}

export function inApp<T>(session: Session, target: Target, write: boolean, run: (context: Context) => Promise<T>) {
  return transaction(session, async (tx, subject) => {
    const { tenantId, userId } = subject;
    const scope = scoped(tenantId, target);
    const [state] = await tx.$queryRaw<{ revision: number; active_release_id: string | null }[]>`
      SELECT revision,active_release_id FROM platform_app_environments WHERE ${scope}
      ${write ? Prisma.sql`FOR UPDATE` : Prisma.sql`FOR SHARE`}`;
    if (!state) throw missing();
    const [info] = await tx.$queryRaw<{ code: string; name: string; owner_id: number; role: AppRole }[]>`
      SELECT a.code,a.name,a.owner_id,m.role FROM platform_applications a JOIN platform_app_members m
      ON a.tenant_id=m.tenant_id AND a.id=m.app_id WHERE m.tenant_id=${tenantId}
      AND m.app_id=${target.appId}::uuid AND m.environment=${target.environment} AND m.user_id=${userId} FOR SHARE OF m`;
    if (!info) throw missing();
    const app: Entry = { scope: { tenantId, ...target, code: info.code }, ownerId: info.owner_id,
      name: info.name, revision: state.revision, draft: null, active: null };
    const actor = actorFor(subject, app, { tenantId, ...target, role: info.role, user_id: userId });
    if (state.active_release_id) {
      [app.active] = await tx.$queryRaw<Version[]>`SELECT id,version,hash,manifest FROM platform_app_releases
        WHERE ${scope} AND id=${state.active_release_id}::uuid`;
      if (!app.active) throw missing();
    }
    if (actor.role !== "USER" && actor.role !== "STEWARD") {
      const [draft] = await tx.$queryRaw<Draft[]>`SELECT manifest,hash,author_id,lock_version,reviewer_id,
        reviewed_hash,reviewed_version FROM platform_app_drafts WHERE ${scope}`;
      app.draft = draft ?? null;
    }
    return run({ tx, subject, actor, app, scope });
  });
}

async function dependencyAccess(tx: Tx, { tenantId, userId }: Subject) {
  const [setting] = await tx.$queryRaw<{ setting_value: unknown }[]>`SELECT setting_value FROM tenant_settings
    WHERE tenant_id=${tenantId} AND setting_key='dynamic_forms_enabled' FOR SHARE`;
  if (!(typeof setting?.setting_value === "boolean" ? setting.setting_value : env.DYNAMIC_FORMS_ENABLED === "true")) {
    throw ApiError.notFound("Dynamic Forms unavailable", "DYNAMIC_FORMS_DISABLED");
  }
  const grants = await tx.$queryRaw<{ resource: string }[]>`SELECT p.resource FROM user_roles ur
    JOIN roles r ON ur.role_id=r.id JOIN role_permissions rp ON r.id=rp.role_id
    JOIN permissions p ON p.id=rp.permission_id WHERE r.tenant_id=${tenantId} AND ur.user_id=${userId}
    AND p.action='read' AND p.resource IN ('document_types','document_type_release') FOR SHARE OF ur,rp,p`;
  if (new Set(grants.map(g => g.resource)).size !== 2) {
    throw ApiError.forbidden("Document metadata access required", "APP_DEPENDENCY_DENIED");
  }
}

export async function binding(tx: Tx, subject: Subject, raw: unknown) {
  const [dep] = importManifest(raw).dependencies;
  if (!dep) return undefined;
  await dependencyAccess(tx, subject);
  const [result] = await tx.$queryRaw<Binding[]>`SELECT r.id,r.tenant_id,r.document_type_id,r.status,r.version_no,
    r.dependency_manifest_json,r.release_hash,r.base_workflow_id,r.template_version_id,r.integration_mapping_version_id
    FROM document_type_releases r JOIN document_types d ON d.tenant_id=r.tenant_id AND d.id=r.document_type_id
    WHERE r.tenant_id=${subject.tenantId} AND r.id=${Number(dep.ref.slice(8))} AND r.status='PUBLISHED'
    AND d.is_active FOR SHARE OF r,d`;
  return result;
}

export function dependencies(session: Session) {
  return transaction(session, async (tx, subject) => {
    const eligible = await tx.$queryRaw<{ user_id: number }[]>`SELECT user_id FROM platform_app_members WHERE tenant_id=${subject.tenantId}
      AND user_id=${subject.userId} AND role='BUILDER' LIMIT 1 FOR SHARE`;
    if (!subject.tenantOwner && !eligible.length) throw missing();
    await dependencyAccess(tx, subject);
    return tx.$queryRaw`SELECT r.id,r.document_type_id,d.name,r.version_no,r.base_workflow_id IS NOT NULL AS workflow,
      r.template_version_id IS NOT NULL AS "documentTemplate",r.integration_mapping_version_id IS NOT NULL AS integration
      FROM document_type_releases r JOIN document_types d ON d.id=r.document_type_id AND d.tenant_id=r.tenant_id
      WHERE r.tenant_id=${subject.tenantId} AND r.status='PUBLISHED' AND d.is_active AND r.release_hash IS NOT NULL
      ORDER BY d.name,r.version_no DESC,r.id`;
  });
}

export function catalog(session: Session) {
  return transaction(session, async (tx, { tenantId, userId, tenantOwner }) => {
    const apps = await tx.$queryRaw`SELECT a.id,a.name,a.code,a.owner_id,m.environment,m.role,e.active_release_id
      FROM platform_app_members m JOIN platform_applications a ON a.tenant_id=m.tenant_id AND a.id=m.app_id
      JOIN platform_app_environments e ON e.tenant_id=m.tenant_id AND e.app_id=m.app_id AND e.environment=m.environment
      WHERE m.tenant_id=${tenantId} AND m.user_id=${userId} AND ((m.role='OWNER' AND a.owner_id=${userId}
      AND ${tenantOwner}) OR (m.role<>'OWNER' AND a.owner_id<>${userId})) ORDER BY a.code,m.environment`;
    return { apps, canCreate: tenantOwner };
  });
}

async function audit(tx: Tx, app: Entry, actorId: number, kind: string, metadata: object) {
  const { tenantId, appId, environment } = app.scope;
  await tx.$executeRaw`INSERT INTO platform_app_events (tenant_id,app_id,environment,actor_id,kind,metadata)
    VALUES (${tenantId},${appId}::uuid,${environment},${actorId},${kind},${JSON.stringify(metadata)}::jsonb)`;
}

async function saveDraft(tx: Tx, app: Entry, draft: Draft) {
  const { tenantId, appId, environment } = app.scope;
  await tx.$executeRaw`INSERT INTO platform_app_drafts
    (tenant_id,app_id,environment,manifest,hash,author_id,lock_version,reviewer_id,reviewed_hash,reviewed_version)
    VALUES (${tenantId},${appId}::uuid,${environment},${JSON.stringify(draft.manifest)}::jsonb,${draft.hash},
      ${draft.author_id},${draft.lock_version},${draft.reviewer_id},${draft.reviewed_hash},${draft.reviewed_version})
    ON CONFLICT (tenant_id,app_id,environment) DO UPDATE SET manifest=excluded.manifest,hash=excluded.hash,
      author_id=excluded.author_id,lock_version=excluded.lock_version,reviewer_id=excluded.reviewer_id,
      reviewed_hash=excluded.reviewed_hash,reviewed_version=excluded.reviewed_version`;
  await tx.$executeRaw`UPDATE platform_app_environments SET revision=${draft.lock_version} WHERE ${scoped(tenantId, app.scope)}`;
}

export function create(session: Session, input: Parameters<typeof initializeApp>[1]) {
  return transaction(session, async (tx, subject) => {
    if (!subject.tenantOwner) throw ApiError.forbidden("Tenant owner required", "APP_OWNER_REQUIRED");
    const { tenantId, userId } = subject;
    const [existing] = await tx.$queryRaw<{ id: string; tenantId: number; ownerId: number; code: string }[]>`
      SELECT id,tenant_id AS "tenantId",owner_id AS "ownerId",code FROM platform_applications
      WHERE tenant_id=${tenantId} AND code=${input.code} FOR UPDATE`;
    const { app } = initializeApp(subject, input, await binding(tx, subject, input.manifest), existing);
    const { appId, environment } = app.scope;
    if (!existing) await tx.$executeRaw`INSERT INTO platform_applications (id,tenant_id,code,name,owner_id)
      VALUES (${appId}::uuid,${tenantId},${app.scope.code},${app.name},${userId})`;
    await tx.$executeRaw`INSERT INTO platform_app_environments (tenant_id,app_id,environment)
      VALUES (${tenantId},${appId}::uuid,${environment})`;
    await tx.$executeRaw`INSERT INTO platform_app_members (tenant_id,app_id,environment,user_id,role)
      VALUES (${tenantId},${appId}::uuid,${environment},${userId},'OWNER')`;
    await saveDraft(tx, app, app.draft!);
    await audit(tx, app, userId, "created", { hash: app.draft!.hash });
    return summary(app, { role: "OWNER", userId });
  });
}

export async function open({ tx, app, actor, scope }: Context) {
  const studio = actor.role !== "USER" && actor.role !== "STEWARD";
  const versions = studio ? await tx.$queryRaw<Array<Pick<Version, "id" | "version" | "hash"> & { created_at: Date }>>`
    SELECT id,version,hash,created_at FROM platform_app_releases WHERE ${scope} ORDER BY version DESC` : [];
  const members = actor.role === "OWNER" ? await tx.$queryRaw<Member[]>`
    SELECT user_id,role FROM platform_app_members WHERE ${scope} ORDER BY user_id` : [];
  const data = workspace(app, actor, versions, members);
  if (!data.draft || !studio || app.scope.environment === "PROD") return data;
  const [proof] = await tx.$queryRaw<{ metadata: unknown }[]>`SELECT metadata FROM platform_app_events
    WHERE ${scope} AND kind='ai_checked' AND actor_id=${data.draft.author_id}
    AND metadata->>'outputHash'=${data.draft.hash}
    AND metadata->>'resultVersion'=${String(data.draft.lock_version)} ORDER BY created_at DESC LIMIT 1`;
  return proof ? { ...data, aiProof: proof.metadata } : data;
}

export async function download({ tx, app, actor }: Context) {
  requireAction(actor.role, "edit");
  const source = app.draft ?? app.active;
  if (!source) throw missing();
  await audit(tx, app, actor.userId, "exported", { hash: source.hash });
  return exportManifest(source.manifest);
}

export async function preview({ tx, subject, app, actor }: Context, input: { manifest: unknown; entity: string; values: unknown }) {
  requireAction(actor.role, "inspect");
  if (actor.role === "REVIEWER" || actor.role === "PUBLISHER") {
    const saved = app.draft ?? app.active;
    if (!saved || importManifest(saved.manifest).hash !== importManifest(input.manifest).hash) {
      throw ApiError.conflict("Reload the saved application", "APP_STALE_DRAFT");
    }
  }
  const candidate = resolveCandidate(app.scope, input.manifest, app.active?.manifest ?? null, await binding(tx, subject, input.manifest));
  return previewRecord(candidate.manifest, input.entity, input.values);
}

export async function members({ tx, subject, app, actor, scope }: Context,
  input: { user_id: number; role: Exclude<AppRole, "OWNER"> | "NONE" }) {
  requireAction(actor.role, "manage");
  const { tenantId, appId, environment } = app.scope;
  const [target] = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM users
    WHERE tenant_id=${subject.tenantId} AND id=${input.user_id} FOR SHARE`;
  if (!target) throw missing();
  const { draft, member } = assignRole(app, actor,
    { tenantId, userId: input.user_id, active: target.status === "active" }, input.role);
  if (member) {
    await tx.$executeRaw`INSERT INTO platform_app_members (tenant_id,app_id,environment,user_id,role)
      VALUES (${tenantId},${appId}::uuid,${environment},${member.user_id},${member.role})
      ON CONFLICT (tenant_id,app_id,environment,user_id) DO UPDATE SET role=excluded.role`;
  } else {
    await tx.$executeRaw`DELETE FROM platform_app_members WHERE ${scope} AND user_id=${input.user_id}`;
  }
  if (draft && draft !== app.draft) await saveDraft(tx, app, draft);
  await audit(tx, app, actor.userId, "membership_changed", input);
  return { changed: true };
}

async function persist(ctx: Context, draft: Draft, kind: string) {
  await saveDraft(ctx.tx, ctx.app, draft);
  const metadata = { hash: draft.hash, lock_version: draft.lock_version };
  await audit(ctx.tx, ctx.app, ctx.actor.userId, kind, metadata);
  return metadata;
}

export async function draft(ctx: Context, input: { manifest: unknown; lock_version: number; active_release_id?: string | null }) {
  requireAction(ctx.actor.role, "edit");
  if ((ctx.app.active?.id ?? null) !== input.active_release_id) {
    throw ApiError.conflict("Reload the active release before saving", "APP_STALE_RELEASE");
  }
  const { manifest } = importManifest(input.manifest);
  return persist(ctx, makeDraft(ctx.app, ctx.actor, input.lock_version, manifest,
    await binding(ctx.tx, ctx.subject, manifest)), "draft_saved");
}

export async function rollback(ctx: Context, input: { release_id: string; active_release_id: string | null; lock_version: number }) {
  requireAction(ctx.actor.role, "edit");
  const [previous] = await ctx.tx.$queryRaw<Version[]>`SELECT id,version,hash,manifest FROM platform_app_releases
    WHERE ${ctx.scope} AND id=${input.release_id}::uuid`;
  if (!previous || !input.active_release_id) throw missing();
  return persist(ctx, restoreDraft(ctx.app, ctx.actor, input.lock_version, input.active_release_id, previous,
    await binding(ctx.tx, ctx.subject, previous.manifest)), "rollback_prepared");
}

export async function review(ctx: Context, input: Decision) {
  requireAction(ctx.actor.role, "review");
  const dep = ctx.app.draft && await binding(ctx.tx, ctx.subject, ctx.app.draft.manifest);
  return persist(ctx, reviewDraft(ctx.app, ctx.actor, input, dep), "reviewed");
}

export async function publish({ tx, subject, app, actor, scope }: Context, input: Decision) {
  requireAction(actor.role, "publish");
  const { tenantId, appId, environment } = app.scope;
  const [reviewer] = await tx.$queryRaw<Member[]>`SELECT m.user_id,m.role FROM platform_app_members m
    JOIN users u ON u.tenant_id=m.tenant_id AND u.id=m.user_id WHERE m.tenant_id=${tenantId}
    AND m.app_id=${appId}::uuid AND m.environment=${environment} AND m.user_id=${app.draft?.reviewer_id ?? null}
    AND u.status='active' FOR SHARE OF m,u`;
  const dep = app.draft && await binding(tx, subject, app.draft.manifest);
  const release = publishDraft(app, actor, input, reviewer ?? null, dep);
  const [saved] = await tx.$queryRaw<{ id: string; version: number; hash: string }[]>`INSERT INTO platform_app_releases
    (tenant_id,app_id,environment,version,hash,manifest,pins,author_id,reviewer_id,published_by)
    VALUES (${tenantId},${appId}::uuid,${environment},${release.version},${release.hash},
      ${JSON.stringify(release.manifest)}::jsonb,${JSON.stringify(release.pins)}::jsonb,
      ${release.author_id},${release.reviewer_id},${release.published_by}) RETURNING id,version,hash`;
  await tx.$executeRaw`UPDATE platform_app_environments SET active_release_id=${saved.id}::uuid WHERE ${scope}`;
  await tx.$executeRaw`DELETE FROM platform_app_drafts WHERE ${scope}`;
  await audit(tx, app, actor.userId, "published", saved);
  return saved;
}

export function records({ app, actor, tx }: Context): RecordContext {
  requireAction(actor.role, "records");
  if (!app.active) throw missing();
  return { ...app.scope, ...actor, releaseId: app.active.id, manifest: app.active.manifest, repository: new PostgresRecords(tx) };
}
