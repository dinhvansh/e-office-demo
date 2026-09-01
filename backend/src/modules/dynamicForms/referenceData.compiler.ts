import { z } from "zod";
import { ApiError } from "../../core/errors/api-error";
import { canonicalizeJson } from "./canonicalJson";

const sourceKeySchema = z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/);
const jsonPathSchema = z.string().min(1).max(200).regex(/^\$(?:\.[A-Za-z_][A-Za-z0-9_-]*)*$/).refine((path) => !path.split(".").some((segment) => ["__proto__", "prototype", "constructor"].includes(segment)), "Forbidden path segment");
const attributeKeySchema = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/);
const parameterSchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/);

const sourceConfigSchema = z.object({
  operation: z.object({
    method: z.literal("GET").default("GET"),
    path: z.string().min(1).max(500).refine((path) => path.startsWith("/") && !path.startsWith("//") && !path.includes("..") && !/[\r\n]/.test(path), "Unsafe operation path"),
    timeout_ms: z.number().int().min(100).max(120_000).default(30_000),
  }).strict(),
  items_path: jsonPathSchema,
  key_path: jsonPathSchema,
  label_path: jsonPathSchema,
  active_path: jsonPathSchema.optional(),
  updated_at_path: jsonPathSchema.optional(),
  attributes: z.array(z.object({ key: attributeKeySchema, source: jsonPathSchema }).strict()).max(30).default([]),
  pagination: z.object({
    mode: z.literal("PAGE"),
    page_param: parameterSchema.default("page"),
    size_param: parameterSchema.default("pageSize"),
    page_size: z.number().int().min(1).max(1_000).default(200),
    max_pages: z.number().int().min(1).max(100).default(20),
    has_more_path: jsonPathSchema.optional(),
  }).strict().optional(),
  max_age_seconds: z.number().int().min(60).max(30 * 24 * 60 * 60).default(24 * 60 * 60),
}).strict();

export type CompiledReferenceSource = z.infer<typeof sourceConfigSchema> & {
  source_key: string;
  config_hash: string;
};

export type ParsedReferenceItem = {
  external_key: string;
  display_label: string;
  active: boolean;
  source_updated_at: Date | null;
  attributes: Record<string, string | number | boolean | null>;
  value_hash: string;
};

export function readAllowlistedPath(root: unknown, path: string): unknown {
  if (!jsonPathSchema.safeParse(path).success) throw ApiError.badRequest("Reference-data path is invalid", "REFERENCE_DATA_CONFIG_INVALID");
  if (path === "$") return root;
  let current = root;
  for (const segment of path.slice(2).split(".")) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

export function compileReferenceSourceConfig(connectionConfig: unknown, sourceKey: string): CompiledReferenceSource {
  const parsedSource = sourceKeySchema.safeParse(sourceKey);
  if (!parsedSource.success) throw ApiError.badRequest("Reference source key is invalid", "REFERENCE_DATA_SOURCE_INVALID");
  if (!connectionConfig || typeof connectionConfig !== "object" || Array.isArray(connectionConfig)) throw ApiError.badRequest("Integration connection config is invalid", "REFERENCE_DATA_CONFIG_INVALID");
  const sources = (connectionConfig as { reference_data?: unknown }).reference_data;
  if (!sources || typeof sources !== "object" || Array.isArray(sources)) throw ApiError.badRequest("Integration connection has no reference-data config", "REFERENCE_DATA_CONFIG_MISSING");
  const raw = (sources as Record<string, unknown>)[parsedSource.data];
  const parsed = sourceConfigSchema.safeParse(raw);
  if (!parsed.success) throw ApiError.badRequest("Reference-data source config is invalid", "REFERENCE_DATA_CONFIG_INVALID", { errors: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })) });
  const attributeKeys = parsed.data.attributes.map((attribute) => attribute.key);
  if (new Set(attributeKeys).size !== attributeKeys.length) throw ApiError.badRequest("Reference-data attribute keys must be unique", "REFERENCE_DATA_CONFIG_INVALID");
  const canonical = canonicalizeJson({ source_key: parsedSource.data, ...parsed.data });
  return { source_key: parsedSource.data, ...parsed.data, config_hash: canonical.hash };
}

function scalar(value: unknown, field: string): string | number | boolean | null {
  if (value === null) return null;
  if (typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.length <= 500) return value;
  throw ApiError.badRequest(`Reference-data ${field} is not an allowed scalar`, "REFERENCE_DATA_RESPONSE_INVALID");
}

export function parseReferenceDataPage(response: unknown, config: CompiledReferenceSource) {
  const rawItems = readAllowlistedPath(response, config.items_path);
  if (!Array.isArray(rawItems) || rawItems.length > 1_000) throw ApiError.badRequest("Reference-data response items are invalid", "REFERENCE_DATA_RESPONSE_INVALID");
  const seen = new Set<string>();
  const items: ParsedReferenceItem[] = rawItems.map((raw, index) => {
    const rawKey = readAllowlistedPath(raw, config.key_path);
    const rawLabel = readAllowlistedPath(raw, config.label_path);
    if (!["string", "number"].includes(typeof rawKey) || !["string", "number"].includes(typeof rawLabel)) throw ApiError.badRequest(`Reference-data item ${index} has no key/label`, "REFERENCE_DATA_RESPONSE_INVALID");
    const externalKey = String(rawKey).trim();
    const displayLabel = String(rawLabel).trim();
    if (!externalKey || externalKey.length > 300 || !displayLabel || displayLabel.length > 500 || seen.has(externalKey)) throw ApiError.badRequest(`Reference-data item ${index} has an invalid or duplicate key`, "REFERENCE_DATA_RESPONSE_INVALID");
    seen.add(externalKey);
    const rawActive = config.active_path ? readAllowlistedPath(raw, config.active_path) : true;
    if (typeof rawActive !== "boolean") throw ApiError.badRequest(`Reference-data item ${index} active value is invalid`, "REFERENCE_DATA_RESPONSE_INVALID");
    const rawUpdatedAt = config.updated_at_path ? readAllowlistedPath(raw, config.updated_at_path) : null;
    const sourceUpdatedAt = rawUpdatedAt === undefined || rawUpdatedAt === null || rawUpdatedAt === "" ? null : new Date(String(rawUpdatedAt));
    if (sourceUpdatedAt && Number.isNaN(sourceUpdatedAt.getTime())) throw ApiError.badRequest(`Reference-data item ${index} update time is invalid`, "REFERENCE_DATA_RESPONSE_INVALID");
    const attributes = Object.fromEntries(config.attributes.map((attribute) => [attribute.key, scalar(readAllowlistedPath(raw, attribute.source) ?? null, attribute.key)]));
    const value = { external_key: externalKey, display_label: displayLabel, active: rawActive, source_updated_at: sourceUpdatedAt?.toISOString() ?? null, attributes };
    return { external_key: externalKey, display_label: displayLabel, active: rawActive, source_updated_at: sourceUpdatedAt, attributes, value_hash: canonicalizeJson(value).hash };
  });
  const configuredHasMore = config.pagination?.has_more_path ? readAllowlistedPath(response, config.pagination.has_more_path) : undefined;
  if (configuredHasMore !== undefined && typeof configuredHasMore !== "boolean") throw ApiError.badRequest("Reference-data pagination flag is invalid", "REFERENCE_DATA_RESPONSE_INVALID");
  const has_more = typeof configuredHasMore === "boolean" ? configuredHasMore : Boolean(config.pagination && items.length === config.pagination.page_size);
  return { items, has_more };
}
