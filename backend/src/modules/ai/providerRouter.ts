import { gemini } from "./providerSecrets";
import type { Library } from "./library";
import { suggest } from "./providers";

type Profile = Library["policy"]["profiles"][number];
export type Binding = {
  id: string; protocol: Profile["protocol"]; region: string; model: string;
  inputMicros: number; outputMicros: number; transport: Parameters<typeof suggest>[3];
};
type Routing = { profile: Profile; binding: Binding };

// Installed only by the server operator. Bindings require explicit deployment and profile activation.
export async function routeSuggestion(policy: Library["policy"], bindings: readonly Binding[],
  purpose: "APP_BRIEF_TO_DRAFT" | "APP_SCHEMA_SUGGEST", scenario: Parameters<typeof suggest>[2],
  reserve: (maxMicros: number) => Promise<boolean>, signal: AbortSignal) {
  const routes: Routing[] = [];
  for (const profile of policy.profiles) {
    const binding = bindings.find(b => b.id === profile.id && b.protocol === profile.protocol && b.region === profile.region);
    if (binding && profile.retention === "none" && profile.purposes.includes(purpose)) routes.push({ profile, binding });
  }
  if (!routes.length) throw new Error("NO_APPROVED_PROVIDER");
  let reserved = 0;
  for (const { profile, binding } of routes.filter(r => r.profile.region === routes[0].profile.region).slice(0, 2)) {
    signal.throwIfAborted();
    const { inputMicros, outputMicros } = binding;
    if (![inputMicros, outputMicros].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1000000)) throw new Error("INVALID_PRICE");
    const max = 4096 * (inputMicros + outputMicros);
    if (reserved + max > policy.budgetCents * 10000 || !await reserve(max)) throw new Error("AI_BUDGET");
    reserved += max;
    signal.throwIfAborted();
    const timeout = AbortSignal.timeout(typeof scenario === "object" ? 90000 : 30000);
    const combined = AbortSignal.any([signal, timeout]);
    const start = Date.now();
    try {
      const result = await suggest(profile, binding.model, scenario, binding.transport, combined);
      combined.throwIfAborted();
      return { ...result, profile: profile.id, elapsedMs: Date.now() - start, reserved,
        costMicros: result.input * inputMicros + result.output * outputMicros };
    } catch (error) {
      signal.throwIfAborted();
      if (!timeout.aborted && !(error instanceof Error && error.message === "PROVIDER_UNAVAILABLE")) throw new Error("AI_INVALID_OUTPUT");
    }
  }
  throw new Error("AI_UNAVAILABLE");
}

// Transport used by the integration harness only. No user-controlled host, credentials, redirects or production wiring.
export function loopbackTransport(port: number, headers: Record<string, string> = {}): Binding["transport"] {
  if (process.env.NODE_ENV !== "test" || !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("TEST_ONLY");
  return httpTransport("http://127.0.0.1:" + port, headers);
}

// Restricted to operator-approved HTTPS origins. Origin and secrets must come from a reviewed operator binding.
export function providerTransport(origin: string, approvedOrigins: ReadonlySet<string>, headers: Record<string, string>) {
  const url = new URL(origin);
  if (url.protocol !== "https:" || origin !== url.origin || !approvedOrigins.has(origin)) throw new Error("UNAPPROVED_ORIGIN");
  const auth: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!["authorization", "x-api-key", "anthropic-version"].includes(key) || !value || /[\r\n]/.test(value)) throw new Error("INVALID_HEADER");
    auth[key] = value;
  }
  return httpTransport(origin, auth);
}

function httpTransport(origin: string, headers: Record<string, string>): Binding["transport"] {
  return async (path, body, signal) => {
    if (!["/v1/messages", "/v1/chat/completions"].includes(path)) throw new Error("INVALID_PROTOCOL");
    const response = await fetch(origin + (origin === gemini ? "/v1beta/openai/chat/completions" : path), { method: "POST", redirect: "error", signal,
      body: JSON.stringify(body), headers: { ...headers, "Content-Type": "application/json" } });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error(response.status >= 500 ? "PROVIDER_UNAVAILABLE" : "PROVIDER_DENIED");
    }
    const reader = response.body.getReader();
    let bytes = 0;
    const chunks: Uint8Array[] = [];
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > (("max_tokens" in body && body.max_tokens === 4096) ? 65536 : 16384)) throw new Error("OUTPUT_LIMIT");
        chunks.push(value);
      }
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } finally { await reader.cancel(); }
  };
}
