import bcrypt from "bcryptjs";
import { isPublicDemoEmail } from "../auth/demo-access";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";

type Tx = Prisma.TransactionClient;

// Serialize membership changes and account lifecycle writes, including an empty owner set.
export async function lockOwnerSet(tx: Tx, tenantId: number) {
  const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM tenants WHERE id = ${tenantId} AND status = 'active' FOR UPDATE`;
  if (!rows.length) throw ApiError.notFound("Tenant not found", "TENANT_NOT_FOUND");
}

async function activeMember(tx: Tx, tenantId: number, userId: number) {
  const member = await tx.users.findFirst({
    where: { id: userId, tenant_id: tenantId, status: "active" }, select: { id: true },
  });
  if (!member) throw ApiError.conflict("An active tenant member is required", "OWNER_MEMBER_REQUIRED");
}

async function record(tx: Tx, tenantId: number, userId: number, actor: number | null,
  action: "bootstrap" | "assign" | "remove") {
  await tx.tenant_owner_events.create({
    data: { tenant_id: tenantId, actor_user_id: actor, user_id: userId, action },
  });
}

// Only for trusted provisioning. It cannot appoint another owner on replay.
export async function initializeOwner(tx: Tx, tenantId: number, userId: number) {
  await lockOwnerSet(tx, tenantId);
  await activeMember(tx, tenantId, userId);
  const current = await tx.tenant_owners.findMany({ where: { tenant_id: tenantId } });
  if (current.some(row => row.user_id === userId)) return false;
  if (current.length || await tx.tenant_owner_events.findFirst({ where: { tenant_id: tenantId } })) {
    throw ApiError.conflict("Owner initialization is closed", "OWNER_INITIALIZED");
  }
  await tx.tenant_owners.create({ data: { tenant_id: tenantId, user_id: userId } });
  await record(tx, tenantId, userId, null, "bootstrap");
  return true;
}

// Internal only. A future adapter must supply the authenticated actor, never a body field.
export async function changeOwner(tenantId: number, actor: number, userId: number, action: "assign" | "remove") {
  return prisma.$transaction(async tx => {
    await lockOwnerSet(tx, tenantId);
    const owners = await tx.tenant_owners.findMany({
      where: { tenant_id: tenantId, user: { tenant_id: tenantId, status: "active" } },
      select: { user_id: true },
    });
    if (!owners.some(row => row.user_id === actor)) {
      throw ApiError.forbidden("Active Tenant Owner required", "OWNER_REQUIRED");
    }
    const key = { tenant_id: tenantId, user_id: userId };
    const binding = await tx.tenant_owners.findUnique({ where: { tenant_id_user_id: key } });
    if (action === "assign") {
      await activeMember(tx, tenantId, userId);
      if (binding) return;
      await tx.tenant_owners.create({ data: key });
    } else if (action === "remove") {
      if (!binding) return;
      if (!owners.some(row => row.user_id !== userId)) {
        throw ApiError.conflict("Keep at least one active Tenant Owner", "LAST_TENANT_OWNER");
      }
      await tx.tenant_owners.delete({ where: { tenant_id_user_id: key } });
    } else {
      throw ApiError.badRequest("Invalid ownership action");
    }
    await record(tx, tenantId, userId, actor, action);
  });
}

// Ordinary account management does not confer ownership-management authority.
export async function assertUnboundAccount(tx: Tx, tenantId: number, userId: number) {
  await lockOwnerSet(tx, tenantId);
  const owner = await tx.tenant_owners.findUnique({
    where: { tenant_id_user_id: { tenant_id: tenantId, user_id: userId } },
  });
  if (owner) throw ApiError.conflict("Transfer or remove ownership first", "OWNER_TRANSFER_REQUIRED");
}

export async function transferOwner(tenantId: number, actor: number, successor: number, password: string) {
  const denied = () => ApiError.forbidden("Owner confirmation failed", "OWNER_CONFIRMATION_FAILED");
  const source = await prisma.users.findFirst({
    where: { id: actor, tenant_id: tenantId, status: "active" },
    select: { password_hash: true, email: true },
  });
  if (!source || isPublicDemoEmail(source.email) || !await bcrypt.compare(password, source.password_hash)) {
    throw denied();
  }
  if (actor === successor) throw ApiError.badRequest("Choose a different member", "OWNER_SELF_TRANSFER");
  await prisma.$transaction(async tx => {
    await lockOwnerSet(tx, tenantId);
    const users = await tx.$queryRaw<{ id: number; email: string; password_hash: string }[]>
      `SELECT id, email, password_hash FROM users WHERE tenant_id = ${tenantId}
       AND id IN (${actor}, ${successor}) AND status = 'active' ORDER BY id FOR UPDATE`;
    const sender = users.find(row => row.id === actor);
    const recipient = users.find(row => row.id === successor);
    const oldKey = { tenant_id: tenantId, user_id: actor };
    const newKey = { tenant_id: tenantId, user_id: successor };
    if (!sender || sender.password_hash !== source.password_hash || isPublicDemoEmail(sender.email)
      || !await tx.tenant_owners.findUnique({ where: { tenant_id_user_id: oldKey } })) throw denied();
    if (!recipient || isPublicDemoEmail(recipient.email)
      || await tx.tenant_owners.findUnique({ where: { tenant_id_user_id: newKey } })) {
      throw ApiError.conflict("Choose an eligible tenant member", "OWNER_MEMBER_REQUIRED");
    }
    await tx.tenant_owners.create({ data: newKey });
    await record(tx, tenantId, successor, actor, "assign");
    await tx.tenant_owners.delete({ where: { tenant_id_user_id: oldKey } });
    await record(tx, tenantId, actor, actor, "remove");
  });
}
