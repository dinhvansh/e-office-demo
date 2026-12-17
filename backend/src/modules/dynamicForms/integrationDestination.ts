import { z } from "zod";
import { env } from "../../config/env";
import { ApiError } from "../../core/errors/api-error";

const binding = z.object({
  tenantId: z.number().int().positive(),
  connectionId: z.number().int().positive(),
  origin: z.string(),
  reference: z.string().regex(/^(none|env:[A-Z][A-Z0-9_]{2,100})$/),
  slot: z.string().regex(/^[A-Z][A-Z0-9_]{2,63}$/).optional(),
  sandbox: z.boolean().default(false),
  header: z.enum(["Authorization", "X-API-Key"]).default("Authorization"),
}).strict();

export type Destination = {
  tenantId: number;
  connectionId: number;
  baseUrl: string;
  credentialReference: string;
};

function denied(): never {
  throw ApiError.conflict("ERP connection requires operator approval", "INTEGRATION_DESTINATION_DENIED");
}

// Only the operator registry can choose a credential slot. Legacy env: labels
// are opaque identifiers and are never interpreted as environment keys.
export function approvedDestination(input: Destination) {
  if (env.ERP_INTEGRATION_ENABLED !== "true") return denied();
  let url: URL;
  let entries: z.infer<typeof binding>[];
  try {
    url = new URL(input.baseUrl);
    entries = z.array(binding).parse(JSON.parse(env.ERP_CONNECTION_BINDINGS));
  } catch {
    return denied();
  }
  const localTest = env.NODE_ENV === "test" && url.hostname === "127.0.0.1" && url.protocol === "http:";
  if ((!localTest && url.protocol !== "https:") || url.username || url.password ||
      url.search || url.hash || url.pathname !== "/") return denied();
  const matches = entries.filter(row => row.tenantId === input.tenantId && row.connectionId === input.connectionId);
  const entry = matches[0];
  if (matches.length !== 1 || entry.origin !== url.origin || entry.reference !== input.credentialReference ||
      (entry.reference === "none") !== (entry.slot === undefined)) return denied();
  return entry;
}

export function approvedHeaders(input: Destination): Record<string, string> {
  const entry = approvedDestination(input);
  if (!entry.slot) return {};
  const value = process.env["EOFFICE_ERP_SECRET_" + entry.slot];
  if (!value || /[\r\n]/.test(value)) return denied();
  return { [entry.header]: entry.header === "Authorization" ? "Bearer " + value : value };
}
