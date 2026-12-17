import { prisma, type DbClient } from '../../config/prisma';
import { ApiError } from '../../core/errors/api-error';
import { Prisma, type numbering_rules } from '@prisma/client';


export const numberingRepository = {
  async findByDocumentType(tenantId: number, documentTypeId: number, db: DbClient = prisma) {
    return db.numbering_rules.findUnique({
      where: {
        tenant_id_document_type_id: {
          tenant_id: tenantId,
          document_type_id: documentTypeId,
        },
      },
      include: {
        document_type: true,
      },
    });
  },

  async findById(id: number, tenantId: number) {
    return prisma.numbering_rules.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        document_type: true,
      },
    });
  },

  async create(data: Prisma.numbering_rulesUncheckedCreateInput) {
    return prisma.numbering_rules.create({
      data,
      include: {
        document_type: true,
      },
    });
  },

  async update(id: number, tenantId: number, data: Prisma.numbering_rulesUpdateInput) {
    const updated = await prisma.numbering_rules.updateMany({
      where: { id, tenant_id: tenantId },
      data,
    });
    if (updated.count !== 1) {
      throw ApiError.notFound('Numbering rule not found', 'NUMBERING_RULE_NOT_FOUND');
    }
    return prisma.numbering_rules.findFirstOrThrow({
      where: { id, tenant_id: tenantId },
      include: { document_type: true },
    });
  },

  async incrementNumberWithClient(id: number, tenantId: number, currentYear: number, db: DbClient): Promise<{ number: number; rule: numbering_rules }> {
    const rows = await db.$queryRaw<Array<{ id: number; tenant_id: number; document_type_id: number; pattern: string; reset_yearly: boolean; last_number: number; last_reset_year: number | null }>>`
      SELECT id, tenant_id, document_type_id, pattern, reset_yearly, last_number, last_reset_year
      FROM numbering_rules
      WHERE id = ${id} AND tenant_id = ${tenantId}
      FOR UPDATE
    `;
    const rule = rows[0];
    if (!rule) throw ApiError.notFound('Numbering rule not found', 'NUMBERING_RULE_NOT_FOUND');
    let nextNumber = rule.last_number + 1;
    const nextYear = rule.reset_yearly && rule.last_reset_year !== currentYear ? currentYear : rule.last_reset_year;
    if (rule.reset_yearly && rule.last_reset_year !== currentYear) nextNumber = 1;
    await db.numbering_rules.update({
      where: { id: rule.id, tenant_id: tenantId },
      data: { last_number: nextNumber, last_reset_year: nextYear },
    });
    const fullRule = await db.numbering_rules.findUniqueOrThrow({ where: { id: rule.id, tenant_id: tenantId }, include: { document_type: true } });
    return { number: nextNumber, rule: fullRule };
  },

  async incrementNumber(id: number, tenantId: number, currentYear: number): Promise<{ number: number; rule: numbering_rules }> {
    return prisma.$transaction((tx) => this.incrementNumberWithClient(id, tenantId, currentYear, tx));
  },

  async findAll(tenantId: number) {
    return prisma.numbering_rules.findMany({
      where: { tenant_id: tenantId },
      include: {
        document_type: true,
      },
      orderBy: { created_at: 'desc' },
    });
  },
};
