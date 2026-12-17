import type { integration_connections } from "@prisma/client";
import { env } from "../../config/env";
import { ApiError } from "../../core/errors/api-error";

import { approvedDestination } from "./integrationDestination";

function sandboxAvailable(row: integration_connections) {
  if (row.status !== "ACTIVE" || !row.base_url) return false;
  try {
    return approvedDestination({
      tenantId: row.tenant_id, connectionId: row.id, baseUrl: row.base_url, credentialReference: row.credential_reference,
    }).sandbox;
  } catch {
    return false;
  }
}

const label = /^(?:none|env:[A-Z][A-Z0-9_]{2,100})$/;

function origin(value: string) {
  try {
    const url = new URL(value);
    const testOnly = env.NODE_ENV === "test" && url.protocol === "http:" && url.hostname === "127.0.0.1";
    if ((testOnly || url.protocol === "https:") && !url.username && !url.password &&
        !url.search && !url.hash && url.pathname === "/" && !/[?#\\]/.test(value)) return url.origin;
  } catch { /* Never echo a submitted URL. */ }
  return null;
}

export function validateConnectionInput(baseUrl?: string | null, reference?: string) {
  if ((baseUrl != null && !origin(baseUrl)) || (reference !== undefined && !label.test(reference))) {
    throw ApiError.badRequest("Invalid connection origin or credential label", "INTEGRATION_CONNECTION_INVALID");
  }
}

export function connectionView(row: integration_connections) {
  const config = row.config_json;
  const sources = config && typeof config === "object" && !Array.isArray(config) ? config.reference_data : null;
  const names = sources && typeof sources === "object" && !Array.isArray(sources)
    ? Object.keys(sources).filter(key => /^[A-Z][A-Z0-9_]{1,63}$/.test(key)) : [];
  return {
    id: row.id, name: row.name, connector_type: row.connector_type, status: row.status,
    sandbox_available: sandboxAvailable(row),
    base_url: row.base_url ? origin(row.base_url) : null,
    credential_reference: row.credential_reference === "none" ? "none" : "••••",
    config_json: { reference_data: Object.fromEntries(names.map(key => [key, {}])) },
    created_at: row.created_at, updated_at: row.updated_at,
  };
}

export function validHandoffOperation(name: "create" | "lookup" | "upload", value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { path, method, idempotency_header: header, content_mode: mode } = value as Record<string, unknown>;
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//") ||
      path.includes("..") || /[#\\\r\n]/.test(path)) return false;
  if (method !== undefined && typeof method !== "string") return false;
  if (header !== undefined && (typeof header !== "string" || !/^(?:X-)?Idempotency-Key$/i.test(header))) return false;
  if (name === "lookup") {
    return (method === undefined || String(method).toUpperCase() === "GET") && path.includes("{idempotency_key}");
  }
  if (name === "upload" && mode !== undefined && mode !== "BINARY" && mode !== "BASE64_JSON") return false;
  return method === undefined || ["POST", "PUT", "PATCH"].includes(String(method).toUpperCase());
}
