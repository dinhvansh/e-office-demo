import { z } from "zod";
import { compileManifest, diffManifest } from "../../src/modules/applications/manifest";
import { Failure } from "./sdk";

const packageSchema = z.strictObject({ format: z.literal("eoffice-sandbox/v1"), environment: z.literal("TEST"),
  baseHash: z.string().regex(/^[0-9a-f]{64}$/), manifest: z.record(z.string(), z.unknown()) });
const localPair = z.strictObject({ format: z.literal("eoffice-local/v1"), environment: z.enum(["DEV", "TEST"]),
  base: z.record(z.string(), z.unknown()), manifest: z.record(z.string(), z.unknown()),
  baseHash: z.string().regex(/^[0-9a-f]{64}$/) });
const fixture = compileManifest({ schemaVersion: "1.0", policyRef: "owner", code: "TRAVEL", name: "Công tác",
  entities: [{ key: "requests", fields: [{ key: "title", type: "TEXT", label: "Tiêu đề", required: true }] }],
  forms: [{ entity: "requests", sections: [{ title: "Chung", fields: ["title"] }] }] });
export function metadata(command: "export" | "validate" | "plan", input = "") {
  if (command === "export") return { format: "eoffice-sandbox/v1", environment: "TEST", baseHash: fixture.hash,
    manifest: structuredClone(fixture.manifest) };
  if (Buffer.byteLength(input) > 1048576) throw new Failure("INVALID_INPUT");
  const raw = JSON.parse(input);
  if (command === "validate" && raw?.schemaVersion === "1.0") {
    const result = compileManifest(raw);
    return { candidateHash: result.hash, unresolvedDependencies: result.dependencies.length, eligibleForPromotion: false };
  }
  const pkg = z.discriminatedUnion("format", [packageSchema, localPair]).parse(raw);
  const base = pkg.format === "eoffice-local/v1" ? compileManifest(pkg.base) : fixture;
  if (pkg.baseHash !== base.hash) throw new Failure("CONFLICT");
  const candidate = compileManifest(pkg.manifest);
  if (candidate.manifest.code !== base.manifest.code || candidate.dependencies.length || base.dependencies.length) throw new Failure("DENIED");
  const summary = { baseHash: base.hash, candidateHash: candidate.hash, environment: pkg.environment,
    eligibleForPromotion: false };
  return command === "validate" ? summary : { ...summary, ...diffManifest(base.manifest, candidate.manifest) };
}
