import { client, type Binding } from "./sdk";
import { session } from "./adapters";

const resource = "https://eoffice.invalid/mcp";
const metadata = "https://eoffice.invalid/.well-known/oauth-protected-resource/mcp";
const issuer = "https://issuer.invalid";
const challenge = () => new Response(null, { status: 401,
  headers: { "WWW-Authenticate": 'Bearer resource_metadata="' + metadata + '"' } });

// In-process transport characterization. No network listener or session credential cache.
export function remoteBoundary(verify: (request: Request, audience: string, issuer: string) => Promise<Binding | null>) {
  let active: { actor: number; tenant: number; receive: ReturnType<typeof session> } | undefined;
  let current: Binding | undefined;
  let busy = false;
  return async (request: Request) => {
    if (request.url === metadata && request.method === "GET") return Response.json({ resource, authorization_servers: [issuer],
      scopes_supported: ["capabilities:read", "requests:catalog:read"] });
    if (request.url !== resource || request.headers.get("origin") !== "https://console.invalid") return new Response(null, { status: 403 });
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "")) return new Response(null, { status: 415 });
    if (busy) return new Response(null, { status: 429 });
    busy = true;
    try {
      if (!request.body) return new Response(null, { status: 400 });
      const reader = request.body.getReader();
      const parts: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 8192) return new Response(null, { status: 413 });
          parts.push(value);
        }
      } finally { await reader.cancel(); }
      current = await verify(request, resource, issuer);
      if (!current) return challenge();
      const api = client(current, "mcp");
      if (!api.allowed("capabilities") && !api.allowed("types")) return new Response(null, { status: 403 });
      const { actor, tenant } = current;
      if (active && (active.actor !== actor || active.tenant !== tenant)) return new Response(null, { status: 403 });
      // The protocol state is isolated per connection. Every request supplies a new downstream binding.
      if (!active) active = { actor, tenant, receive: session(client({ actor, tenant,
        get: (...args) => current!.get(...args), current: () => current!.current(), audit: event => current!.audit(event) }, "mcp")) };
      const result = await active.receive(Buffer.concat(parts).toString("utf8"));
      return result ? Response.json(result, { headers: { "Cache-Control": "no-store" } }) : new Response(null, { status: 202 });
    } catch { return challenge(); }
    finally { current = undefined; busy = false; }
  };
}
