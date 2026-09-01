import type { Prisma } from "@prisma/client";
import type { DbClient } from "../../config/prisma";
import { canonicalizeJson, asInputJson } from "./canonicalJson";

export type DynamicFormAuditInput = {
  tenantId: number;
  aggregateType: string;
  aggregateId: string | number;
  event: string;
  actorId?: number | null;
  metadata?: unknown;
  beforeHash?: string | null;
  afterHash?: string | null;
};

export const dynamicFormAuditService = {
  async record(db: DbClient, input: DynamicFormAuditInput) {
    const metadata = canonicalizeJson(input.metadata ?? {}).value;
    return db.dynamic_form_audit_events.create({
      data: {
        tenant_id: input.tenantId,
        aggregate_type: input.aggregateType,
        aggregate_id: String(input.aggregateId),
        event: input.event,
        actor_id: input.actorId ?? null,
        metadata_json: asInputJson(metadata),
        before_hash: input.beforeHash ?? null,
        after_hash: input.afterHash ?? null,
      } satisfies Prisma.dynamic_form_audit_eventsUncheckedCreateInput,
    });
  },
};
