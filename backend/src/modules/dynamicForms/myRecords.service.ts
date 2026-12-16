import { FormInstanceStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";

const groups = {
  drafts: ["DRAFT"],
  processing: ["GENERATION_PENDING", "GENERATING", "READY", "GENERATION_FAILED"],
  materialized: ["MATERIALIZED"],
  closed: ["SUPERSEDED", "CANCELLED"],
} satisfies Record<string, FormInstanceStatus[]>;

export const myRecordFilters = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  view: z.enum(["all", "drafts", "processing", "materialized", "closed"]).default("all"),
  q: z.string().trim().max(100).default(""),
}).strict();

const metadata = {
  id: true, lock_version: true, status: true, revision_no: true, created_at: true, updated_at: true,
  document_type: { select: { name: true, code: true } },
  release: { select: { version_no: true } },
} satisfies Prisma.form_instancesSelect;

export async function listMyRecords(tenantId: number, userId: number, filters: z.infer<typeof myRecordFilters>) {
  const { page, view, q } = filters;
  const where: Prisma.form_instancesWhereInput = { tenant_id: tenantId, owner_id: userId };
  if (view !== "all") where.status = { in: groups[view] };
  if (q) {
    const contains = { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
    where.OR = [{ document_type: { name: contains } }, { document_type: { code: contains } }];
    const id = Number(q.replace(/^#/, ""));
    if (Number.isInteger(id) && id > 0 && id <= 2147483647) where.OR.push({ id });
  }
  const limit = 10;
  const [items, total] = await prisma.$transaction([
    prisma.form_instances.findMany({ where, select: metadata, orderBy: [{ updated_at: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit, take: limit }),
    prisma.form_instances.count({ where }),
  ], { isolationLevel: "RepeatableRead" });
  return { items, page, total, totalPages: Math.ceil(total / limit) };
}

export async function getMyRecord(tenantId: number, userId: number, id: number) {
  const record = await prisma.form_instances.findFirst({
    where: { id, tenant_id: tenantId, owner_id: userId },
    select: {
      ...metadata, document_id: true, materialized_at: true, cancelled_at: true,
      generation_runs: {
        where: { tenant_id: tenantId }, orderBy: [{ created_at: "desc" }, { id: "desc" }], take: 10,
        select: { id: true, created_at: true, purpose: true, status: true, output_page_count: true },
      },
    },
  });
  if (!record) throw ApiError.notFound("Record not found", "FORM_INSTANCE_NOT_FOUND");
  return record;
}
