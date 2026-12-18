import { z } from "zod";
import { compileManifest, diffManifest, type ApplicationManifest } from "../applications/manifest";
import { requireAction } from "../applications/policy";
import { canonicalizeJson } from "../dynamicForms/canonicalJson";

// Offline evaluation only. No HTTP registration, provider SDK, credentials or persistence.
const digest = (value: unknown) => canonicalizeJson(value).hash;
const task = z.enum(["APP_BRIEF_TO_DRAFT.v1", "APP_SCHEMA_SUGGEST.v1"]);
type Purpose = z.infer<typeof task>;
const scenario = z.enum(["PAYMENT", "PURCHASE", "TRAVEL"]);
const requestSchema = z.object({
  operationId: z.string().uuid(), purpose: task, scenario,
  entity: z.string().regex(/^[a-z][a-z0-9_]{0,79}$/),
  version: z.number().int().safe().nonnegative(), hash: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
const suggestions = {
  supplier: { key: "supplier", type: "TEXT", label: "Nhà cung cấp" },
  budget: { key: "budget", type: "MONEY", label: "Ngân sách", currency: "VND" },
  has_flight: { key: "has_flight", type: "BOOLEAN", label: "Đăng ký vé máy bay" },
  destination: { key: "destination", type: "TEXT", label: "Điểm đến" },
  payment_note: { key: "payment_note", type: "TEXT", label: "Nội dung thanh toán" },
} as const;
const allowedFields: Record<z.infer<typeof scenario>, readonly string[]> = {
  PAYMENT: ["payment_note"], PURCHASE: ["supplier", "budget"], TRAVEL: ["destination", "has_flight"],
};
const proposalSchema = z.object({
  schema: z.literal("add-fields.v1"),
  fields: z.array(z.enum(["supplier", "budget", "has_flight", "destination", "payment_note"])).min(1).max(5),
  usage: z.object({ input: z.number().int().min(0).max(1000), output: z.number().int().min(0).max(500) }).strict(),
}).strict();

type Scope = { tenant: number; app: string; environment: "DEV" | "TEST"; actor: number; role: string; allowed: Purpose[] };
type Draft = Pick<Scope, "tenant" | "app" | "environment"> & { version: number; manifest: ApplicationManifest };
type Input = Pick<z.infer<typeof requestSchema>, "scenario" | "purpose"> & { signal: AbortSignal; operationHash: string };
export type SyntheticProfile = {
  id: string; enabled: boolean; region: "local"; retention: "none"; dataClass: "synthetic";
  purposes: Purpose[]; generateStructured(input: Input): Promise<unknown>;
};
type Request = z.infer<typeof requestSchema>;
type Fields = z.infer<typeof proposalSchema>["fields"];
type Audit = { operationHash: string; tenant: number; actor: number; purpose: Purpose; profile: string;
  outcome: string; elapsedMs: number; tokens: number; cost: 0; outputHash?: string; attempt: number; policyHash: string };
type Proposed = { baseHash: string; version: number; candidate: ApplicationManifest; hash: string;
  diff: ReturnType<typeof diffManifest>; profile: string; purpose: Purpose; operationHash: string };
type Selection = { fields: Fields; profile: string };
type Job = { fingerprint: string; result: Promise<Selection>; expires: number };
type Limits = { retentionMs?: number; maxJobs?: number; maxAudit?: number };

function validateScope(scope: Scope, draft: Draft, purpose: Purpose) {
  requireAction(scope.role, "edit");
  if (!Array.isArray(scope.allowed) || !scope.allowed.includes(purpose) || !["DEV", "TEST"].includes(scope.environment) ||
      !Number.isSafeInteger(scope.actor) || scope.actor < 1 || !Number.isSafeInteger(scope.tenant) || scope.tenant < 1 ||
      typeof scope.app !== "string" || !scope.app.trim() || scope.app.length > 128 ||
      scope.tenant !== draft.tenant || scope.app !== draft.app || scope.environment !== draft.environment) {
    throw new Error("SCOPE_DENIED");
  }
}

function candidateFor(base: ApplicationManifest, request: Request, fields: Fields) {
  const candidate = structuredClone(base);
  const entity = candidate.entities.find(e => e.key === request.entity)!;
  const layout = candidate.forms.find(f => f.entity === entity.key);
  if (!layout || fields.some(k => entity.fields.some(field => field.key === k ||
      field.label.trim().normalize("NFC").toLowerCase() === suggestions[k].label.toLowerCase()))) {
    throw new Error("FIELD_CONFLICT");
  }
  for (const k of fields) {
    entity.fields.push({ ...suggestions[k], required: false });
    layout.sections[0].fields.push(k);
    for (const view of candidate.views ?? []) {
      if (view.entity === entity.key && view.type === "FORM") view.fields.push(k);
    }
  }
  const compiled = compileManifest(candidate);
  const diff = diffManifest(base, compiled.manifest);
  if (!diff.compatible) throw new Error("INCOMPATIBLE_DRAFT");
  return { candidate: compiled.manifest, hash: compiled.hash, diff };
}

function checkCancel(signal?: AbortSignal) {
  if (signal?.aborted) throw new Error("CANCELLED");
}

// The initiating call owns cancellation. A deduplicated waiter can detach independently.
async function waitFor<T>(result: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return result;
  let onAbort: () => void;
  const interrupted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new Error("CANCELLED"));
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  try { return await Promise.race([result, interrupted]); }
  finally { signal.removeEventListener("abort", onAbort); }
}

export class SyntheticGateway {
  private readonly jobs = new Map<string, Job>();
  private readonly spent = new Map<string, number>();
  private readonly records: Audit[] = [];
  private readonly identities = new WeakMap<object, number>();
  private sequence = 0;
  private readonly limits: Required<Limits>;

  get audit() { return structuredClone(this.records); }

  constructor(private readonly profiles: SyntheticProfile[] = [], private readonly attemptLimit = 10,
    private readonly timeoutMs = 1000, limits: Limits = {}) {
    this.limits = { retentionMs: 300000, maxJobs: 128, maxAudit: 256, ...limits };
    if (!Number.isSafeInteger(attemptLimit) || attemptLimit < 0 || !Number.isSafeInteger(timeoutMs) ||
        timeoutMs < 1 || timeoutMs > 30000 || Object.values(this.limits).some(v => !Number.isSafeInteger(v) || v < 1) ||
        this.limits.maxJobs > 1024 || this.limits.maxAudit > 4096 || this.limits.retentionMs > 3600000) {
      throw new Error("INVALID_POLICY");
    }
  }

  private identity(value: object) {
    if (!this.identities.has(value)) this.identities.set(value, ++this.sequence);
    return this.identities.get(value)!;
  }

  private eligible(purpose: Purpose) {
    const profiles = this.profiles.filter(p => p.enabled === true && p.region === "local" && p.retention === "none" &&
      p.dataClass === "synthetic" && Array.isArray(p.purposes) && p.purposes.includes(purpose));
    if (!profiles.length) throw new Error("PROFILE_DISABLED");
    if (profiles.some(p => typeof p.id !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(p.id) ||
        typeof p.generateStructured !== "function") || new Set(profiles.map(p => p.id)).size !== profiles.length) {
      throw new Error("INVALID_POLICY");
    }
    return profiles.slice(0, 2);
  }

  async propose(scope: Scope, draft: Draft, raw: unknown, signal?: AbortSignal,
    skill?: { hash: string; verify: () => void }): Promise<Proposed> {
    checkCancel(signal);
    const parsed = requestSchema.safeParse(raw);
    if (!parsed.success) throw new Error("INVALID_INPUT");
    const request = parsed.data;
    const { purpose, version, operationId } = request;
    validateScope(scope, draft, purpose);
    const { tenant, actor, app, environment, role } = scope;
    const operationHash = digest({ tenant, actor, app, environment, operationId, purpose, version });
    const eligible = this.eligible(purpose);
    const profileIds = eligible.map(p => p.id);
    const generators = eligible.map(p => p.generateStructured);
    const policyHash = digest({ role, purpose, skillHash: skill?.hash ?? null, profiles: profileIds, region: "local", retention: "none",
      dataClass: "synthetic", timeoutMs: this.timeoutMs, attemptLimit: this.attemptLimit });
    const fingerprint = digest({ request, policyHash,
      adapters: eligible.map(p => [this.identity(p), this.identity(p.generateStructured)]) });
    const verify = () => {
      checkCancel(signal);
      skill?.verify();
      validateScope(scope, draft, purpose);
      if (scope.tenant !== tenant || scope.actor !== actor || scope.app !== app || scope.environment !== environment ||
          scope.role !== role) throw new Error("SCOPE_DENIED");
      const current = this.eligible(purpose);
      if (current.length !== eligible.length || current.some((p, i) => p !== eligible[i] || p.id !== profileIds[i] ||
          p.generateStructured !== generators[i])) throw new Error("POLICY_CHANGED");
      const base = compileManifest(draft.manifest);
      if (base.hash !== request.hash || draft.version !== version) throw new Error("STALE_DRAFT");
      if (!base.manifest.entities.some(item => item.key === request.entity)) throw new Error("UNKNOWN_ENTITY");
      return base.manifest;
    };
    verify();
    const now = Date.now();
    for (const [id, job] of this.jobs) if (job.expires <= now) this.jobs.delete(id);
    let job = this.jobs.get(operationHash);
    if (job && job.fingerprint !== fingerprint) throw new Error("IDEMPOTENCY_CONFLICT");
    if (!job) {
      const quotaKey = tenant + ":" + purpose;
      if ((this.spent.get(quotaKey) ?? 0) >= this.attemptLimit) throw new Error("QUOTA_EXHAUSTED");
      if (this.jobs.size >= this.limits.maxJobs) throw new Error("JOB_CAPACITY");
      // Register before dispatch. Cache only approved identifiers, never a draft or a provider response.
      const result = Promise.resolve().then(() => this.run({ tenant, actor }, request, operationHash,
        eligible, policyHash, verify, signal));
      job = { fingerprint, result, expires: Infinity };
      this.jobs.set(operationHash, job);
      const expire = () => { job.expires = Date.now() + this.limits.retentionMs; };
      result.then(expire, expire);
    }
    const selection = await waitFor(job.result, signal);
    const proposal = candidateFor(verify(), request, selection.fields);
    return { ...proposal, baseHash: request.hash, version, profile: selection.profile, purpose, operationHash };
  }

  private async run(scope: Pick<Scope, "tenant" | "actor">, request: Request, operationHash: string,
    eligible: SyntheticProfile[], policyHash: string, verify: () => ApplicationManifest, signal?: AbortSignal): Promise<Selection> {
    const { purpose, scenario } = request;
    const key = scope.tenant + ":" + purpose;
    const attempts = [eligible[0], eligible[0], ...eligible.slice(1)];
    for (const [index, profile] of attempts.entries()) {
      verify();
      const spent = this.spent.get(key) ?? 0;
      // Never evict a quota counter to make room for a new tenant in this evaluation session.
      if (spent >= this.attemptLimit || (!spent && this.spent.size >= 1024)) throw new Error("QUOTA_EXHAUSTED");
      this.spent.set(key, spent + 1);
      const start = Date.now();
      const record: Audit = { ...scope, purpose, profile: profile.id, operationHash, policyHash, attempt: index + 1,
        elapsedMs: 0, tokens: 0, cost: 0, outcome: "PROVIDER_FAILED" };
      const abort = new AbortController();
      const cancel = () => abort.abort();
      signal?.addEventListener("abort", cancel, { once: true });
      const timer = setTimeout(cancel, this.timeoutMs);
      try {
        let response: unknown;
        try {
          response = await waitFor(profile.generateStructured({ purpose, scenario, operationHash, signal: abort.signal }), abort.signal);
          // An adapter can resolve synchronously from its own abort listener.
          if (abort.signal.aborted) throw new Error("INTERRUPTED");
        } catch {
          if (signal?.aborted) { record.outcome = "CANCELLED"; throw new Error("CANCELLED"); }
          if (abort.signal.aborted) record.outcome = "TIMEOUT";
          continue;
        }
        record.outcome = signal?.aborted ? "CANCELLED" : "REVALIDATION_FAILED";
        const base = verify();
        record.outcome = "INVALID_OUTPUT";
        const parsed = proposalSchema.safeParse(response);
        if (!parsed.success || new Set(parsed.data.fields).size !== parsed.data.fields.length) throw new Error("INVALID_OUTPUT");
        const { fields, usage } = parsed.data;
        if (fields.some(k => !allowedFields[scenario].includes(k))) throw new Error("INVALID_OUTPUT");
        record.tokens = usage.input + usage.output;
        const proposal = candidateFor(base, request, fields);
        record.outcome = "NEEDS_REVIEW";
        record.outputHash = proposal.hash;
        return { fields, profile: profile.id };
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
        record.elapsedMs = Date.now() - start;
        this.records.push(record);
        if (this.records.length > this.limits.maxAudit) this.records.shift();
      }
    }
    throw new Error("PROVIDER_FAILED");
  }
}
