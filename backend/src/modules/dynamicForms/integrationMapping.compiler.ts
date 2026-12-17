import crypto from "node:crypto";
import { ApiError } from "../../core/errors/api-error";
import { canonicalizeJson } from "./canonicalJson";

type ReferenceMapping = { key: string; source: string; required?: boolean; primary?: boolean; canonical_target?: "external_document_id" | "external_document_number"; classification?: "USER_VISIBLE" | "OPERATOR_ONLY" | "SENSITIVE" };
const PATH = /^\$(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*$/;
const KEY = /^[A-Z][A-Z0-9_]{1,63}$/;
const SOURCE_KEY = /^(?:[a-z][a-z0-9_]*)(?:\.(?:[a-z][a-z0-9_]*))*$/i;
const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function validSource(path: string) {
  return SOURCE_KEY.test(path) && !path.split(".").some(key => FORBIDDEN_KEYS.has(key));
}

function validateRequestNode(value: unknown, depth = 0): void {
  if (depth > 12) throw ApiError.badRequest("Request mapping is too deeply nested", "INTEGRATION_MAPPING_INVALID");
  if (value === null || ["string", "number", "boolean"].includes(typeof value)) return;
  if (Array.isArray(value)) { if (value.length > 500) throw ApiError.badRequest("Request mapping array is too large", "INTEGRATION_MAPPING_INVALID"); value.forEach((item) => validateRequestNode(item, depth + 1)); return; }
  if (!value || typeof value !== "object") throw ApiError.badRequest("Request mapping contains an unsupported value", "INTEGRATION_MAPPING_INVALID");
  const record = value as Record<string, unknown>;
  const sourceKeys = ["from", "from_form", "from_system", "from_external_reference", "constant"].filter((key) => key in record);
  if (sourceKeys.length) {
    if (sourceKeys.length !== 1 || Object.keys(record).length !== 1) throw ApiError.badRequest("Request mapping source must declare exactly one resolver", "INTEGRATION_MAPPING_INVALID");
    const key = sourceKeys[0]; const source = record[key];
    if (key === "constant") { validateRequestNode(source, depth + 1); return; }
    if (typeof source !== "string" || (key === "from_external_reference" ? !KEY.test(source) : !validSource(source))) throw ApiError.badRequest("Request mapping source is invalid", "INTEGRATION_MAPPING_INVALID");
    return;
  }
  const entries = Object.entries(record);
  if (entries.length > 500 || entries.some(([key]) => FORBIDDEN_KEYS.has(key))) throw ApiError.badRequest("Request mapping object is invalid", "INTEGRATION_MAPPING_INVALID");
  entries.forEach(([, item]) => validateRequestNode(item, depth + 1));
}

export function readMappedPath(source: unknown, path: string): unknown {
  if (!PATH.test(path)) throw ApiError.badRequest("Response mapping path is invalid", "INTEGRATION_MAPPING_PATH_INVALID");
  const tokens = [...path.matchAll(/\.([A-Za-z_][A-Za-z0-9_]*)|\[(\d+)\]/g)].map((match) => match[1] ?? Number(match[2]));
  if (tokens.some((token) => typeof token === "string" && ["__proto__", "prototype", "constructor"].includes(token))) throw ApiError.badRequest("Response mapping path is forbidden", "INTEGRATION_MAPPING_PATH_INVALID");
  return tokens.reduce<unknown>((value, token) => typeof token === "number" ? Array.isArray(value) ? value[token] : undefined : value && typeof value === "object" && !Array.isArray(value) && Object.prototype.hasOwnProperty.call(value, token) ? (value as Record<string, unknown>)[token] : undefined, source);
}

export function compileIntegrationMapping(input: { requestMapping: unknown; responseMapping: unknown; connectorContractVersion: string }) {
  validateRequestNode(input.requestMapping);
  if (!input.responseMapping || typeof input.responseMapping !== "object" || !Array.isArray((input.responseMapping as { references?: unknown }).references)) throw ApiError.badRequest("Response mapping must declare references", "INTEGRATION_MAPPING_INVALID");
  const references = (input.responseMapping as { references: unknown[] }).references.map((raw) => {
    if (!raw || typeof raw !== "object") throw ApiError.badRequest("Reference mapping is invalid", "INTEGRATION_MAPPING_INVALID");
    const item = raw as ReferenceMapping;
    if (typeof item.key !== "string" || typeof item.source !== "string" || !KEY.test(item.key) || !PATH.test(item.source)) throw ApiError.badRequest("Reference key or source path is invalid", "INTEGRATION_MAPPING_INVALID");
    readMappedPath(null, item.source);
    if ((item.required !== undefined && typeof item.required !== "boolean") ||
        (item.primary !== undefined && typeof item.primary !== "boolean") ||
        (item.classification !== undefined && !["USER_VISIBLE", "OPERATOR_ONLY", "SENSITIVE"].includes(item.classification))) {
      throw ApiError.badRequest("Invalid reference flags or classification", "INTEGRATION_MAPPING_INVALID");
    }
    if (item.canonical_target != null && !["external_document_id", "external_document_number"].includes(item.canonical_target)) throw ApiError.badRequest("Canonical target is invalid", "INTEGRATION_MAPPING_INVALID");
    return { key: item.key, source: item.source, required: item.required === true, primary: item.primary === true, canonical_target: item.canonical_target ?? null, classification: item.classification ?? "OPERATOR_ONLY" };
  });
  if (new Set(references.map((item) => item.key)).size !== references.length) throw ApiError.badRequest("External reference keys must be unique", "INTEGRATION_MAPPING_INVALID");
  for (const target of ["external_document_id", "external_document_number"] as const) if (references.filter((item) => item.canonical_target === target).length > 1) throw ApiError.badRequest(`Canonical target ${target} is duplicated`, "INTEGRATION_MAPPING_INVALID");
  const compiled = canonicalizeJson({ schema: "integration-mapping/v1", connector_contract_version: input.connectorContractVersion, request_mapping: input.requestMapping, response_mapping: { references } });
  return { compiled: compiled.value, mappingHash: compiled.hash, references };
}

type CatalogField = { key: string; type: string; read_only?: boolean; reference_source?: string };
const SYSTEM_PATHS = new Set(["document.id", "document.title", "document.document_number", "document.sha256", "idempotency_key"]);

// Only publication knows the exact schema. Keep historical hash calculation independent of the current catalog.
export function validateReleaseSources(mapping: unknown, catalog: CatalogField[], references: { key: string }[]) {
  const formPaths = new Set<string>();
  const responseKeys = new Set(references.map(item => item.key));
  for (const field of catalog) {
    if (field.key.includes("[]")) continue;
    if (field.type === "COMPUTED") formPaths.add("computed." + field.key);
    else if (field.type !== "SYSTEM" && !field.read_only) formPaths.add("user_input." + field.key);
    if (field.type === "REFERENCE" && !field.key.includes(".") && field.reference_source?.startsWith("ERP_")) {
      for (const prop of ["key", "label", "source", "value_hash", "synced_at", "source_updated_at"]) {
        formPaths.add("references." + field.key + "." + prop);
      }
    }
  }
  function visit(value: unknown, upload: boolean): void {
    if (!value || typeof value !== "object") return;
    for (const [key, source] of Object.entries(value)) {
      if (key === "constant") continue;
      const allowed = key === "from" || key === "from_form" ? formPaths :
        key === "from_system" ? SYSTEM_PATHS : key === "from_external_reference" ? responseKeys : null;
      if (!allowed) visit(source, upload);
      else if ((key === "from_external_reference" && !upload) || typeof source !== "string" || !allowed.has(source)) {
        throw ApiError.badRequest("Request source is unavailable in this release", "INTEGRATION_MAPPING_SOURCE_UNKNOWN");
      }
    }
  }
  const request = mapping as Record<string, unknown> | null;
  visit(request?.create ?? mapping, false);
  visit(request?.upload, true);
}

function readDotPath(source: unknown, path: string): unknown {
  if (!validSource(path)) throw ApiError.badRequest("Request mapping path is invalid", "INTEGRATION_MAPPING_PATH_INVALID");
  return path.split(".").reduce<unknown>((value, token) => value && typeof value === "object" && !Array.isArray(value) && Object.prototype.hasOwnProperty.call(value, token) ? (value as Record<string, unknown>)[token] : undefined, source);
}

export function renderIntegrationRequest(mapping: unknown, context: { form: unknown; system: unknown; externalReferences: Record<string, string> }): unknown {
  const render = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(render);
    if (!value || typeof value !== "object") return value;
    const record = value as Record<string, unknown>;
    if (Object.keys(record).length === 1) {
      if (typeof record.from === "string" || typeof record.from_form === "string") return readDotPath(context.form, String(record.from ?? record.from_form));
      if (typeof record.from_system === "string") return readDotPath(context.system, record.from_system);
      if (typeof record.from_external_reference === "string") return context.externalReferences[record.from_external_reference];
      if ("constant" in record) return record.constant;
    }
    return Object.fromEntries(Object.entries(record).map(([key, item]) => [key, render(item)]));
  };
  validateRequestNode(mapping);
  return render(mapping);
}

export function parseExternalReferences(response: unknown, mappings: ReturnType<typeof compileIntegrationMapping>["references"]) {
  return mappings.flatMap((mapping) => {
    const value = readMappedPath(response, mapping.source);
    if (value === undefined || value === null || value === "") {
      if (mapping.required) throw ApiError.conflict(`Required external reference ${mapping.key} is missing`, "INTEGRATION_REQUIRED_REFERENCE_MISSING");
      return [];
    }
    if (!["string", "number", "boolean"].includes(typeof value) || String(value).length > 512) throw ApiError.conflict(`External reference ${mapping.key} has an invalid type or length`, "INTEGRATION_REFERENCE_INVALID");
    const referenceValue = String(value);
    return [{ ...mapping, value: referenceValue, value_hash: crypto.createHash("sha256").update(referenceValue).digest("hex") }];
  });
}
