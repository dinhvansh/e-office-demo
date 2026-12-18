import { ApiError } from "../../core/errors/api-error";
import { canonicalizeJson } from "../dynamicForms/canonicalJson";
import { type ApplicationManifest, diffManifest } from "./manifest";
import { validateRecord, resolveEntity, type Values } from "./record.validation";
import { projection } from "./record.query";

export type Sample = { entity: string; input: Values };

// Dry run on synthetic data supplied by a builder. No live values, writes or guessed renames.
// Publication never rewrites pinned rows. A projection backfill operates per immutable release.
export function rehearseEvolution(previous: ApplicationManifest, next: ApplicationManifest, samples: Sample[]) {
  if (samples.length > 100) throw ApiError.badRequest("Too many sample rows", "APP_SAMPLE_LIMIT");
  const diff = diffManifest(previous, next);
  if (!diff.compatible) return { ...diff, checked: 0, unchanged: 0, failures: [] };
  const failures: { index: number; code: string }[] = [];
  let unchanged = 0;
  for (const [index, sample] of samples.entries()) {
    try {
      const before = validateRecord(resolveEntity(previous, sample.entity), sample.input);
      const after = validateRecord(resolveEntity(next, sample.entity), before.input);
      if (canonicalizeJson(before).hash === canonicalizeJson(after).hash) unchanged++;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      failures.push({ index, code: error.code });
    }
  }
  return { ...diff, compatible: failures.length === 0, checked: samples.length, unchanged, failures };
}

export function planProjectionBackfill(manifest: ApplicationManifest, sample: Sample) {
  const entity = resolveEntity(manifest, sample.entity);
  const { input, computed } = validateRecord(entity, sample.input);
  return entity.fields.flatMap(field => {
    if (!field.indexed || field.sensitive) return [];
    const value = field.type === "COMPUTED" ? computed[field.key] : input[field.key];
    return value == null ? [] : [{ field_key: field.key, ...projection(field, value) }];
  });
}
