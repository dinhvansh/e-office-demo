import { z } from "zod";
import { Failure, reads, type Client, type Read } from "./sdk";

const keys = Object.keys(reads) as Read[];
const exit = { INVALID_INPUT: 2, AUTH_REQUIRED: 3, DENIED: 4, CONFLICT: 5, UNAVAILABLE: 6, INVALID_RESPONSE: 1 };
export async function cli(api: Client, args: string[]) {
  try {
    const key = keys.find(k => JSON.stringify(args) === JSON.stringify(["--profile", "sandbox", ...reads[k][3].split(" "), "--json"]));
    if (!key || api.channel !== "cli") throw new Failure("INVALID_INPUT");
    return { status: 0, body: { ok: true, data: await api.read(key) } };
  } catch (e) {
    const code = e instanceof Failure ? e.code : "UNAVAILABLE";
    return { status: exit[code], body: { ok: false, error: { code } } };
  }
}
const empty = z.strictObject({});
const init = z.strictObject({ protocolVersion: z.string().max(32), capabilities: z.record(z.string(), z.unknown()),
  clientInfo: z.object({ name: z.string().max(100), version: z.string().max(80) }) });
const call = z.strictObject({ name: z.string().max(64), arguments: empty.optional() });
const envelope = z.strictObject({ jsonrpc: z.literal("2.0"), id: z.union([z.string().max(64), z.number().int().safe()]).optional(),
  method: z.string().max(80), params: z.unknown().optional() });
const inputSchema = { type: "object", properties: {}, additionalProperties: false };
export function session(api: Client) {
  let state = 0;
  return async function receive(line: string) {
    let id: number | string | null = null;
    const error = (code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
    const reply = (result: unknown) => ({ jsonrpc: "2.0", id, result });
    if (Buffer.byteLength(line) > 8192) return error(-32600, "Invalid request");
    let raw: unknown;
    try { raw = JSON.parse(line); } catch { return error(-32700, "Parse error"); }
    const req = envelope.safeParse(raw);
    if (!req.success || api.channel !== "mcp") return error(-32600, "Invalid request");
    const { method, params = {} } = req.data;
    if (req.data.id === undefined) {
      if (method === "notifications/initialized" && state === 1 && empty.safeParse(params).success) state = 2;
      return;
    }
    id = req.data.id;
    if (method === "initialize" && state === 0 && init.safeParse(params).success) {
      state = 1;
      return reply({ protocolVersion: "2025-06-18", capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "eoffice-sandbox", version: "0.1.0" } });
    }
    if (state !== 2) return error(-32600, "Initialize first");
    if (method === "ping") return reply({});
    if (method === "tools/list" && empty.safeParse(params).success) {
      const tools = [];
      for (const k of keys) {
        if (!reads[k][4] || !api.allowed(k)) continue;
        try { await api.read(k); } catch { continue; }
        tools.push({ name: reads[k][4], description: k === "types" ? "Published request types" : "Feature flags",
          inputSchema, annotations: { readOnlyHint: true } });
      }
      return reply({ tools });
    }
    if (method !== "tools/call") return error(-32601, "Method not found");
    const input = call.safeParse(params);
    const key = input.success && keys.find(k => reads[k][4] && reads[k][4] === input.data.name);
    if (!key) return error(-32602, "Invalid tool or arguments");
    try {
      const data = await api.read(key);
      const text = JSON.stringify(data);
      if (Buffer.byteLength(text) > 32768) throw new Failure("INVALID_RESPONSE");
      return reply({ content: [{ type: "text", text }] });
    } catch (e) {
      return reply({ isError: true, content: [{ type: "text", text: e instanceof Failure ? e.code : "UNAVAILABLE" }] });
    }
  };
}
