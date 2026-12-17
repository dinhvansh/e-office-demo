import type { integration_connections } from "@prisma/client";
import { env } from "../../config/env";
import { ApiError } from "../../core/errors/api-error";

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
    base_url: row.base_url ? origin(row.base_url) : null,
    credential_reference: row.credential_reference === "none" ? "none" : "••••",
    config_json: { reference_data: Object.fromEntries(names.map(key => [key, {}])) },
    created_at: row.created_at, updated_at: row.updated_at,
  };
}
