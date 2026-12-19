import { randomUUID } from "node:crypto";
import { z } from "zod";

// Test-only boundary. The harness owns the credential and API origin. Neither comes from tool arguments.
export const reads = {
  identity: ["identity.getCurrentUser", "/auth/me", "identity:read", "whoami", null],
  capabilities: ["platform.getCapabilities", "/dynamic-form-capabilities", "capabilities:read", "capabilities list", "eoffice_capabilities_list"],
  types: ["requests.listAvailableTypes", "/form-instances/available-document-types", "requests:catalog:read", "requests types", "eoffice_request_types_list"],
} as const;
export type Read = keyof typeof reads;
export type Channel = "cli" | "mcp";
export type Grant = {
  issuer: string; audience: string; channel: Channel; subject: number; tenant: number;
  kind: "human" | "service"; scopes: readonly string[]; expiresAt: number; revoked: boolean;
};
const id = z.number().int().positive().safe();
const short = z.string().min(1).max(200).regex(/^[^\p{Cc}\p{Cf}]+$/u);
const schemas = {
  identity: z.object({ user: z.object({ id }), tenant: z.object({ id }) }),
  capabilities: z.object({ dynamic_forms: z.boolean(), docx_template: z.boolean(),
    form_workflow_conditions: z.boolean(), erp_integration: z.boolean() }),
  types: z.array(z.object({ id, code: short, name: short,
    creation_mode: z.enum(["FORM_ONLY", "UPLOAD_OR_FORM"]), release_version: id })).max(100),
};
type Result<K extends Read> = z.infer<(typeof schemas)[K]>;
export class Failure extends Error {
  constructor(readonly code: "INVALID_INPUT" | "AUTH_REQUIRED" | "DENIED" | "CONFLICT" | "UNAVAILABLE" | "INVALID_RESPONSE") { super(code); }
}
export type Audit = { requestId: string; operation: string; channel: Channel; actor: number; tenant: number; outcome: string; elapsedMs: number };
export type Binding = {
  tenant: number; actor: number; current: () => Grant;
  get: (path: string, requestId: string, signal: AbortSignal) => Promise<Response>;
  audit: (event: Audit) => void;
};
export async function payload(response: Response) {
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    throw new Failure(response.status === 401 ? "AUTH_REQUIRED" : [403, 404].includes(response.status) ? "DENIED" :
      response.status === 409 ? "CONFLICT" : "UNAVAILABLE");
  }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 131072) throw new Failure("INVALID_RESPONSE");
      parts.push(value);
    }
    const parsed = JSON.parse(Buffer.concat(parts).toString("utf8"));
    if (parsed?.success !== true) throw new Failure("INVALID_RESPONSE");
    return parsed.data as unknown;
  } catch { throw new Failure("INVALID_RESPONSE"); }
  finally { await reader.cancel(); }
}

export function client(binding: Binding, channel: Channel) {
  function scoped(scope: string) {
    const g = binding.current();
    return g.kind === "human" && g.issuer === "sandbox" && g.audience === "eoffice-sandbox" &&
      g.tenant === binding.tenant && g.subject === binding.actor && g.channel === channel &&
      g.revoked === false && Number.isSafeInteger(g.expiresAt) && g.expiresAt > Date.now() && g.scopes.includes(scope);
  }
  function allowed(key: Read) {
    return Object.hasOwn(reads, key) && (channel === "cli" || !!reads[key][4]) && scoped(reads[key][2]);
  }
  async function execute<T>(operation: string, scope: string, run: (load: (path: string) => Promise<unknown>, identity: Result<"identity">) => Promise<T>) {
    const requestId = randomUUID(), start = Date.now(), signal = AbortSignal.timeout(5000);
    let outcome = "DENIED";
    try {
      if (!scoped(scope)) throw new Failure("DENIED");
      const load = async (path: string) => payload(await binding.get(path, requestId, signal));
      const identity = schemas.identity.parse(await load(reads.identity[1]));
      if (identity.tenant.id !== binding.tenant || identity.user.id !== binding.actor || !scoped(scope)) throw new Failure("DENIED");
      const result = await run(load, identity);
      if (!scoped(scope)) throw new Failure("DENIED");
      signal.throwIfAborted();
      outcome = "OK";
      return result;
    } catch (error) {
      const safe = error instanceof Failure ? error : new Failure(error instanceof z.ZodError ? "INVALID_RESPONSE" : "UNAVAILABLE");
      outcome = safe.code;
      throw safe;
    } finally {
      binding.audit({ requestId, operation, channel, actor: binding.actor, tenant: binding.tenant, outcome, elapsedMs: Date.now() - start });
    }
  }
  async function read<K extends Read>(key: K): Promise<Result<K>> {
    if (!Object.hasOwn(reads, key) || (channel === "mcp" && !reads[key][4])) throw new Failure("INVALID_INPUT");
    return execute(reads[key][0], reads[key][2], async (load, identity) =>
      (key === "identity" ? identity : schemas[key].parse(await load(reads[key][1]))) as Result<K>);
  }
  // Contract probes only. No CLI or tool mapping.
  async function document(documentId: number) {
    if (channel !== "cli" || !id.max(2147483647).safeParse(documentId).success) throw new Failure("INVALID_INPUT");
    return execute("documents.metadata", "documents:metadata:read", async load => {
      const { document } = z.object({ document: z.object({ id: z.literal(documentId), version: id, status: short.nullable() }) })
        .parse(await load("/documents/" + documentId));
      return document;
    });
  }
  async function tasks(page: number) {
    if (channel !== "cli" || !id.max(1000).safeParse(page).success) throw new Failure("INVALID_INPUT");
    return execute("tasks.mine", "tasks:read", async load => z.object({
      tasks: z.array(z.object({ task_id: id, document_id: id, task_type: z.enum(["approval", "signing"]), status: short })).max(20),
      pagination: z.object({ page: z.literal(page), limit: z.literal(20), total: z.number().int().nonnegative() }),
    }).parse(await load("/approvals/my-tasks?page=" + page + "&limit=20")));
  }
  return { read, allowed, channel, document, tasks };
}
export type Client = ReturnType<typeof client>;
