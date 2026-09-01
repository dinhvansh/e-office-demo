import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { ApiError } from "../../core/errors/api-error";

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_DEPTH = 20;
const MAX_NODES = 10_000;
const MAX_BYTES = 1_048_576;

export type CanonicalJson = null | boolean | number | string | CanonicalJson[] | { [key: string]: CanonicalJson };

function normalize(value: unknown, depth: number, counter: { nodes: number }): CanonicalJson {
  counter.nodes += 1;
  if (counter.nodes > MAX_NODES) throw ApiError.badRequest("Structured data is too complex", "FORM_DATA_TOO_COMPLEX");
  if (depth > MAX_DEPTH) throw ApiError.badRequest("Structured data is too deep", "FORM_DATA_TOO_DEEP");
  if (value === null) return null;
  if (typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw ApiError.badRequest("Structured data contains a non-finite number", "FORM_DATA_INVALID_NUMBER");
    return Object.is(value, -0) ? 0 : value;
  }
  if (Array.isArray(value)) return value.map((item) => normalize(item, depth + 1, counter));
  if (typeof value !== "object") throw ApiError.badRequest("Structured data contains an unsupported value", "FORM_DATA_INVALID_VALUE");

  const source = value as Record<string, unknown>;
  const output: Record<string, CanonicalJson> = {};
  for (const key of Object.keys(source).sort()) {
    if (FORBIDDEN_KEYS.has(key)) throw ApiError.badRequest("Structured data contains a forbidden key", "FORM_DATA_FORBIDDEN_KEY");
    output[key] = normalize(source[key], depth + 1, counter);
  }
  return output;
}

export function canonicalizeJson(value: unknown): { value: CanonicalJson; serialized: string; hash: string } {
  const normalized = normalize(value, 0, { nodes: 0 });
  const serialized = JSON.stringify(normalized);
  if (Buffer.byteLength(serialized, "utf8") > MAX_BYTES) {
    throw ApiError.badRequest("Structured data exceeds the size limit", "FORM_DATA_TOO_LARGE");
  }
  return {
    value: normalized,
    serialized,
    hash: crypto.createHash("sha256").update(serialized).digest("hex"),
  };
}

export function canonicalObject(value: unknown, zone: string): CanonicalJson & Record<string, CanonicalJson> {
  const canonical = canonicalizeJson(value).value;
  if (canonical === null || Array.isArray(canonical) || typeof canonical !== "object") {
    throw ApiError.badRequest(`${zone} must be a JSON object`, "FORM_DATA_ZONE_INVALID");
  }
  return canonical as CanonicalJson & Record<string, CanonicalJson>;
}

export function asInputJson(value: CanonicalJson): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

export function canonicalFormSnapshot(input: {
  userInput: unknown;
  computed: unknown;
  references: unknown;
  systemContext: unknown;
}) {
  const value = {
    user_input: canonicalObject(input.userInput, "user_input"),
    computed: canonicalObject(input.computed, "computed"),
    references: canonicalObject(input.references, "references"),
    system_context: canonicalObject(input.systemContext, "system_context"),
  };
  const canonical = canonicalizeJson(value);
  return { zones: value, canonical: canonical.value, serialized: canonical.serialized, hash: canonical.hash };
}
