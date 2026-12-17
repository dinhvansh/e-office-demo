import { approvedDestination } from "./integrationDestination";
import crypto from "node:crypto";
import { prisma, type DbClient } from "../../config/prisma";
import { env } from "../../config/env";
import { ApiError } from "../../core/errors/api-error";
import { asInputJson, canonicalizeJson } from "./canonicalJson";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";
import { integrationConnector, type IntegrationConnectionConfig } from "./integrationSync.service";
import { compileReferenceSourceConfig, parseReferenceDataPage } from "./referenceData.compiler";

const SOURCE_KEY = /^[A-Z][A-Z0-9_]{1,63}$/;
const MAX_SYNC_ITEMS = 20_000;

type ReferenceDataEvent = { tenant_id?: number; integration_connection_id?: number; source_key?: string; sync_batch_id?: string; requested_by?: number };
type CatalogEntry = { key: string; type: string; reference_source?: string };
type ReferenceIssue = { field_key: string; code: string; message: string; row_index?: number };

function enabled() {
  if (env.ERP_INTEGRATION_ENABLED !== "true") throw ApiError.notFound("ERP Integration is not enabled", "ERP_INTEGRATION_DISABLED");
}

function read(root: unknown, key: string): unknown {
  let current = root;
  for (const segment of key.split(".")) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

function occurrences(userInput: unknown, fieldKey: string): Array<{ value: string; row_index?: number }> {
  const marker = "[].";
  const markerIndex = fieldKey.indexOf(marker);
  if (markerIndex < 0) {
    const value = read(userInput, fieldKey);
    return value === undefined || value === null || value === "" ? [] : [{ value: String(value) }];
  }
  const parentKey = fieldKey.slice(0, markerIndex);
  const childKey = fieldKey.slice(markerIndex + marker.length);
  const rows = read(userInput, parentKey);
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row, rowIndex) => {
    const value = read(row, childKey);
    return value === undefined || value === null || value === "" ? [] : [{ value: String(value), row_index: rowIndex }];
  });
}

function pagedPath(path: string, page: number, pageParam: string, sizeParam: string, pageSize: number) {
  const url = new URL(path, "https://configured.invalid");
  url.searchParams.set(pageParam, String(page));
  url.searchParams.set(sizeParam, String(pageSize));
  return `${url.pathname}${url.search}`;
}

async function pinnedConnection(tenantId: number, releaseId: number, db: DbClient = prisma) {
  if (env.ERP_INTEGRATION_ENABLED !== "true") return null;
  const release = await db.document_type_releases.findFirst({ where: { id: releaseId, tenant_id: tenantId }, select: { integration_mapping_version_id: true, document_type_id: true } });
  if (!release?.integration_mapping_version_id) return null;
  const mapping = await db.integration_mapping_versions.findFirst({ where: { id: release.integration_mapping_version_id, tenant_id: tenantId, document_type_id: release.document_type_id }, select: { integration_connection_id: true } });
  if (!mapping) return null;
  const connection = await db.integration_connections.findFirst({
    where: { id: mapping.integration_connection_id, tenant_id: tenantId, status: "ACTIVE" },
  });
  if (!connection?.base_url) return null;
  try {
    approvedDestination({ tenantId, connectionId: connection.id, baseUrl: connection.base_url, credentialReference: connection.credential_reference });
  } catch (error) {
    if (error instanceof ApiError && error.code === "INTEGRATION_DESTINATION_DENIED") return null;
    throw error;
  }
  return connection;
}

export const referenceDataService = {
  async enqueueSync(input: { tenantId: number; connectionId: number; sourceKey: string; actorId: number; idempotencyKey: string }) {
    enabled();
    if (!SOURCE_KEY.test(input.sourceKey)) throw ApiError.badRequest("Reference source key is invalid", "REFERENCE_DATA_SOURCE_INVALID");
    const [connection, actor] = await Promise.all([
      prisma.integration_connections.findFirst({ where: { id: input.connectionId, tenant_id: input.tenantId, status: "ACTIVE" } }),
      prisma.users.findFirst({ where: { id: input.actorId, tenant_id: input.tenantId, status: "active" }, select: { id: true } }),
    ]);
    if (!connection?.base_url) throw ApiError.conflict("Active Integration Connection is required", "REFERENCE_DATA_CONNECTION_INVALID");
    if (!actor) throw ApiError.forbidden("Active tenant actor is required", "TENANT_ACTOR_REQUIRED");
    const config = compileReferenceSourceConfig(connection.config_json, input.sourceKey);
    const batchId = crypto.createHash("sha256").update(`${input.tenantId}:${input.connectionId}:${input.sourceKey}:${input.idempotencyKey}`).digest("hex");
    const event = await prisma.outbox_events.create({ data: { tenant_id: input.tenantId, aggregate_type: "integration_reference_data", aggregate_id: `${input.connectionId}:${input.sourceKey}`, event_type: "REFERENCE_DATA_SYNC_REQUESTED", payload: { tenant_id: input.tenantId, integration_connection_id: input.connectionId, source_key: input.sourceKey, sync_batch_id: batchId, requested_by: input.actorId, expected_config_hash: config.config_hash }, deduplication_key: `reference-data-sync:${batchId}` } });
    return { event_id: event.id, sync_batch_id: batchId, source_key: input.sourceKey };
  },

  async process(eventTenantId: number | null, payload: ReferenceDataEvent & { expected_config_hash?: string }) {
    if (eventTenantId === null || payload.tenant_id !== eventTenantId || !payload.integration_connection_id || !payload.source_key || !payload.sync_batch_id || !SOURCE_KEY.test(payload.source_key)) throw ApiError.badRequest("Reference-data sync event is invalid", "REFERENCE_DATA_EVENT_INVALID");
    const connection = await prisma.integration_connections.findFirst({ where: { id: payload.integration_connection_id, tenant_id: eventTenantId, status: "ACTIVE" } });
    if (!connection?.base_url) throw ApiError.conflict("Reference-data Integration Connection is unavailable", "REFERENCE_DATA_CONNECTION_INVALID");
    const compiled = compileReferenceSourceConfig(connection.config_json, payload.source_key);
    if (payload.expected_config_hash && payload.expected_config_hash !== compiled.config_hash) throw ApiError.conflict("Reference-data config changed after enqueue", "REFERENCE_DATA_CONFIG_CHANGED");
    const items = new Map<string, ReturnType<typeof parseReferenceDataPage>["items"][number]>();
    const maximumPages = compiled.pagination?.max_pages ?? 1;
    try {
      for (let page = 1; page <= maximumPages; page += 1) {
        const operation = { ...compiled.operation, path: compiled.pagination ? pagedPath(compiled.operation.path, page, compiled.pagination.page_param, compiled.pagination.size_param, compiled.pagination.page_size) : compiled.operation.path };
        const response = await integrationConnector.call({ tenantId: eventTenantId, connectionId: connection.id, baseUrl: connection.base_url, credentialReference: connection.credential_reference, config: connection.config_json as IntegrationConnectionConfig, operation, fallbackMethod: "GET", refs: {}, idempotencyKey: `${payload.sync_batch_id}:${page}` });
        const parsed = parseReferenceDataPage(response, compiled);
        for (const item of parsed.items) {
          if (items.has(item.external_key)) throw ApiError.badRequest(`Reference key ${item.external_key} appears on multiple pages`, "REFERENCE_DATA_RESPONSE_INVALID");
          items.set(item.external_key, item);
        }
        if (items.size > MAX_SYNC_ITEMS) throw ApiError.badRequest("Reference-data sync exceeded the item limit", "REFERENCE_DATA_RESPONSE_INVALID");
        if (!parsed.has_more) break;
        if (page === maximumPages) throw ApiError.conflict("Reference-data sync reached the configured page limit before completion", "REFERENCE_DATA_PAGINATION_INCOMPLETE");
      }
    } catch (error) {
      await prisma.$transaction(async (tx) => dynamicFormAuditService.record(tx, { tenantId: eventTenantId, aggregateType: "integration_reference_data", aggregateId: `${connection.id}:${payload.source_key}`, event: "reference_data.sync_failed", actorId: payload.requested_by, metadata: { connection_id: connection.id, source_key: payload.source_key, sync_batch_id: payload.sync_batch_id, error_code: error instanceof ApiError ? error.code : "REFERENCE_DATA_CONNECTOR_FAILED" } }));
      throw error;
    }

    const now = new Date();
    return prisma.$transaction(async (tx) => {
      const current = await tx.integration_reference_data.findMany({ where: { tenant_id: eventTenantId, integration_connection_id: connection.id, source_key: payload.source_key }, select: { id: true, external_key: true, active: true, value_hash: true } });
      const currentByKey = new Map(current.map((item) => [item.external_key, item]));
      let created = 0; let updated = 0;
      for (const item of items.values()) {
        const existing = currentByKey.get(item.external_key);
        if (!existing) created += 1;
        else if (existing.value_hash !== item.value_hash || existing.active !== item.active) updated += 1;
        await tx.integration_reference_data.upsert({
          where: { tenant_id_integration_connection_id_source_key_external_key: { tenant_id: eventTenantId, integration_connection_id: connection.id, source_key: payload.source_key, external_key: item.external_key } },
          create: { tenant_id: eventTenantId, integration_connection_id: connection.id, source_key: payload.source_key, external_key: item.external_key, display_label: item.display_label, attributes_json: asInputJson(item.attributes), value_hash: item.value_hash, active: item.active, sync_batch_id: payload.sync_batch_id, source_updated_at: item.source_updated_at, synced_at: now, deactivated_at: item.active ? null : now },
          update: { display_label: item.display_label, attributes_json: asInputJson(item.attributes), value_hash: item.value_hash, active: item.active, sync_batch_id: payload.sync_batch_id, source_updated_at: item.source_updated_at, synced_at: now, deactivated_at: item.active ? null : now },
        });
      }
      const receivedKeys = [...items.keys()];
      const deactivated = await tx.integration_reference_data.updateMany({ where: { tenant_id: eventTenantId, integration_connection_id: connection.id, source_key: payload.source_key, active: true, ...(receivedKeys.length ? { external_key: { notIn: receivedKeys } } : {}) }, data: { active: false, sync_batch_id: payload.sync_batch_id, synced_at: now, deactivated_at: now } });
      const snapshotHash = canonicalizeJson([...items.values()].map((item) => ({ key: item.external_key, hash: item.value_hash })).sort((left, right) => left.key.localeCompare(right.key))).hash;
      await dynamicFormAuditService.record(tx, { tenantId: eventTenantId, aggregateType: "integration_reference_data", aggregateId: `${connection.id}:${payload.source_key}`, event: "reference_data.synced", actorId: payload.requested_by, afterHash: snapshotHash, metadata: { connection_id: connection.id, source_key: payload.source_key, sync_batch_id: payload.sync_batch_id, received: items.size, created, updated, deactivated: deactivated.count, config_hash: compiled.config_hash } });
      return { source_key: payload.source_key, sync_batch_id: payload.sync_batch_id, received: items.size, created, updated, deactivated: deactivated.count, snapshot_hash: snapshotHash };
    }, { timeout: 60_000 });
  },

  async listForInstance(input: { tenantId: number; instanceId: number; actorId: number; sourceKey: string; query?: string; cursor?: number; limit?: number }) {
    enabled();
    if (!SOURCE_KEY.test(input.sourceKey)) throw ApiError.badRequest("Reference source key is invalid", "REFERENCE_DATA_SOURCE_INVALID");
    const instance = await prisma.form_instances.findFirst({ where: { id: input.instanceId, tenant_id: input.tenantId, owner_id: input.actorId }, include: { form_schema_version: true } });
    if (!instance) throw ApiError.notFound("Form Instance not found", "FORM_INSTANCE_NOT_FOUND");
    const catalog = (instance.form_schema_version.compiled_schema_json as { field_catalog?: CatalogEntry[] } | null)?.field_catalog ?? [];
    if (!catalog.some((field) => field.type === "REFERENCE" && field.reference_source === input.sourceKey)) throw ApiError.forbidden("Reference source is not used by this Form Schema", "REFERENCE_DATA_SOURCE_DENIED");
    const connection = await pinnedConnection(input.tenantId, instance.document_type_release_id);
    if (!connection) throw ApiError.conflict("Pinned release has no Integration Connection for reference data", "REFERENCE_DATA_CONNECTION_MISSING");
    const compiled = compileReferenceSourceConfig(connection.config_json, input.sourceKey);
    const limit = Math.min(100, Math.max(1, input.limit ?? 30));
    const query = input.query?.trim().slice(0, 100);
    const rows = await prisma.integration_reference_data.findMany({ where: { tenant_id: input.tenantId, integration_connection_id: connection.id, source_key: input.sourceKey, active: true, ...(input.cursor ? { id: { gt: input.cursor } } : {}), ...(query ? { OR: [{ external_key: { contains: query, mode: "insensitive" } }, { display_label: { contains: query, mode: "insensitive" } }] } : {}) }, orderBy: { id: "asc" }, take: limit + 1 });
    const hasMore = rows.length > limit; const page = rows.slice(0, limit);
    const cutoff = Date.now() - compiled.max_age_seconds * 1000;
    return { items: page.map((row) => ({ id: row.id, value: row.external_key, label: row.display_label, attributes: row.attributes_json, source_updated_at: row.source_updated_at, synced_at: row.synced_at })), next_cursor: hasMore && page.length ? page[page.length - 1].id : null, stale: page.length === 0 || page.some(row => row.synced_at.getTime() <= cutoff), source_key: input.sourceKey };
  },

  async sourceStatus(tenantId: number, connectionId: number) {
    enabled();
    const connection = await prisma.integration_connections.findFirst({ where: { id: connectionId, tenant_id: tenantId } });
    if (!connection) throw ApiError.notFound("Integration Connection not found", "INTEGRATION_CONNECTION_NOT_FOUND");
    return prisma.integration_reference_data.groupBy({ by: ["source_key"], where: { tenant_id: tenantId, integration_connection_id: connectionId }, _count: { _all: true }, _max: { synced_at: true, source_updated_at: true } });
  },

  async resolveForRelease(input: { tenantId: number; releaseId: number; compiledSchema: unknown; userInput: unknown; db?: DbClient }) {
    const catalog = (input.compiledSchema as { field_catalog?: CatalogEntry[] } | null)?.field_catalog ?? [];
    const referenceFields = catalog.filter((field) => field.type === "REFERENCE" && field.reference_source?.startsWith("ERP_"));
    if (!referenceFields.length) return { references: {}, issues: [] as ReferenceIssue[] };
    const db = input.db ?? prisma;
    const connection = await pinnedConnection(input.tenantId, input.releaseId, db);
    const issues: ReferenceIssue[] = [];
    if (!connection) {
      for (const field of referenceFields) for (const occurrence of occurrences(input.userInput, field.key)) issues.push({ field_key: field.key, row_index: occurrence.row_index, code: "REFERENCE_DATA_CONNECTION_MISSING", message: `Reference source ${field.reference_source} is unavailable` });
      return { references: {}, issues };
    }
    const snapshots: Record<string, unknown> = {};
    for (const field of referenceFields) {
      const values = occurrences(input.userInput, field.key);
      if (!values.length) continue;
      let compiled;
      try { compiled = compileReferenceSourceConfig(connection.config_json, field.reference_source!); }
      catch {
        for (const occurrence of values) issues.push({ field_key: field.key, row_index: occurrence.row_index, code: "REFERENCE_DATA_CONFIG_INVALID", message: `Reference source ${field.reference_source} is not configured` });
        continue;
      }
      const keys = [...new Set(values.map((item) => item.value))];
      const rows = await db.integration_reference_data.findMany({ where: { tenant_id: input.tenantId, integration_connection_id: connection.id, source_key: field.reference_source!, external_key: { in: keys }, active: true } });
      const byKey = new Map(rows.map((row) => [row.external_key, row]));
      const resolved = values.flatMap((occurrence) => {
        const row = byKey.get(occurrence.value);
        if (!row) { issues.push({ field_key: field.key, row_index: occurrence.row_index, code: "REFERENCE_NOT_FOUND", message: `${field.reference_source} value is missing or inactive` }); return []; }
        if (row.synced_at.getTime() + compiled.max_age_seconds * 1000 <= Date.now()) {
          issues.push({ field_key: field.key, row_index: occurrence.row_index, code: "REFERENCE_DATA_STALE", message: `${field.reference_source} cache is stale` });
          return [];
        }
        return [{ ...(occurrence.row_index !== undefined ? { row_index: occurrence.row_index } : {}), source: field.reference_source, key: row.external_key, label: row.display_label, attributes: row.attributes_json, value_hash: row.value_hash, source_updated_at: row.source_updated_at?.toISOString() ?? null, synced_at: row.synced_at.toISOString() }];
      });
      snapshots[field.key] = field.key.includes("[]") ? resolved : resolved[0] ?? null;
    }
    return { references: canonicalizeJson(snapshots).value, issues };
  },
};
