import type { CanonicalJson } from "../dynamicForms/canonicalJson";
import type { Entity, Field } from "./manifest";
import type { planList, projection, recordScope } from "./record.query";
import type { Values } from "./record.validation";

export type RowScope = ReturnType<typeof recordScope>;
export type StoredRecord = {
  id: string; tenant_id: number; app_id: string; environment: string; entity_key: string;
  release_id: string; owner_id: number; state: string; row_version: number;
  input_json: Values; computed_json: Values; created_at: Date; updated_at: Date;
};
export type RecordEvent = {
  kind: string; actor_id: number; metadata: { row_version: number; release_id: string; state: string };
};
export type RecordWrite = {
  row: StoredRecord; expectedVersion: number | null; event: RecordEvent;
  indexes: Array<{ field_key: string } & ReturnType<typeof projection>>;
  reservations: Array<{ field_key: string; normalized_value: string }>;
  links: Array<{ field_key: string; target_id: string }>;
};
export type RecordGroup = { value: CanonicalJson; count: number; total?: string };

// All methods operate on the same caller-owned transaction. The caller locks
// environment mutations before resolving membership and the active release.
export interface RecordRepository {
  find(scope: RowScope, id: string): Promise<StoredRecord | null>;
  pinned(scope: RowScope, releaseId: string): Promise<Entity | undefined>;
  referencesTo(scope: RowScope, id: string): Promise<boolean>;
  // For a self-referencing hierarchy only. Fail closed on an over-deep path.
  reaches(scope: RowScope, start: string, goal: string): Promise<boolean>;
  // A uniqueness or optimistic conflict must fail the entire transaction.
  save(write: RecordWrite): Promise<void>;
  // Enforce scope before filtering, counting, ordering and keyset pagination.
  page(plan: ReturnType<typeof planList>, anchor: StoredRecord | null): Promise<{ rows: StoredRecord[]; total: number }>;
  group(scope: RowScope, by?: Field, sum?: Field): Promise<RecordGroup[]>;
  history(scope: RowScope, id: string): Promise<Array<RecordEvent & { id: string; created_at: Date }>>;
}
