import { prisma } from "../../config/prisma";

const errors = new Set([
  "FINAL_ARTIFACT_NOT_READY", "FINAL_ARTIFACT_HASH_MISMATCH", "INTEGRATION_CONNECTION_INVALID",
  "INTEGRATION_CONNECTION_NOT_ACTIVE", "INTEGRATION_CREATE_UNKNOWN_COMMIT", "INTEGRATION_DESTINATION_DENIED",
  "INTEGRATION_LOOKUP_NOT_FOUND", "INTEGRATION_LOOKUP_REQUIRED", "INTEGRATION_MAPPING_NOT_READY",
  "INTEGRATION_NETWORK_ERROR", "INTEGRATION_REFERENCE_MISMATCH", "INTEGRATION_REQUIRED_REFERENCE_MISSING",
  "INTEGRATION_RESPONSE_INVALID", "INTEGRATION_RESPONSE_TOO_LARGE", "INTEGRATION_SYNC_DEPENDENCY_INVALID",
]);
function safeError(code: string | null) {
  if (!code) return null;
  return errors.has(code) || /^INTEGRATION_HTTP_[45][0-9]{2}$/.test(code) ? code : "INTEGRATION_PROCESSING_FAILED";
}

export async function externalReferences(tenantId: number, documentId: number, syncRecordId?: number) {
  const rows = await prisma.integration_external_references.findMany({
    where: { tenant_id: tenantId, document_id: documentId, sync_record_id: syncRecordId },
    orderBy: { reference_key: "asc" }, take: 100,
    select: { id: true, reference_key: true, classification: true, reference_value: true },
  });
  return rows.map(row => ({
    id: row.id, reference_key: row.reference_key, classification: row.classification,
    reference_value: ["OPERATOR_ONLY", "USER_VISIBLE"].includes(row.classification) ? row.reference_value : "••••••",
  }));
}

export async function documentSyncStatus(tenantId: number, documentId: number) {
  const rows = await prisma.integration_sync_records.findMany({
    where: { tenant_id: tenantId, document_id: documentId },
    orderBy: [{ created_at: "desc" }, { id: "desc" }], take: 10,
    select: { id: true, status: true, attempt_count: true, last_error_code: true, updated_at: true },
  });
  if (!rows.length) return null;
  const [record, ...history] = rows.map(row => ({
    id: row.id, status: row.status, attempt_count: row.attempt_count, updated_at: row.updated_at,
    last_error_code: safeError(row.last_error_code),
  }));
  const [steps, references] = await Promise.all([
    prisma.integration_sync_steps.findMany({
      where: { tenant_id: tenantId, sync_record_id: record.id }, orderBy: { step_order: "asc" }, take: 10,
      select: { id: true, step_type: true, status: true, attempt_count: true, last_error_code: true },
    }),
    externalReferences(tenantId, documentId, record.id),
  ]);
  return { ...record, history, references, steps: steps.map(step => ({
    id: step.id, step_type: step.step_type, status: step.status, attempt_count: step.attempt_count,
    last_error_code: safeError(step.last_error_code),
  })) };
}
