import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { PERMISSION_CATALOG } from "./permission-catalog";

type Change =
  | { operation: "create"; name: string; description?: string; ids: number[] }
  | { operation: "permissions"; target: number; ids?: number[]; name?: string; description?: string }
  | { operation: "remove" | "delete"; target: number; ids: number[] }
  | { operation: "membership"; target: number; ids: number[] };

const catalog = new Set(PERMISSION_CATALOG.map(p => JSON.stringify([p.resource, p.action])));
const validId = (id: number) => Number.isSafeInteger(id) && id > 0 && id <= 2147483647;
const protectedName = /^(admin|super_admin|tenant owner|manager|user)$/i;
const ordered = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

type Tx = Prisma.TransactionClient;
class Denied extends Error {
  constructor(readonly event: Prisma.grant_eventsUncheckedCreateInput) { super("Grant change denied"); }
}

// Keep a policy denial after rolling back any related profile or account writes.
export async function grantTransaction<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(run);
  } catch (error) {
    if (!(error instanceof Denied)) throw error;
    await prisma.grant_events.create({ data: error.event });
    throw ApiError.forbidden("Grant change denied", "GRANT_DENIED");
  }
}

// Tenant-wide only. Never derive actor or tenant from a request body.
// Denials commit just the audit event. SQL failures roll back the entire write.
export async function applyGrantChange(tenant: number, actor: number, change: Change) {
  return grantTransaction(tx => applyGrantInTransaction(tx, tenant, actor, change));
}

export async function applyGrantInTransaction(tx: Tx, tenant: number, actor: number, change: Change) {
  const preserve = change?.operation === "permissions" && change.ids === undefined;
  if (!validId(tenant) || !validId(actor) || !change ||
      !["create", "permissions", "membership", "remove", "delete"].includes(change.operation) ||
      (!preserve && (!Array.isArray(change.ids) || change.ids.length > 500 || !change.ids.every(validId))) ||
      (change.operation === "remove" && change.ids.length !== 1) ||
      (change.operation === "delete" && change.ids.length !== 0) ||
      (change.operation !== "create" && !validId(change.target))) {
    throw ApiError.badRequest("Invalid grant request", "INVALID_GRANT");
  }
  const keys = change.operation === "create" ? ["operation", "name", "description", "ids"]
    : change.operation === "permissions" ? ["operation", "target", "name", "description", "ids"]
    : ["operation", "target", "ids"];
  if (Object.keys(change).some(key => !keys.includes(key))) {
    throw ApiError.badRequest("Unsupported grant scope or field", "INVALID_GRANT");
  }
  change = { ...change };
  const operation = change.operation;
  let after = ordered(change.ids ?? []);
  const [scope] = await tx.$queryRaw<{ id: number }[]>
    `SELECT id FROM tenants WHERE id = ${tenant} AND status = 'active' FOR UPDATE`;
  if (!scope) throw ApiError.forbidden("Tenant unavailable", "GRANT_DENIED");
  let target = change.operation === "create" ? null : change.target;
  let before: number[] = [];
  const finish = async (reason: string) => {
    const allowed = reason === "approved";
    const data = {
      tenant_id: tenant, actor_user_id: actor, operation, target_id: target,
      before_ids: before, after_ids: after, outcome: allowed ? "allow" : "deny", reason,
    };
    if (!allowed) throw new Denied(data);
    await tx.grant_events.create({ data });
    return target;
  };
  const [principal] = await tx.$queryRaw<{ id: number }[]>
    `SELECT id FROM users WHERE tenant_id = ${tenant} AND id = ${actor} AND status = 'active' FOR UPDATE`;
  if (!principal) return finish("inactive_or_unknown_actor");
  const capability = operation === "membership"
    ? { resource: "users", action: "manage_roles" }
    : { resource: "roles", action: operation === "create" ? "create" : operation === "delete" ? "delete" : "update" };
  const [editor] = await tx.$queryRaw<{ id: number }[]>`
    SELECT r.id FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    JOIN role_permissions rp ON rp.role_id = r.id JOIN permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = ${actor} AND r.tenant_id = ${tenant}
      AND p.resource = ${capability.resource} AND p.action = ${capability.action}
    ORDER BY r.id LIMIT 1 FOR SHARE OF ur, r, rp, p`;
  if (!editor) return finish("missing_editor_permission");

  let required = after;
  if (change.operation === "membership") {
    if (target === actor) return finish("self_assignment");
    const [recipient] = await tx.$queryRaw<{ status: string }[]>
      `SELECT status FROM users WHERE id = ${target} AND tenant_id = ${tenant} FOR UPDATE`;
    if (!recipient) return finish("invalid_recipient");
    before = ordered((await tx.user_roles.findMany({ where: { user_id: target } })).map(r => r.role_id));
    if (recipient.status !== "active" && after.some(id => !before.includes(id))) {
      return finish("invalid_recipient");
    }
    const all = ordered([...before, ...after]);
    if (all.length) await tx.$queryRaw`SELECT id FROM roles WHERE tenant_id = ${tenant}
      AND id = ANY(${all}::int[]) ORDER BY id FOR UPDATE`;
    const roles = await tx.roles.findMany({ where: { tenant_id: tenant, id: { in: all } },
      include: { role_permissions: true } });
    if (roles.length !== all.length) return finish("invalid_role");
    const changed = roles.filter(r => before.includes(r.id) !== after.includes(r.id));
    if (changed.some(r => r.is_system || protectedName.test(r.name.trim()))) {
      return finish("protected_role");
    }
    required = ordered(changed.flatMap(r => r.role_permissions.map(p => p.permission_id)));
    if (changed.some(r => after.includes(r.id) && !r.role_permissions.length)) return finish("unclassified_role");
  } else if (change.operation !== "create") {
    const [role] = await tx.$queryRaw<{ is_system: boolean; name: string }[]>
      `SELECT is_system, name FROM roles WHERE id = ${target} AND tenant_id = ${tenant} FOR UPDATE`;
    if (!role || role.is_system || protectedName.test(role.name.trim())) {
      return finish("protected_or_unknown_role");
    }
    if (await tx.user_roles.findFirst({ where: { role_id: target, OR: [
      { user_id: actor }, { user: { tenant_id: { not: tenant } } },
    ] } })) return finish("self_or_foreign_binding");
    before = ordered((await tx.role_permissions.findMany({ where: { role_id: target } })).map(p => p.permission_id));
    if (change.operation === "delete" && await tx.user_roles.count({ where: { role_id: target } })) {
      return finish("assigned_role");
    }
    if (change.operation === "permissions" && change.name !== undefined &&
        (typeof change.name !== "string" || !change.name.trim() || protectedName.test(change.name.trim()))) {
      return finish("invalid_name");
    }
    if (preserve) after = before;
    if (change.operation === "remove") after = before.filter(id => id !== change.ids[0]);
    const editsMetadata = change.operation === "permissions" &&
      (change.name !== undefined || change.description !== undefined);
    required = ordered([...before, ...after].filter(id => editsMetadata || before.includes(id) !== after.includes(id)));
  } else if (typeof change.name !== "string" || !change.name.trim() ||
    protectedName.test(change.name.trim())) {
    return finish("invalid_name");
  }

  // Lock before checking wall time so a revocation or expiry during a wait takes effect.
  const grants = await tx.$queryRaw<{ permission_id: number; resource: string; action: string }[]>`
    SELECT a.permission_id, p.resource, p.action FROM grant_authorities a
    JOIN permissions p ON p.id = a.permission_id
    WHERE a.tenant_id = ${tenant} AND a.user_id = ${actor}
    ORDER BY a.permission_id FOR SHARE OF a, p`;
  const valid = await tx.$queryRaw<{ permission_id: number }[]>`
    SELECT permission_id FROM grant_authorities WHERE tenant_id = ${tenant} AND user_id = ${actor}
    AND expires_at > (clock_timestamp() AT TIME ZONE 'UTC')`;
  const live = new Set(valid.map(p => p.permission_id));
  const delegated = new Set(grants.filter(p => live.has(p.permission_id) &&
    catalog.has(JSON.stringify([p.resource, p.action]))).map(p => p.permission_id));
  if (required.some(id => !delegated.has(id))) return finish("outside_ceiling");

  if (change.operation === "create") {
    const role = await tx.roles.create({ data: {
      tenant_id: tenant, name: change.name.trim(), description: change.description, is_system: false,
      role_permissions: { create: after.map(permission_id => ({ permission_id })) },
    } });
    target = role.id;
  } else if (change.operation === "delete") {
    await tx.roles.delete({ where: { id: target, tenant_id: tenant, is_system: false } });
  } else if (change.operation === "permissions" || change.operation === "remove") {
    if (change.operation === "permissions" && (change.name !== undefined || change.description !== undefined)) {
      await tx.roles.update({ where: { id: target, tenant_id: tenant, is_system: false },
        data: { name: change.name?.trim(), description: change.description } });
    }
    await tx.role_permissions.deleteMany({ where: { role_id: target, permission_id: { notIn: after } } });
    const added = after.filter(id => !before.includes(id));
    if (added.length) await tx.role_permissions.createMany({ data: added.map(permission_id => ({ role_id: target, permission_id })) });
  } else {
    await tx.user_roles.deleteMany({ where: { user_id: target, role_id: { notIn: after } } });
    const added = after.filter(id => !before.includes(id));
    if (added.length) await tx.user_roles.createMany({ data: added.map(role_id => ({ user_id: target, role_id })) });
  }
  return finish("approved");
}
