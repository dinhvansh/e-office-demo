import { z } from "zod";
import { prisma } from "../../config/prisma";
import { documentPermissionResolverService } from "../authorization/document-permission-resolver.service";

export const workspaceQuery = z.object({
  projection: z.literal("workspace"), search: z.string().trim().min(1).max(100),
}).strict();

// The documents router enforces documents:read. Resolve row permissions before
// matching metadata, so neither snippets nor result limits include hidden rows.
export async function searchMetadata(tenantId: number, userId: number, search: string) {
  const matches: { id: number; title: string | null; document_number: string | null }[] = [];
  const contains = { contains: search.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
  let before: number | undefined;
  const batchSize = 200;
  while (matches.length < 8) {
    const batch = await prisma.documents.findMany({
      where: { tenant_id: tenantId, archived_at: null, id: { lt: before } },
      select: {
        id: true, owner_id: true, department_id: true, document_type_id: true, status: true,
        confidential_level: true, visibility_scope: true, department: { select: { code: true } },
      },
      orderBy: { id: "desc" }, take: batchSize,
    });
    if (!batch.length) break;
    const decisions = await documentPermissionResolverService.resolveDocumentPermissionsBatch(userId, tenantId, batch);
    const ids = batch.filter(row => decisions.get(row.id)?.canView).map(row => row.id);
    if (ids.length) {
      matches.push(...await prisma.documents.findMany({
        where: { tenant_id: tenantId, archived_at: null, id: { in: ids },
          OR: [{ title: contains }, { document_number: contains }] },
        orderBy: { id: "desc" }, take: 8 - matches.length,
        select: { id: true, title: true, document_number: true },
      }));
    }
    if (batch.length < batchSize) break;
    before = batch[batch.length - 1].id;
  }
  return matches;
}
