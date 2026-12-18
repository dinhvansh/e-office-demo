import { Prisma } from "@prisma/client";
import { ApiError } from "../../src/core/errors/api-error";
import type { ApplicationManifest, Field } from "../../src/modules/applications/manifest";
import { numericTypes } from "../../src/modules/applications/record.validation";
import type { planList } from "../../src/modules/applications/record.query";
import type { RecordContext } from "../../src/modules/applications/record.service";
import type { RecordRepository, RecordWrite, RecordEvent, RowScope, StoredRecord } from "../../src/modules/applications/record.repository";
import type { CanonicalJson } from "../../src/modules/dynamicForms/canonicalJson";

// Isolated contract fixture. Never used as a fallback by the server.
function sameEnvironment(row: StoredRecord, scope: Pick<RowScope, "tenant_id" | "app_id" | "environment">) {
  return row.tenant_id === scope.tenant_id && row.app_id === scope.app_id && row.environment === scope.environment;
}

function inScope(row: StoredRecord, scope: RowScope) {
  return sameEnvironment(row, scope) && row.entity_key === scope.entity_key &&
    (!("owner_id" in scope) || row.owner_id === scope.owner_id) &&
    (typeof scope.state === "string" ? row.state === scope.state : scope.state.in.includes(row.state));
}

function column(row: StoredRecord, field?: Field) {
  if (!field) return null;
  return (field.type === "COMPUTED" ? row.computed_json : row.input_json)[field.key] ?? null;
}

const BigDecimal = Prisma.Decimal.clone({ precision: 80 });

function compareRows(a: StoredRecord, b: StoredRecord, field?: Field) {
  const left = column(a, field);
  const right = column(b, field);
  if (left == null && right != null) return 1;
  if (left != null && right == null) return -1;
  if (left != null && right != null && field && numericTypes.has(field.type)) {
    const diff = new BigDecimal(String(left)).cmp(String(right));
    if (diff) return diff;
  } else if (left !== right) return String(left) < String(right) ? -1 : 1;
  return a.id.localeCompare(b.id);
}

type History = RecordEvent & { id: string; created_at: Date };

export class RecordFixture implements RecordRepository {
  writes = new Map<string, RecordWrite>();
  events = new Map<string, History[]>();
  private releases = new Map<string, ApplicationManifest>();

  register(ctx: Pick<RecordContext, "tenantId" | "appId" | "environment" | "releaseId" | "manifest">) {
    this.releases.set(JSON.stringify([ctx.tenantId, ctx.appId, ctx.environment, ctx.releaseId]), structuredClone(ctx.manifest));
  }

  async transaction<T>(operation: () => Promise<T>) {
    const writes = structuredClone(this.writes);
    const events = structuredClone(this.events);
    try { return await operation(); }
    catch (error) {
      this.writes = writes;
      this.events = events;
      throw error;
    }
  }

  async pinned(scope: RowScope, releaseId: string) {
    const key = JSON.stringify([scope.tenant_id, scope.app_id, scope.environment, releaseId]);
    return this.releases.get(key)?.entities.find(entity => entity.key === scope.entity_key);
  }

  async find(scope: RowScope, id: string) {
    const item = this.writes.get(id);
    return item && inScope(item.row, scope) ? structuredClone(item.row) : null;
  }

  async referencesTo(scope: RowScope, id: string) {
    return [...this.writes.values()].some(write => sameEnvironment(write.row, scope) &&
      write.links.some(link => link.target_id === id));
  }

  async reaches(scope: RowScope, start: string, goal: string) {
    const seen = new Set<string>();
    const queue = [start];
    while (queue.length) {
      const id = queue.pop()!;
      if (id === goal || seen.size > 1000) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      const write = this.writes.get(id);
      if (!write || !inScope(write.row, scope)) continue;
      for (const link of write.links) queue.push(link.target_id);
    }
    return false;
  }

  async save(write: RecordWrite) {
    const { row, event, reservations, expectedVersion } = write;
    const current = this.writes.get(row.id)?.row;
    if ((current?.row_version ?? null) !== expectedVersion ||
        (current && (!sameEnvironment(current, row) || current.entity_key !== row.entity_key ||
          current.owner_id !== row.owner_id || current.release_id !== row.release_id))) {
      throw ApiError.conflict("Stale record", "APP_RECORD_VERSION_CONFLICT");
    }
    for (const other of this.writes.values()) {
      if (other.row.id === row.id || other.row.entity_key !== row.entity_key || !sameEnvironment(other.row, row)) continue;
      if (reservations.some(cell => other.reservations.some(existing => existing.field_key === cell.field_key &&
        existing.normalized_value === cell.normalized_value))) throw ApiError.conflict("Code in use", "APP_VALUE_CONFLICT");
    }
    this.writes.set(row.id, structuredClone(write));
    const events = this.events.get(row.id) ?? [];
    events.push({ ...event, id: String(events.length + 1), created_at: row.updated_at });
    this.events.set(row.id, events);
  }

  async page(plan: ReturnType<typeof planList>, anchor: StoredRecord | null) {
    const sign = plan.direction === "asc" ? 1 : -1;
    const compare = (a: StoredRecord, b: StoredRecord) => compareRows(a, b, plan.order) * sign;
    const rows = [...this.writes.values()].map(write => write.row)
      .filter(row => inScope(row, plan.scope) && (!plan.field || column(row, plan.field) === plan.match));
    return { rows: rows.filter(row => !anchor || compare(row, anchor) > 0).sort(compare).slice(0, plan.limit + 1), total: rows.length };
  }

  async group(scope: RowScope, by?: Field, sum?: Field) {
    const map = new Map<CanonicalJson, { value: CanonicalJson; count: number; total?: string }>();
    const empty = (value: CanonicalJson) => ({ value, count: 0, ...(sum && { total: "0" }) });
    if (!by) map.set(null, empty(null));
    for (const { row } of this.writes.values()) {
      if (!inScope(row, scope)) continue;
      const key = column(row, by);
      const group = map.get(key) ?? empty(key);
      group.count++;
      if (sum) group.total = new BigDecimal(group.total!).plus(String(column(row, sum) ?? 0)).toFixed();
      map.set(key, group);
    }
    return [...map.values()].sort((a, b) => String(a.value).localeCompare(String(b.value))).slice(0, 101);
  }

  async history(scope: RowScope, id: string) {
    if (!await this.find(scope, id)) return [];
    return (this.events.get(id) ?? []).slice(-100).reverse();
  }
}
