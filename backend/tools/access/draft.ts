import { z } from "zod";
import { makeDraft, type Actor, type State } from "../../src/modules/applications/lifecycle";
import { requireAction } from "../../src/modules/applications/policy";
import { canonicalizeJson } from "../../src/modules/dynamicForms/canonicalJson";
import { Failure } from "./sdk";

const command = z.strictObject({ operation: z.literal("draft"), operationId: z.string().uuid(),
  version: z.number().int().nonnegative(), manifest: z.record(z.string(), z.unknown()) });
type Receipt = { digest: string; version: number; hash: string };

// Test one workspace in memory. No adapter can invoke this function.
export function rehearsal(initial: State, principal: () => Actor) {
  const state = structuredClone(initial);
  const receipts = new Map<string, Receipt>();
  function plan(raw: unknown) {
    const actor = principal();
    requireAction(actor.role, "edit");
    if (state.scope.environment !== "TEST") throw new Failure("DENIED");
    const input = command.parse(raw);
    const digest = canonicalizeJson({ scope: state.scope, actor: actor.userId, input }).hash;
    return { actor, input, digest };
  }
  function preview(raw: unknown) {
    const { actor, input, digest } = plan(raw);
    const draft = makeDraft(state, actor, input.version, input.manifest);
    return { hash: draft.hash, digest, expires: Date.now() + 60000 };
  }
  // The test harness simulates a separate, trusted human confirmation event.
  let intent: ReturnType<typeof preview> | undefined;
  return {
    preview,
    confirm(raw: unknown, expected: string) {
      const next = preview(raw);
      if (next.digest !== expected) throw new Failure("CONFLICT");
      intent = next;
    },
    apply(raw: unknown): Receipt {
      const { actor, input, digest } = plan(raw);
      const prior = receipts.get(input.operationId);
      if (prior) {
        if (prior.digest !== digest) throw new Failure("CONFLICT");
        return { ...prior };
      }
      if (!intent || intent.digest !== digest || intent.expires <= Date.now()) throw new Failure("DENIED");
      const draft = makeDraft(state, actor, input.version, input.manifest);
      if (draft.hash !== intent.hash) throw new Failure("CONFLICT");
      const receipt = { digest, hash: draft.hash, version: draft.lock_version };
      state.draft = draft;
      state.revision = draft.lock_version;
      receipts.set(input.operationId, receipt);
      intent = undefined;
      return { ...receipt };
    },
  };
}
