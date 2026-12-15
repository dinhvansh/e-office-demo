import { createHash, createPublicKey, verify } from "node:crypto";
import { z } from "zod";
import { env } from "../../config/env";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { isPublicDemoEmail } from "../auth/demo-access";
import { lockOwnerSet } from "./tenant-owner.service";

const id = z.number().int().positive().max(2147483647);
const signature = z.string().regex(/^[A-Za-z0-9_-]{86}$/);
const request = z.object({
  audience: z.string().regex(/^[A-Za-z0-9._-]{1,80}$/),
  tenant: id, successor: id, lastEvent: id,
  owners: z.array(id).max(100),
  ticket: z.string().regex(/^[A-Z][A-Z0-9-]{2,63}$/),
  reason: z.enum(["lost_binding", "inactive_owners"]),
  issued: z.number().int().positive().safe(), expires: z.number().int().positive().safe(),
  maker: signature, checker: signature,
}).strict();

const denied = () => ApiError.forbidden("Recovery authorization rejected", "RECOVERY_DENIED");
const stale = () => ApiError.conflict("Recovery state changed", "RECOVERY_STALE");

function checkSignature(encoded: string, proof: string, bytes: Buffer) {
  try {
    const key = createPublicKey({ key: Buffer.from(encoded, "base64"), format: "der", type: "spki" });
    const der = key.export({ format: "der", type: "spki" });
    if (key.asymmetricKeyType !== "ed25519" || der.toString("base64") !== encoded ||
        !verify(null, bytes, key, Buffer.from(proof, "base64url"))) throw denied();
    return createHash("sha256").update(der).digest("hex");
  } catch {
    throw denied();
  }
}

// Internal recovery only. Neither signer nor any key is supplied by an HTTP caller.
export async function recoverOwner(input: unknown) {
  const maker = env.OWNER_RECOVERY_MAKER_KEY;
  const checker = env.OWNER_RECOVERY_CHECKER_KEY;
  if (!maker || !checker || !env.OWNER_RECOVERY_AUDIENCE || !env.OWNER_RECOVERY_TENANT_ID) throw denied();
  const parsed = request.safeParse(input);
  if (!parsed.success) throw denied();
  const r = parsed.data;
  if (r.audience !== env.OWNER_RECOVERY_AUDIENCE || String(r.tenant) !== env.OWNER_RECOVERY_TENANT_ID ||
      r.expires <= r.issued || r.expires - r.issued > 900 ||
      r.reason !== (r.owners.length ? "inactive_owners" : "lost_binding")) throw denied();
  const bytes = Buffer.from(JSON.stringify(["eoffice.owner.recover.v1", r.audience, r.tenant,
    r.successor, r.lastEvent, r.owners, r.ticket, r.reason, r.issued, r.expires]));
  const proposedBy = checkSignature(maker, r.maker, bytes);
  const approvedBy = checkSignature(checker, r.checker, bytes);
  if (proposedBy === approvedBy) throw denied();

  await prisma.$transaction(async tx => {
    await lockOwnerSet(tx, r.tenant);
    const last = await tx.tenant_owner_events.findFirst({
      where: { tenant_id: r.tenant }, orderBy: { id: "desc" }, select: { id: true },
    });
    if (!last || last.id !== r.lastEvent) throw stale();
    const owners = await tx.tenant_owners.findMany({
      where: { tenant_id: r.tenant }, select: { user_id: true }, orderBy: { user_id: "asc" },
    });
    if (owners.length !== r.owners.length || owners.some((o, i) => o.user_id !== r.owners[i])) throw stale();
    const ids = [...r.owners, r.successor];
    const members = await tx.$queryRaw<{ id: number; status: string | null; email: string }[]>
      `SELECT id, status, email FROM users WHERE tenant_id = ${r.tenant}
       AND id = ANY(${ids}::int[]) ORDER BY id FOR UPDATE`;
    const successor = members.find(m => m.id === r.successor);
    if (members.length !== ids.length || successor?.status !== "active" || isPublicDemoEmail(successor.email)
      || members.some(m => m.id !== r.successor && m.status !== "inactive")) throw stale();

    // Use the database clock after waiting for all tenant and member locks.
    const [clock] = await tx.$queryRaw<{ now: number }[]>
      `SELECT floor(extract(epoch FROM clock_timestamp()))::float8 AS now`;
    if (clock.now < r.issued || clock.now >= r.expires) throw denied();
    await tx.tenant_owners.create({ data: { tenant_id: r.tenant, user_id: r.successor } });
    await tx.tenant_owner_events.create({ data: {
      tenant_id: r.tenant, user_id: r.successor, action: "recover",
      recovery: { ticket: r.ticket, reason: r.reason, proposedBy, approvedBy, lastEvent: r.lastEvent,
        audience: r.audience, issued: r.issued, expires: r.expires, owners: r.owners,
        digest: createHash("sha256").update(bytes).digest("hex") },
    } });
    // Remove dormant bindings so reactivating an old account cannot silently restore ownership.
    if (r.owners.length) {
      const removed = await tx.tenant_owners.deleteMany({ where: { tenant_id: r.tenant, user_id: { in: r.owners } } });
      if (removed.count !== r.owners.length) throw stale();
      await tx.tenant_owner_events.createMany({ data: r.owners.map(user_id => ({
        tenant_id: r.tenant, user_id, action: "remove", recovery: { ticket: r.ticket, lastEvent: r.lastEvent },
      })) });
    }
  });
}
