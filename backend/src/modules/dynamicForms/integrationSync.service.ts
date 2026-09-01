import crypto from "node:crypto";
import { prisma, type DbClient } from "../../config/prisma";
import { env } from "../../config/env";
import { storageService } from "../../core/storage/storage.service";
import { readStoredFile } from "../../core/storage/fileStorage";
import { ApiError } from "../../core/errors/api-error";
import { canonicalizeJson } from "./canonicalJson";
import { compileIntegrationMapping, parseExternalReferences, renderIntegrationRequest } from "./integrationMapping.compiler";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";

export type IntegrationOperation = { method?: string; path?: string; timeout_ms?: number; idempotency_header?: string; content_mode?: "BINARY" | "BASE64_JSON"; body_field?: string };
export type IntegrationConnectionConfig = { operations?: { create?: IntegrationOperation; lookup?: IntegrationOperation; upload?: IntegrationOperation }; headers?: Record<string, string>; auth?: { scheme?: "BEARER" | "HEADER"; header?: string }; reference_data?: unknown };
type Loaded = Awaited<ReturnType<typeof loadSync>>;

class ConnectorError extends Error {
  constructor(message: string, readonly code: string, readonly kind: "PERMANENT" | "RETRYABLE" | "UNKNOWN_COMMIT" | "NOT_FOUND", readonly status?: number) { super(message); }
}

const retryAt = (attempt: number) => new Date(Date.now() + Math.min(60 * 60_000, 30_000 * 2 ** Math.min(attempt, 7)));
const hashJson = (value: unknown) => canonicalizeJson(value).hash;
const safeMethod = (value: string | undefined, fallback: string) => {
  const method = (value ?? fallback).toUpperCase();
  if (!["GET", "POST", "PUT", "PATCH"].includes(method)) throw ApiError.badRequest("Integration operation method is invalid", "INTEGRATION_CONNECTION_INVALID");
  return method;
};
const operationPath = (path: string | undefined, refs: Record<string, string>, idempotencyKey: string) => {
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.includes("..") || /[\r\n]/.test(path)) throw ApiError.badRequest("Integration operation path is invalid", "INTEGRATION_CONNECTION_INVALID");
  return path.replace(/\{([A-Z][A-Z0-9_]*|idempotency_key)\}/g, (_, key: string) => {
    const value = key === "idempotency_key" ? idempotencyKey : refs[key];
    if (!value) throw ApiError.conflict(`External reference ${key} is required by the operation path`, "INTEGRATION_REQUIRED_REFERENCE_MISSING");
    return encodeURIComponent(value);
  });
};
const responseJson = async (response: Response) => {
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > 5 * 1024 * 1024) throw new ConnectorError("ERP response exceeded the size limit", "INTEGRATION_RESPONSE_TOO_LARGE", "PERMANENT", response.status);
  const text = await response.text();
  if (text.length > 5 * 1024 * 1024) throw new ConnectorError("ERP response exceeded the size limit", "INTEGRATION_RESPONSE_TOO_LARGE", "PERMANENT", response.status);
  if (!text) return {};
  try { return JSON.parse(text) as unknown; } catch { throw new ConnectorError("ERP response was not valid JSON", "INTEGRATION_RESPONSE_INVALID", "PERMANENT", response.status); }
};

function connectionConfig(value: unknown): IntegrationConnectionConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw ApiError.badRequest("Integration connection config is invalid", "INTEGRATION_CONNECTION_INVALID");
  return value as IntegrationConnectionConfig;
}

function credentialHeaders(reference: string, config: IntegrationConnectionConfig) {
  if (reference === "none") return {};
  if (!/^env:[A-Z][A-Z0-9_]{2,100}$/.test(reference)) throw ApiError.conflict("Credential reference provider is not supported", "INTEGRATION_CREDENTIAL_UNAVAILABLE");
  const secret = process.env[reference.slice(4)];
  if (!secret) throw ApiError.conflict("Integration credential is unavailable", "INTEGRATION_CREDENTIAL_UNAVAILABLE");
  const auth = config.auth ?? { scheme: "BEARER" as const };
  if (auth.scheme === "HEADER") {
    const header = auth.header ?? "X-API-Key";
    if (!/^[A-Za-z0-9-]{1,80}$/.test(header)) throw ApiError.badRequest("Credential header is invalid", "INTEGRATION_CONNECTION_INVALID");
    return { [header]: secret };
  }
  return { Authorization: `Bearer ${secret}` };
}

async function callConnector(input: { baseUrl: string; credentialReference: string; config: IntegrationConnectionConfig; operation: IntegrationOperation; fallbackMethod: string; refs: Record<string, string>; idempotencyKey: string; body?: unknown; binary?: Buffer; createCall?: boolean }) {
  const base = new URL(input.baseUrl);
  if (env.NODE_ENV === "production" && base.protocol !== "https:") throw new ConnectorError("Production ERP URL must use HTTPS", "INTEGRATION_CONNECTION_INVALID", "PERMANENT");
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password) throw new ConnectorError("ERP base URL is invalid", "INTEGRATION_CONNECTION_INVALID", "PERMANENT");
  const path = operationPath(input.operation.path, input.refs, input.idempotencyKey);
  const url = new URL(path, base);
  if (url.origin !== base.origin) throw new ConnectorError("ERP operation escaped the configured host", "INTEGRATION_CONNECTION_INVALID", "PERMANENT");
  const method = safeMethod(input.operation.method, input.fallbackMethod);
  const configuredHeaders = input.config.headers ?? {};
  if (Object.keys(configuredHeaders).some((key) => !/^[A-Za-z0-9-]{1,80}$/.test(key) || /authorization|cookie|api-key/i.test(key))) throw new ConnectorError("Static integration headers contain a forbidden secret header", "INTEGRATION_CONNECTION_INVALID", "PERMANENT");
  const headers: Record<string, string> = { Accept: "application/json", ...configuredHeaders, ...credentialHeaders(input.credentialReference, input.config) };
  if (input.operation.idempotency_header) {
    if (!/^[A-Za-z0-9-]{1,80}$/.test(input.operation.idempotency_header)) throw new ConnectorError("Idempotency header is invalid", "INTEGRATION_CONNECTION_INVALID", "PERMANENT");
    headers[input.operation.idempotency_header] = input.idempotencyKey;
  }
  let body: BodyInit | undefined;
  if (input.binary) { headers["Content-Type"] = "application/pdf"; body = new Uint8Array(input.binary); }
  else if (input.body !== undefined && method !== "GET") { headers["Content-Type"] = "application/json"; body = JSON.stringify(input.body); }
  let response: Response;
  try {
    response = await fetch(url, { method, headers, body, redirect: "error", signal: AbortSignal.timeout(Math.min(120_000, Math.max(100, input.operation.timeout_ms ?? 30_000))) });
  } catch {
    throw new ConnectorError("ERP request outcome is unknown", input.createCall ? "INTEGRATION_CREATE_UNKNOWN_COMMIT" : "INTEGRATION_NETWORK_ERROR", input.createCall ? "UNKNOWN_COMMIT" : "RETRYABLE");
  }
  if (response.status === 404) throw new ConnectorError("ERP object was not found", "INTEGRATION_LOOKUP_NOT_FOUND", "NOT_FOUND", 404);
  if (response.status >= 200 && response.status < 300) return responseJson(response);
  if (response.status === 429 || response.status >= 500) throw new ConnectorError("ERP temporarily rejected the request", `INTEGRATION_HTTP_${response.status}`, "RETRYABLE", response.status);
  throw new ConnectorError("ERP permanently rejected the request", `INTEGRATION_HTTP_${response.status}`, "PERMANENT", response.status);
}

async function loadSync(tenantId: number, syncRecordId: number) {
  const record = await prisma.integration_sync_records.findFirst({ where: { id: syncRecordId, tenant_id: tenantId } });
  if (!record) throw ApiError.notFound("Integration sync record not found", "INTEGRATION_SYNC_NOT_FOUND");
  const [document, instance, mapping, connection, steps, referenceRows] = await Promise.all([
    prisma.documents.findFirst({ where: { id: record.document_id, tenant_id: tenantId } }),
    prisma.form_instances.findFirst({ where: { document_id: record.document_id, tenant_id: tenantId } }),
    prisma.integration_mapping_versions.findFirst({ where: { id: record.mapping_version_id, tenant_id: tenantId } }),
    prisma.integration_connections.findFirst({ where: { id: record.integration_connection_id, tenant_id: tenantId } }),
    prisma.integration_sync_steps.findMany({ where: { sync_record_id: record.id, tenant_id: tenantId }, orderBy: { step_order: "asc" } }),
    prisma.integration_external_references.findMany({ where: { sync_record_id: record.id, tenant_id: tenantId } }),
  ]);
  if (!document || !instance || !mapping || !connection) throw ApiError.conflict("Integration sync dependencies are missing", "INTEGRATION_SYNC_DEPENDENCY_INVALID");
  return { record, document, instance, mapping, connection, steps, referenceRows };
}

async function markFailure(loaded: Loaded, stepType: string, error: unknown) {
  const connector = error instanceof ConnectorError ? error : null;
  const apiCode = error instanceof ApiError ? error.code : undefined;
  const code = connector?.code ?? apiCode ?? "INTEGRATION_PROCESSING_FAILED";
  const requiredMissing = code === "INTEGRATION_REQUIRED_REFERENCE_MISSING" || code === "INTEGRATION_REFERENCE_MISMATCH";
  const stepStatus = connector?.kind === "UNKNOWN_COMMIT" ? "UNKNOWN_COMMIT" : connector?.kind === "PERMANENT" ? "PERMANENT_FAILED" : requiredMissing ? "RECONCILIATION_REQUIRED" : "RETRYABLE_FAILED";
  const recordStatus = stepStatus === "PERMANENT_FAILED" ? "PERMANENT_FAILED" : stepStatus === "UNKNOWN_COMMIT" ? "UNKNOWN_COMMIT" : stepStatus === "RECONCILIATION_REQUIRED" ? "RECONCILIATION_REQUIRED" : "RETRYABLE_FAILED";
  const message = connector?.message ?? (error instanceof Error ? error.message : "Integration processing failed");
  await prisma.$transaction(async (tx) => {
    await tx.integration_sync_steps.updateMany({ where: { tenant_id: loaded.record.tenant_id, sync_record_id: loaded.record.id, step_type: stepType }, data: { status: stepStatus, attempt_count: { increment: 1 }, last_error_code: code, last_error_sanitized: message.slice(0, 500), completed_at: new Date() } });
    await tx.integration_sync_records.update({ where: { id: loaded.record.id }, data: { status: recordStatus, attempt_count: { increment: 1 }, next_attempt_at: recordStatus === "RETRYABLE_FAILED" || recordStatus === "UNKNOWN_COMMIT" ? retryAt(loaded.record.attempt_count + 1) : null, last_error_code: code, last_error_sanitized: message.slice(0, 500) } });
    await dynamicFormAuditService.record(tx, { tenantId: loaded.record.tenant_id, aggregateType: "integration_sync_record", aggregateId: loaded.record.id, event: recordStatus === "RECONCILIATION_REQUIRED" || recordStatus === "UNKNOWN_COMMIT" ? "erp.reconciliation_required" : "erp.sync_failed", metadata: { document_id: loaded.document.id, step_type: stepType, error_code: code } });
    await tx.outbox_events.createMany({ data: [{ tenant_id: loaded.record.tenant_id, aggregate_type: "integration_sync_record", aggregate_id: String(loaded.record.id), event_type: recordStatus === "RECONCILIATION_REQUIRED" || recordStatus === "UNKNOWN_COMMIT" ? "ERP_RECONCILIATION_REQUIRED" : "ERP_SYNC_FAILED", payload: { sync_record_id: loaded.record.id, document_id: loaded.document.id, step_type: stepType, status: recordStatus, error_code: code }, deduplication_key: `erp-sync-state:${loaded.record.id}:${recordStatus}:${loaded.record.attempt_count + 1}` }], skipDuplicates: true });
  });
}

async function persistCreateResult(loaded: Loaded, response: unknown) {
  const compiled = compileIntegrationMapping({ requestMapping: loaded.mapping.request_mapping_json, responseMapping: loaded.mapping.response_mapping_json, connectorContractVersion: loaded.mapping.connector_contract_version });
  const refs = parseExternalReferences(response, compiled.references);
  const createStep = loaded.steps.find((step) => step.step_type === "CREATE_EXTERNAL_DOCUMENT")!;
  const persistStep = loaded.steps.find((step) => step.step_type === "PERSIST_EXTERNAL_REFERENCES")!;
  const responseHash = hashJson(response);
  await prisma.$transaction(async (tx) => {
    for (const reference of refs) {
      const existing = await tx.integration_external_references.findUnique({ where: { tenant_id_document_id_reference_key: { tenant_id: loaded.record.tenant_id, document_id: loaded.document.id, reference_key: reference.key } } });
      if (existing && existing.value_hash !== reference.value_hash) throw ApiError.conflict(`External reference ${reference.key} conflicts with the stored value`, "INTEGRATION_REFERENCE_MISMATCH");
      if (!existing) await tx.integration_external_references.create({ data: { tenant_id: loaded.record.tenant_id, document_id: loaded.document.id, sync_record_id: loaded.record.id, sync_step_id: persistStep.id, mapping_version_id: loaded.mapping.id, reference_key: reference.key, reference_value: reference.value, source_path: reference.source, classification: reference.classification, is_primary: reference.primary, value_hash: reference.value_hash } });
    }
    const externalId = refs.find((item) => item.canonical_target === "external_document_id")?.value;
    const externalNumber = refs.find((item) => item.canonical_target === "external_document_number")?.value;
    await tx.integration_sync_steps.updateMany({ where: { tenant_id: loaded.record.tenant_id, id: { in: [createStep.id, persistStep.id] } }, data: { status: "SUCCEEDED", response_hash: responseHash, completed_at: new Date(), last_error_code: null, last_error_sanitized: null } });
    await tx.integration_sync_records.update({ where: { id: loaded.record.id }, data: { status: "PROCESSING", external_document_id: externalId, external_document_number: externalNumber, last_error_code: null, last_error_sanitized: null } });
    await dynamicFormAuditService.record(tx, { tenantId: loaded.record.tenant_id, aggregateType: "integration_sync_record", aggregateId: loaded.record.id, event: "erp.external_references_persisted", metadata: { document_id: loaded.document.id, reference_keys: refs.map((item) => item.key), mapping_version_id: loaded.mapping.id } });
    await tx.outbox_events.createMany({ data: [{ tenant_id: loaded.record.tenant_id, aggregate_type: "integration_sync_record", aggregate_id: String(loaded.record.id), event_type: "ERP_REFERENCES_UPDATED", payload: { sync_record_id: loaded.record.id, document_id: loaded.document.id, reference_keys: refs.map((item) => item.key), mapping_version_id: loaded.mapping.id }, deduplication_key: `erp-references-updated:${loaded.record.id}:${responseHash}` }], skipDuplicates: true });
  });
}

export const integrationSyncService = {
  async enqueueCompletedDocument(input: { tenantId: number; documentId: number; triggerEventId: string; db?: DbClient }) {
    if (env.ERP_INTEGRATION_ENABLED !== "true") return null;
    const db = input.db ?? prisma;
    const document = await db.documents.findFirst({ where: { id: input.documentId, tenant_id: input.tenantId, status: "completed", signed_file_path: { not: null }, hash: { not: null } } });
    const instance = await db.form_instances.findFirst({ where: { tenant_id: input.tenantId, document_id: input.documentId } });
    if (!document || !instance) return null;
    const release = await db.document_type_releases.findFirst({ where: { id: instance.document_type_release_id, tenant_id: input.tenantId } });
    if (!release?.integration_mapping_version_id) return null;
    const mapping = await db.integration_mapping_versions.findFirst({ where: { id: release.integration_mapping_version_id, tenant_id: input.tenantId, trigger: "ON_COMPLETED" } });
    if (!mapping) return null;
    const connection = await db.integration_connections.findFirst({ where: { id: mapping.integration_connection_id, tenant_id: input.tenantId } });
    if (!connection) return null;
    const ready = Boolean(mapping.mapping_hash) && connection.status === "ACTIVE";
    const idempotencyKey = `erp-sync:${input.tenantId}:${input.documentId}:${mapping.id}`;
    const existing = await db.integration_sync_records.findUnique({ where: { tenant_id_idempotency_key: { tenant_id: input.tenantId, idempotency_key: idempotencyKey } } });
    if (existing) return existing;
    const record = await db.integration_sync_records.create({ data: { tenant_id: input.tenantId, document_id: input.documentId, integration_connection_id: connection.id, mapping_version_id: mapping.id, trigger_event_id: input.triggerEventId, idempotency_key: idempotencyKey, status: ready ? "PENDING" : "PAUSED", last_error_code: ready ? null : !mapping.mapping_hash ? "INTEGRATION_MAPPING_NOT_READY" : "INTEGRATION_CONNECTION_NOT_ACTIVE", last_error_sanitized: ready ? null : "Integration configuration requires operator action" } });
    await db.integration_sync_steps.createMany({ data: ["CREATE_EXTERNAL_DOCUMENT", "PERSIST_EXTERNAL_REFERENCES", "UPLOAD_FINAL_PDF"].map((step_type, index) => ({ tenant_id: input.tenantId, sync_record_id: record.id, step_type, step_order: index + 1 })) });
    if (ready) await db.outbox_events.create({ data: { tenant_id: input.tenantId, aggregate_type: "integration_sync_record", aggregate_id: String(record.id), event_type: "ERP_DOCUMENT_SYNC_REQUESTED", payload: { sync_record_id: record.id, document_id: input.documentId }, deduplication_key: `erp-sync-requested:${record.id}` } });
    return record;
  },

  async process(tenantId: number, syncRecordId: number, reconcile = false) {
    let loaded = await loadSync(tenantId, syncRecordId);
    if (loaded.record.status === "SYNCED" || loaded.record.status === "PERMANENT_FAILED" || loaded.record.status === "PAUSED") return;
    if (loaded.document.status !== "completed" || !loaded.document.signed_file_path || !loaded.document.hash) { await markFailure(loaded, "CREATE_EXTERNAL_DOCUMENT", ApiError.conflict("Final artifact is not ready", "FINAL_ARTIFACT_NOT_READY")); return; }
    if (loaded.connection.status !== "ACTIVE" || !loaded.connection.base_url) { await markFailure(loaded, "CREATE_EXTERNAL_DOCUMENT", new ConnectorError("Integration connection is not active", "INTEGRATION_CONNECTION_NOT_ACTIVE", "PERMANENT")); return; }
    const config = connectionConfig(loaded.connection.config_json);
    const operations = config.operations ?? {};
    const refs = Object.fromEntries(loaded.referenceRows.map((item) => [item.reference_key, item.reference_value]));
    const system = { document: { id: loaded.document.id, document_number: loaded.document.document_number, title: loaded.document.title, sha256: loaded.document.hash }, idempotency_key: loaded.record.idempotency_key };
    const form = loaded.instance.canonical_data_json;
    const requestConfig = loaded.mapping.request_mapping_json as Record<string, unknown>;
    const createBody = renderIntegrationRequest(requestConfig.create ?? requestConfig, { form, system, externalReferences: refs });
    const createStep = loaded.steps.find((step) => step.step_type === "CREATE_EXTERNAL_DOCUMENT")!;
    if (createStep.status !== "SUCCEEDED") {
      try {
        await prisma.integration_sync_records.update({ where: { id: loaded.record.id }, data: { status: "PROCESSING" } });
        await prisma.integration_sync_steps.update({ where: { id: createStep.id }, data: { status: "PROCESSING", started_at: new Date(), request_hash: hashJson(createBody) } });
        let response: unknown;
        const mustLookup = reconcile || loaded.record.status === "UNKNOWN_COMMIT" || createStep.status === "UNKNOWN_COMMIT";
        if (mustLookup) {
          if (!operations.lookup) throw new ConnectorError("UNKNOWN_COMMIT requires a configured lookup operation", "INTEGRATION_LOOKUP_REQUIRED", "UNKNOWN_COMMIT");
          try { response = await callConnector({ baseUrl: loaded.connection.base_url, credentialReference: loaded.connection.credential_reference, config, operation: operations.lookup, fallbackMethod: "GET", refs, idempotencyKey: loaded.record.idempotency_key }); }
          catch (error) { if (!(error instanceof ConnectorError) || error.kind !== "NOT_FOUND") throw error; }
        }
        if (response === undefined) {
          if (!operations.create) throw new ConnectorError("Create operation is not configured", "INTEGRATION_CREATE_NOT_CONFIGURED", "PERMANENT");
          response = await callConnector({ baseUrl: loaded.connection.base_url, credentialReference: loaded.connection.credential_reference, config, operation: operations.create, fallbackMethod: "POST", refs, idempotencyKey: loaded.record.idempotency_key, body: createBody, createCall: true });
        }
        await persistCreateResult(loaded, response);
      } catch (error) { await markFailure(loaded, "CREATE_EXTERNAL_DOCUMENT", error); return; }
    }
    loaded = await loadSync(tenantId, syncRecordId);
    const uploadStep = loaded.steps.find((step) => step.step_type === "UPLOAD_FINAL_PDF")!;
    if (uploadStep.status !== "SUCCEEDED") {
      try {
        if (!operations.upload) throw new ConnectorError("Final PDF upload operation is not configured", "INTEGRATION_UPLOAD_NOT_CONFIGURED", "PERMANENT");
        const currentRefs = Object.fromEntries(loaded.referenceRows.map((item) => [item.reference_key, item.reference_value]));
        const pdf = await readStoredFile(storageService, loaded.document.signed_file_path!);
        if (!pdf.length || !pdf.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw new ConnectorError("Final artifact is not a valid PDF", "FINAL_ARTIFACT_INVALID", "PERMANENT");
        await prisma.integration_sync_steps.update({ where: { id: uploadStep.id }, data: { status: "PROCESSING", started_at: new Date(), request_hash: crypto.createHash("sha256").update(pdf).digest("hex") } });
        const contentMode = operations.upload.content_mode ?? "BINARY";
        const uploadMapping = requestConfig.upload ?? {};
        const uploadBody = contentMode === "BASE64_JSON" ? { ...(renderIntegrationRequest(uploadMapping, { form, system, externalReferences: currentRefs }) as Record<string, unknown>), [operations.upload.body_field ?? "file_base64"]: pdf.toString("base64") } : undefined;
        const response = await callConnector({ baseUrl: loaded.connection.base_url!, credentialReference: loaded.connection.credential_reference, config, operation: operations.upload, fallbackMethod: "POST", refs: currentRefs, idempotencyKey: loaded.record.idempotency_key, body: uploadBody, binary: contentMode === "BINARY" ? pdf : undefined });
        await prisma.$transaction(async (tx) => {
          await tx.integration_sync_steps.update({ where: { id: uploadStep.id }, data: { status: "SUCCEEDED", response_hash: hashJson(response), completed_at: new Date(), last_error_code: null, last_error_sanitized: null } });
          await tx.integration_sync_records.update({ where: { id: loaded.record.id }, data: { status: "SYNCED", completed_at: new Date(), next_attempt_at: null, last_error_code: null, last_error_sanitized: null } });
          await dynamicFormAuditService.record(tx, { tenantId, aggregateType: "integration_sync_record", aggregateId: loaded.record.id, event: "erp.final_pdf_uploaded", metadata: { document_id: loaded.document.id, mapping_version_id: loaded.mapping.id, artifact_sha256: loaded.document.hash } });
          await tx.outbox_events.createMany({ data: [{ tenant_id: tenantId, aggregate_type: "integration_sync_record", aggregate_id: String(loaded.record.id), event_type: "ERP_SYNC_COMPLETED", payload: { sync_record_id: loaded.record.id, document_id: loaded.document.id, mapping_version_id: loaded.mapping.id, artifact_sha256: loaded.document.hash }, deduplication_key: `erp-sync-completed:${loaded.record.id}` }], skipDuplicates: true });
        });
      } catch (error) { await markFailure(loaded, "UPLOAD_FINAL_PDF", error); }
    }
  },

  async enqueueDueReconciliation(limit = 50) {
    if (env.ERP_INTEGRATION_ENABLED !== "true") return 0;
    const records = await prisma.integration_sync_records.findMany({ where: { status: { in: ["UNKNOWN_COMMIT", "RETRYABLE_FAILED"] }, OR: [{ next_attempt_at: null }, { next_attempt_at: { lte: new Date() } }] }, take: limit, orderBy: { updated_at: "asc" } });
    let queued = 0;
    for (const record of records) {
      const result = await prisma.outbox_events.createMany({ data: [{ tenant_id: record.tenant_id, aggregate_type: "integration_sync_record", aggregate_id: String(record.id), event_type: record.status === "UNKNOWN_COMMIT" ? "ERP_RECONCILIATION_REQUESTED" : "ERP_DOCUMENT_SYNC_REQUESTED", payload: { sync_record_id: record.id, document_id: record.document_id }, deduplication_key: `erp-retry:${record.id}:${record.status}:${record.attempt_count}` }], skipDuplicates: true });
      queued += result.count;
    }
    return queued;
  },
};

export const integrationConnector = { call: callConnector };
export const integrationConnectorForTests = integrationConnector;
