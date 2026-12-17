import { connectionView, validateConnectionInput } from "./integrationConnection.policy";
import { approvedDestination } from "./integrationDestination";
import { ConfigVersionStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { ApiError } from "../../core/errors/api-error";
import { asInputJson, canonicalizeJson } from "./canonicalJson";
import { compileIntegrationMapping, parseExternalReferences } from "./integrationMapping.compiler";
import { integrationSyncService } from "./integrationSync.service";
import { compileReferenceSourceConfig } from "./referenceData.compiler";

function enabled() { if (env.ERP_INTEGRATION_ENABLED !== "true") throw ApiError.notFound("ERP Integration is not enabled", "ERP_INTEGRATION_DISABLED"); }
function assertConnectionReady(baseUrl: string | null | undefined, credentialReference: string, config: unknown) {
  if (!baseUrl) throw ApiError.badRequest("Active Integration Connection requires a base URL", "INTEGRATION_CONNECTION_INVALID");
  const url = new URL(baseUrl); if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || (env.NODE_ENV === "production" && url.protocol !== "https:")) throw ApiError.badRequest("Integration base URL is invalid", "INTEGRATION_CONNECTION_INVALID");
  if (!/^(?:none|env:[A-Z][A-Z0-9_]{2,100})$/.test(credentialReference)) throw ApiError.badRequest("Credential reference is invalid", "INTEGRATION_CONNECTION_INVALID");
  if (!config || typeof config !== "object" || Array.isArray(config)) throw ApiError.badRequest("Integration operation config is invalid", "INTEGRATION_CONNECTION_INVALID");
  const operations = (config as { operations?: Record<string, { path?: unknown; method?: unknown }> }).operations;
  for (const name of ["create", "lookup", "upload"]) {
    const operation = operations?.[name];
    if (!operation || typeof operation.path !== "string" || !operation.path.startsWith("/") || operation.path.startsWith("//") || operation.path.includes("..") || (operation.method !== undefined && !["GET", "POST", "PUT", "PATCH"].includes(String(operation.method).toUpperCase()))) throw ApiError.badRequest(`Integration ${name} operation is invalid`, "INTEGRATION_CONNECTION_INVALID");
  }
  const referenceSources = (config as { reference_data?: unknown }).reference_data;
  if (referenceSources !== undefined) {
    if (!referenceSources || typeof referenceSources !== "object" || Array.isArray(referenceSources)) throw ApiError.badRequest("Reference-data config is invalid", "INTEGRATION_CONNECTION_INVALID");
    for (const sourceKey of Object.keys(referenceSources as Record<string, unknown>)) compileReferenceSourceConfig(config, sourceKey);
  }
}
export const integrationAdminService = {
  async createConnection(input: { tenantId: number; actorId: number; name: string; connectorType: string; baseUrl?: string; credentialReference: string; config?: unknown }) {
    enabled();
    validateConnectionInput(input.baseUrl, input.credentialReference);
    if (!input.name.trim() || !/^[A-Z][A-Z0-9_]{1,63}$/.test(input.connectorType)) throw ApiError.badRequest("Invalid connector name or type", "INTEGRATION_CONNECTION_INVALID");
    const row = await prisma.integration_connections.create({ data: {
      tenant_id: input.tenantId, name: input.name.trim(), connector_type: input.connectorType, status: "DISABLED",
      base_url: input.baseUrl, credential_reference: input.credentialReference,
      config_json: asInputJson(canonicalizeJson(input.config ?? {}).value), created_by: input.actorId,
    } });
    return connectionView(row);
  },
  async listConnections(tenantId: number) {
    const rows = await prisma.integration_connections.findMany({ where: { tenant_id: tenantId }, orderBy: { created_at: "desc" } });
    return rows.map(connectionView);
  },
  async updateConnection(input: { tenantId: number; id: number; status?: "DISABLED" | "ACTIVE"; name?: string; baseUrl?: string | null; credentialReference?: string; config?: unknown }) {
    enabled();
    const connection = await prisma.integration_connections.findFirst({ where: { id: input.id, tenant_id: input.tenantId } });
    if (!connection) throw ApiError.notFound("Integration Connection not found", "INTEGRATION_CONNECTION_NOT_FOUND");
    const baseUrl = input.baseUrl;
    validateConnectionInput(baseUrl, input.credentialReference);
    if (input.name !== undefined && !input.name.trim()) throw ApiError.badRequest("Invalid connection name", "INTEGRATION_CONNECTION_INVALID");
    const nextBaseUrl = baseUrl === undefined ? connection.base_url : baseUrl;
    const nextCredential = input.credentialReference ?? connection.credential_reference;
    const nextConfig = input.config === undefined ? connection.config_json : input.config;
    if ((input.status ?? connection.status) === "ACTIVE") {
      assertConnectionReady(nextBaseUrl, nextCredential, nextConfig);
      approvedDestination({ tenantId: input.tenantId, connectionId: connection.id,
        baseUrl: nextBaseUrl!, credentialReference: nextCredential });
    }
    try {
      const row = await prisma.integration_connections.update({
        where: { id: connection.id, tenant_id: input.tenantId, updated_at: connection.updated_at },
        data: {
          status: input.status, name: input.name?.trim(), base_url: baseUrl,
          credential_reference: input.credentialReference,
          ...(input.config !== undefined ? { config_json: asInputJson(canonicalizeJson(input.config).value) } : {}),
        },
      });
      return connectionView(row);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        throw ApiError.conflict("Connection changed. Reload before editing", "INTEGRATION_CONNECTION_CHANGED");
      }
      throw error;
    }
  },
  async createMapping(input: { tenantId: number; actorId: number; documentTypeId: number; connectionId: number; requestMapping: unknown; responseMapping: unknown; contractVersion: string }) {
    enabled();
    return prisma.$transaction(async (tx) => {
      const [documentType, connection] = await Promise.all([tx.document_types.findFirst({ where: { id: input.documentTypeId, tenant_id: input.tenantId } }), tx.integration_connections.findFirst({ where: { id: input.connectionId, tenant_id: input.tenantId } })]);
      if (!documentType || !connection) throw ApiError.badRequest("Integration dependencies are invalid", "INTEGRATION_MAPPING_DEPENDENCY_INVALID");
      const latest = await tx.integration_mapping_versions.aggregate({ where: { tenant_id: input.tenantId, document_type_id: input.documentTypeId, integration_connection_id: input.connectionId }, _max: { version_no: true } });
      return tx.integration_mapping_versions.create({ data: { tenant_id: input.tenantId, document_type_id: input.documentTypeId, integration_connection_id: input.connectionId, version_no: (latest._max.version_no ?? 0) + 1, request_mapping_json: asInputJson(canonicalizeJson(input.requestMapping).value), response_mapping_json: asInputJson(canonicalizeJson(input.responseMapping).value), connector_contract_version: input.contractVersion } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },
  async validateMapping(input: { tenantId: number; id: number; actorId: number; expectedLockVersion: number }) {
    enabled();
    const mapping = await prisma.integration_mapping_versions.findFirst({ where: { id: input.id, tenant_id: input.tenantId, status: ConfigVersionStatus.DRAFT } });
    if (!mapping || mapping.lock_version !== input.expectedLockVersion) throw ApiError.conflict("Integration Mapping changed or is immutable", "INTEGRATION_MAPPING_LOCK_CONFLICT");
    const compiled = compileIntegrationMapping({ requestMapping: mapping.request_mapping_json, responseMapping: mapping.response_mapping_json, connectorContractVersion: mapping.connector_contract_version });
    const required = compiled.references.filter((item) => item.required).map((item) => item.key);
    const changed = await prisma.integration_mapping_versions.updateMany({ where: { id: mapping.id, tenant_id: input.tenantId, status: ConfigVersionStatus.DRAFT, lock_version: input.expectedLockVersion }, data: { response_mapping_json: asInputJson(canonicalizeJson({ references: compiled.references }).value), required_response_references_json: required, mapping_hash: compiled.mappingHash, lock_version: { increment: 1 } } });
    if (changed.count !== 1) throw ApiError.conflict("Integration Mapping changed during validation", "INTEGRATION_MAPPING_LOCK_CONFLICT");
    return { valid: true, mapping_hash: compiled.mappingHash, required_references: required };
  },
  async testResponseMapping(tenantId: number, id: number, sampleResponse: unknown) {
    enabled();
    const mapping = await prisma.integration_mapping_versions.findFirst({ where: { id, tenant_id: tenantId } }); if (!mapping) throw ApiError.notFound("Integration Mapping not found", "INTEGRATION_MAPPING_NOT_FOUND");
    const compiled = compileIntegrationMapping({ requestMapping: mapping.request_mapping_json, responseMapping: mapping.response_mapping_json, connectorContractVersion: mapping.connector_contract_version });
    return parseExternalReferences(sampleResponse, compiled.references).map(({ value_hash, ...reference }) => ({ ...reference, value_hash }));
  },
  listMappings(tenantId: number, documentTypeId?: number) { return prisma.integration_mapping_versions.findMany({ where: { tenant_id: tenantId, ...(documentTypeId ? { document_type_id: documentTypeId } : {}) }, orderBy: [{ document_type_id: "asc" }, { version_no: "desc" }] }); },
  async getMapping(tenantId: number, id: number) { const mapping = await prisma.integration_mapping_versions.findFirst({ where: { id, tenant_id: tenantId } }); if (!mapping) throw ApiError.notFound("Integration Mapping not found", "INTEGRATION_MAPPING_NOT_FOUND"); return mapping; },
  externalReferences(tenantId: number, documentId: number) { return prisma.integration_external_references.findMany({ where: { tenant_id: tenantId, document_id: documentId }, orderBy: { reference_key: "asc" } }); },
  async status(tenantId: number, documentId: number) {
    const record = await prisma.integration_sync_records.findFirst({ where: { tenant_id: tenantId, document_id: documentId }, orderBy: { created_at: "desc" } });
    if (!record) return null;
    const [steps, references] = await Promise.all([prisma.integration_sync_steps.findMany({ where: { tenant_id: tenantId, sync_record_id: record.id }, orderBy: { step_order: "asc" } }), prisma.integration_external_references.findMany({ where: { tenant_id: tenantId, sync_record_id: record.id }, orderBy: { reference_key: "asc" } })]);
    return { ...record, steps, references };
  },
  async retry(tenantId: number, id: number) {
    enabled();
    return prisma.$transaction(async (tx) => {
      const record = await tx.integration_sync_records.findFirst({ where: { id, tenant_id: tenantId, status: "RETRYABLE_FAILED" } });
      if (!record) throw ApiError.conflict("Sync record is not retryable", "INTEGRATION_RETRY_INVALID");
      const updated = await tx.integration_sync_records.update({ where: { id }, data: { status: "PENDING", next_attempt_at: new Date(), last_error_code: null, last_error_sanitized: null } });
      await tx.outbox_events.create({ data: { tenant_id: tenantId, aggregate_type: "integration_sync_record", aggregate_id: String(id), event_type: "ERP_DOCUMENT_SYNC_REQUESTED", payload: { sync_record_id: id, document_id: record.document_id }, deduplication_key: `erp-operator-retry:${id}:${Date.now()}` } });
      return updated;
    });
  },
  async reconcile(tenantId: number, id: number) {
    enabled();
    const record = await prisma.integration_sync_records.findFirst({ where: { id, tenant_id: tenantId, status: { in: ["UNKNOWN_COMMIT", "RECONCILIATION_REQUIRED"] } } });
    if (!record) throw ApiError.conflict("Sync record does not require reconciliation", "INTEGRATION_RECONCILIATION_INVALID");
    await prisma.outbox_events.create({ data: { tenant_id: tenantId, aggregate_type: "integration_sync_record", aggregate_id: String(id), event_type: "ERP_RECONCILIATION_REQUESTED", payload: { sync_record_id: id, document_id: record.document_id }, deduplication_key: `erp-operator-reconcile:${id}:${Date.now()}` } });
    return record;
  },
  enqueueDueReconciliation: integrationSyncService.enqueueDueReconciliation,
};
