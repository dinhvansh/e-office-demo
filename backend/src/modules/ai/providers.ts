import { designPrompt, materialize, type DesignContext } from "./designer";
import { z } from "zod";
import type { Library } from "./library";

type Profile = Library["policy"]["profiles"][number];
type Transport = (path: string, body: object, signal: AbortSignal) => Promise<unknown>;
const count = z.number().int().nonnegative().max(4096);
const result = z.strictObject({ fields: z.array(z.enum(["supplier", "budget", "payment_note", "destination", "has_flight"])).min(1).max(5) })
  .refine(value => new Set(value.fields).size === value.fields.length);
const chat = z.object({ choices: z.array(z.object({ finish_reason: z.literal("stop"),
  message: z.object({ content: z.string().max(16000) }) })).length(1),
  usage: z.object({ prompt_tokens: count, completion_tokens: count }) });
const messages = z.object({ stop_reason: z.literal("end_turn"),
  content: z.array(z.object({ type: z.literal("text"), text: z.string().max(16000) })).length(1),
  usage: z.object({ input_tokens: count, output_tokens: count }) });

// Model, origin and credentials are bound server-side. Only opt-in designs carry a synthetic brief.
export async function suggest(profile: Profile, model: string, scenario: "PURCHASE" | "PAYMENT" | "TRAVEL" | DesignContext,
  send: Transport, signal: AbortSignal) {
  const preset = typeof scenario === "string" ? scenario : "PURCHASE";
  const allowed: string[] = { PURCHASE: ["supplier", "budget"], PAYMENT: ["payment_note"], TRAVEL: ["destination", "has_flight"] }[preset];
  const need = {
    PURCHASE: "Record the supplier and planned budget for a purchase request.",
    PAYMENT: "Record the reason for a payment in a payment note.",
    TRAVEL: "Record the destination and whether the traveler needs a flight.",
  }[preset];
  const content = typeof scenario === "object" ? designPrompt(scenario) : need + " Choose at least one field. Include each relevant key once from " + JSON.stringify(allowed)
    + '. Return only a JSON object with a non-empty "fields" array of exact keys. Never return an empty array.';
  const request = { model, max_tokens: typeof scenario === "object" ? 4096 : 2048, messages: [{ role: "user", content }] };
  let json: string, input: number, output: number;
  if (profile.protocol === "chat") {
    const response = chat.parse(await send("/v1/chat/completions", { ...request, response_format: { type: "json_object" } }, signal));
    json = response.choices[0].message.content;
    input = response.usage.prompt_tokens;
    output = response.usage.completion_tokens;
  } else {
    const response = messages.parse(await send("/v1/messages", request, signal));
    json = response.content[0].text;
    input = response.usage.input_tokens;
    output = response.usage.output_tokens;
  }
  if (typeof scenario === "object") return { ...materialize(scenario, JSON.parse(json)), input, output };
  const { fields } = result.parse(JSON.parse(json));
  if (fields.some(key => !allowed.includes(key))) throw new Error("UNSAFE_OUTPUT");
  return { fields, input, output };
}

export async function rehearse(profile: Profile) {
  const json = JSON.stringify({ fields: ["supplier", "budget"] });
  const started = Date.now();
  const output = await suggest(profile, "fixture", "PURCHASE", async path => path === "/v1/messages"
    ? { stop_reason: "end_turn", content: [{ type: "text", text: json }], usage: { input_tokens: 20, output_tokens: 8 } }
    : { choices: [{ finish_reason: "stop", message: { content: json } }], usage: { prompt_tokens: 20, completion_tokens: 8 } },
  AbortSignal.timeout(3000));
  return { ...output, profile: profile.id, elapsedMs: Date.now() - started, costCents: 0, external: false };
}
