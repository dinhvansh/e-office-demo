import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";

function statusCounts(rows: Array<{ status: string; _count: { _all: number } }>) {
  return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
}

function ageSeconds(value: Date | null | undefined, now: Date) {
  return value ? Math.max(0, Math.floor((now.getTime() - value.getTime()) / 1_000)) : null;
}

export const operationalDiagnosticsService = {
  async snapshot(tenantId: number) {
    const now = new Date();
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1_000);
    const [formDrafts, generationGroups, oldestGenerationPending, staleGenerationLeases, conditionEvaluated24h, conditionFailed24h, erpGroups, oldestErpReconciliation, unknownCommit, referenceGroups, completedWithoutErp, externalCreatedWithoutPdf, pausedEvents] = await Promise.all([
      prisma.form_instances.count({ where: { tenant_id: tenantId, status: "DRAFT" } }),
      prisma.document_generation_runs.groupBy({ by: ["status"], where: { tenant_id: tenantId }, _count: { _all: true } }),
      prisma.document_generation_runs.findFirst({ where: { tenant_id: tenantId, status: "PENDING" }, orderBy: { created_at: "asc" }, select: { created_at: true } }),
      prisma.document_generation_runs.count({ where: { tenant_id: tenantId, status: "PROCESSING", lease_expires_at: { lt: now } } }),
      prisma.dynamic_form_audit_events.count({ where: { tenant_id: tenantId, event: "workflow.condition_evaluated", created_at: { gte: dayAgo } } }),
      prisma.dynamic_form_audit_events.count({ where: { tenant_id: tenantId, event: "workflow.condition_failed", created_at: { gte: dayAgo } } }),
      prisma.integration_sync_records.groupBy({ by: ["status"], where: { tenant_id: tenantId }, _count: { _all: true } }),
      prisma.integration_sync_records.findFirst({ where: { tenant_id: tenantId, status: { in: ["RECONCILIATION_REQUIRED", "UNKNOWN_COMMIT"] } }, orderBy: { updated_at: "asc" }, select: { updated_at: true } }),
      prisma.integration_sync_records.count({ where: { tenant_id: tenantId, status: "UNKNOWN_COMMIT" } }),
      prisma.integration_reference_data.groupBy({ by: ["source_key"], where: { tenant_id: tenantId, active: true }, _count: { _all: true }, _max: { synced_at: true, source_updated_at: true } }),
      prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
        SELECT COUNT(*)::bigint AS count
        FROM documents d
        JOIN form_instances fi ON fi.document_id = d.id AND fi.tenant_id = d.tenant_id
        JOIN document_type_releases r ON r.id = fi.document_type_release_id AND r.tenant_id = fi.tenant_id
        WHERE d.tenant_id = ${tenantId}
          AND LOWER(d.status) = 'completed'
          AND r.integration_mapping_version_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM integration_sync_records sr
            WHERE sr.tenant_id = d.tenant_id AND sr.document_id = d.id
          )
      `),
      prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
        SELECT COUNT(*)::bigint AS count
        FROM integration_sync_records sr
        WHERE sr.tenant_id = ${tenantId}
          AND EXISTS (
            SELECT 1 FROM integration_sync_steps create_step
            WHERE create_step.tenant_id = sr.tenant_id
              AND create_step.sync_record_id = sr.id
              AND create_step.step_type = 'CREATE_EXTERNAL_DOCUMENT'
              AND create_step.status = 'COMPLETED'
          )
          AND NOT EXISTS (
            SELECT 1 FROM integration_sync_steps pdf_step
            WHERE pdf_step.tenant_id = sr.tenant_id
              AND pdf_step.sync_record_id = sr.id
              AND pdf_step.step_type = 'UPLOAD_FINAL_PDF'
              AND pdf_step.status = 'COMPLETED'
          )
      `),
      prisma.outbox_events.count({ where: { tenant_id: tenantId, status: "pending", event_type: { in: ["DOCUMENT_GENERATION_REQUESTED", "DOCUMENT_GENERATION_CLEANUP_REQUESTED", "ERP_DOCUMENT_SYNC_REQUESTED", "ERP_RECONCILIATION_REQUESTED", "REFERENCE_DATA_SYNC_REQUESTED"] } } }),
    ]);

    return {
      schema: "dynamic-form-operational-diagnostics/v1",
      generated_at: now.toISOString(),
      tenant_id: tenantId,
      forms: { draft_count: formDrafts },
      generation: { by_status: statusCounts(generationGroups), queue_oldest_age_seconds: ageSeconds(oldestGenerationPending?.created_at, now), stale_processing_lease_count: staleGenerationLeases },
      conditions: { evaluated_last_24h: conditionEvaluated24h, failed_last_24h: conditionFailed24h },
      erp: { by_status: statusCounts(erpGroups), reconciliation_oldest_age_seconds: ageSeconds(oldestErpReconciliation?.updated_at, now), unknown_commit_count: unknownCommit, completed_document_without_sync_count: Number(completedWithoutErp[0]?.count ?? 0), external_document_created_without_pdf_count: Number(externalCreatedWithoutPdf[0]?.count ?? 0) },
      reference_data: referenceGroups.sort((left, right) => left.source_key.localeCompare(right.source_key)).map((row) => ({ source_key: row.source_key, active_count: row._count._all, latest_sync_at: row._max.synced_at?.toISOString() ?? null, latest_source_update_at: row._max.source_updated_at?.toISOString() ?? null, cache_age_seconds: ageSeconds(row._max.synced_at, now) })),
      durable_events: { pending_new_capability_event_count: pausedEvents },
    };
  },
};
