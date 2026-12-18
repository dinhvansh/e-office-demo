import { Prisma } from "@prisma/client";
import { ApiError } from "../../core/errors/api-error";
import type { ApplicationManifest, Field } from "./manifest";
import { projection, type planList } from "./record.query";
import type { RecordEvent, RecordGroup, RecordRepository, RecordWrite, RowScope, StoredRecord } from "./record.repository";
import { numericTypes } from "./record.validation";

const { sql, empty, join } = Prisma;
type Plan = ReturnType<typeof planList>;
type History = RecordEvent & { id: string; created_at: Date };

function visible(scope: RowScope) {
  const owner = "owner_id" in scope ? sql`AND r.owner_id = ${scope.owner_id}` : empty;
  const state = typeof scope.state === "string"
    ? sql`r.state = ${scope.state}` : sql`r.state IN (${join(scope.state.in)})`;
  return sql`r.tenant_id = ${scope.tenant_id} AND r.app_id = ${scope.app_id}::uuid
    AND r.environment = ${scope.environment} AND r.entity_key = ${scope.entity_key} AND ${state} ${owner}`;
}

// Only static SQL fragments supply aliases and column names. Field keys are always bound values.
function indexJoin(alias: Prisma.Sql, field: Field) {
  return sql`LEFT JOIN platform_record_indexes ${alias}
    ON (${alias}.tenant_id, ${alias}.app_id, ${alias}.environment, ${alias}.entity_key, ${alias}.record_id)
     = (r.tenant_id, r.app_id, r.environment, r.entity_key, r.id)
    AND ${alias}.field_key = ${field.key}`;
}

function column(alias: Prisma.Sql, field: Field) {
  if (numericTypes.has(field.type)) return sql`${alias}.decimal_value`;
  if (field.type === "DATE" || field.type === "DATETIME") return sql`${alias}.date_value`;
  if (field.type === "BOOLEAN") return sql`${alias}.boolean_value`;
  return sql`${alias}.text_value`;
}

function parameter(field: Field, value: unknown) {
  const cell = projection(field, value);
  if (cell.decimal_value != null) return sql`${cell.decimal_value}::numeric`;
  if (cell.date_value != null) return sql`${cell.date_value}::timestamptz`;
  if (cell.boolean_value != null) return sql`${cell.boolean_value}::boolean`;
  return sql`${cell.text_value}::text`;
}

function afterAnchor(plan: Plan, anchor: StoredRecord | null, key: Prisma.Sql) {
  if (!anchor) return empty;
  const asc = plan.direction === "asc";
  const op = asc ? sql`>` : sql`<`;
  const tie = sql`r.id ${op} ${anchor.id}::uuid`;
  const field = plan.order;
  if (!field) return sql`AND ${tie}`;
  const value = (field.type === "COMPUTED" ? anchor.computed_json : anchor.input_json)[field.key];
  // Ascending order places missing values last. Descending reverses the entire order including ties.
  if (value == null) return asc
    ? sql`AND (${key} IS NULL AND ${tie})`
    : sql`AND (${key} IS NOT NULL OR ${tie})`;
  return sql`AND ((${key}, r.id) ${op} (${parameter(field, value)}, ${anchor.id}::uuid)
    ${asc ? sql`OR ${key} IS NULL` : empty})`;
}

function groupKey(field: Field) {
  const key = column(sql`g`, field);
  if (field.type === "INTEGER") return sql`${key}::double precision`; // validated safe integers
  if (numericTypes.has(field.type)) return sql`trim_scale(${key})::text`;
  if (field.type === "DATE") return sql`to_char(${key} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
  if (field.type === "DATETIME") return sql`to_char(${key} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
  return key;
}

const stale = () => ApiError.conflict("Record changed. Reload before editing", "APP_RECORD_VERSION_CONFLICT");

export class PostgresRecords implements RecordRepository {
  constructor(private readonly tx: Prisma.TransactionClient) {}

  async find(scope: RowScope, id: string) {
    const [record] = await this.tx.$queryRaw<StoredRecord[]>(sql`
      SELECT r.* FROM platform_records r WHERE ${visible(scope)} AND r.id = ${id}::uuid`);
    return record ?? null;
  }

  async pinned(scope: RowScope, releaseId: string) {
    const [release] = await this.tx.$queryRaw<{ manifest: ApplicationManifest }[]>(sql`
      SELECT manifest FROM platform_app_releases WHERE tenant_id = ${scope.tenant_id}
        AND app_id = ${scope.app_id}::uuid AND environment = ${scope.environment} AND id = ${releaseId}::uuid`);
    return release?.manifest.entities.find(entity => entity.key === scope.entity_key);
  }

  async referencesTo(scope: RowScope, id: string) {
    // Check the visible target. Inbound references may belong to other entities or owners.
    const [result] = await this.tx.$queryRaw<{ found: boolean }[]>(sql`
      SELECT EXISTS (
        SELECT 1 FROM platform_records r JOIN platform_record_links l
          ON (l.tenant_id, l.app_id, l.environment, l.target_id) = (r.tenant_id, r.app_id, r.environment, r.id)
        WHERE ${visible(scope)} AND r.id = ${id}::uuid
      ) AS found`);
    return result.found;
  }

  async reaches(scope: RowScope, start: string, goal: string) {
    // UNION deduplicates converging paths at each depth. Reject unresolved walks at either bound.
    const [result] = await this.tx.$queryRaw<{ blocked: boolean }[]>(sql`
      WITH RECURSIVE walk(id, depth) AS (
        SELECT r.id, 0 FROM platform_records r WHERE ${visible(scope)} AND r.id = ${start}::uuid
        UNION
        SELECT r.id, w.depth + 1 FROM walk w
        JOIN platform_record_links l ON l.record_id = w.id
        JOIN platform_records r ON (l.tenant_id, l.app_id, l.environment, l.entity_key, l.target_id)
          = (r.tenant_id, r.app_id, r.environment, r.entity_key, r.id)
        WHERE ${visible(scope)} AND w.depth < 100
      )
      SELECT count(*) > 1000 OR COALESCE(bool_or(id = ${goal}::uuid OR depth = 100), false) AS blocked
      FROM (SELECT id, depth FROM walk LIMIT 1001) bounded`);
    return result.blocked;
  }

  async save(write: RecordWrite) {
    const { row: r, expectedVersion, indexes, reservations, links, event } = write;
    if (r.row_version !== (expectedVersion ?? 0) + 1) throw stale();
    const identity = sql`${r.tenant_id}, ${r.app_id}::uuid, ${r.environment}, ${r.entity_key}, ${r.id}::uuid`;
    const input = JSON.stringify(r.input_json);
    const computed = JSON.stringify(r.computed_json);
    const changed = await this.tx.$executeRaw(expectedVersion === null
      ? sql`INSERT INTO platform_records
          (tenant_id, app_id, environment, entity_key, id, release_id, owner_id, state, row_version,
           input_json, computed_json, created_at, updated_at)
        VALUES (${identity}, ${r.release_id}::uuid, ${r.owner_id}, ${r.state}, ${r.row_version},
          ${input}::jsonb, ${computed}::jsonb, ${r.created_at}, ${r.updated_at})
        ON CONFLICT (id) DO NOTHING`
      : sql`UPDATE platform_records SET state = ${r.state}, row_version = ${r.row_version},
          input_json = ${input}::jsonb, computed_json = ${computed}::jsonb, updated_at = ${r.updated_at}
        WHERE (tenant_id, app_id, environment, entity_key, id) = (${identity})
          AND owner_id = ${r.owner_id} AND release_id = ${r.release_id}::uuid AND row_version = ${expectedVersion}`);
    if (changed !== 1) throw stale();

    if (expectedVersion !== null) {
      const source = sql`(tenant_id, app_id, environment, entity_key, record_id) = (${identity})`;
      await this.tx.$executeRaw(sql`DELETE FROM platform_record_indexes WHERE ${source}`);
      await this.tx.$executeRaw(sql`DELETE FROM platform_record_unique_values WHERE ${source}`);
      await this.tx.$executeRaw(sql`DELETE FROM platform_record_links WHERE ${source}`);
    }
    if (reservations.length) {
      const inserted = await this.tx.$executeRaw(sql`INSERT INTO platform_record_unique_values
        (tenant_id, app_id, environment, entity_key, record_id, field_key, normalized_value)
        VALUES ${join(reservations.map(cell => sql`(${identity}, ${cell.field_key}, ${cell.normalized_value})`))}
        ON CONFLICT DO NOTHING`);
      if (inserted !== reservations.length) throw ApiError.conflict("Value already in use", "APP_VALUE_CONFLICT");
    }
    if (indexes.length) {
      await this.tx.$executeRaw(sql`INSERT INTO platform_record_indexes
        (tenant_id, app_id, environment, entity_key, record_id, field_key, text_value, decimal_value, date_value, boolean_value)
        VALUES ${join(indexes.map(cell => sql`(${identity}, ${cell.field_key}, ${cell.text_value ?? null},
          ${cell.decimal_value ?? null}::numeric, ${cell.date_value ?? null}::timestamptz, ${cell.boolean_value ?? null}::boolean)`))}`);
    }
    if (links.length) {
      await this.tx.$executeRaw(sql`INSERT INTO platform_record_links
        (tenant_id, app_id, environment, entity_key, record_id, field_key, target_id)
        VALUES ${join(links.map(link => sql`(${identity}, ${link.field_key}, ${link.target_id}::uuid)`))}`);
    }
    await this.tx.$executeRaw(sql`INSERT INTO platform_app_events
      (tenant_id, app_id, environment, actor_id, kind, record_id, metadata)
      VALUES (${r.tenant_id}, ${r.app_id}::uuid, ${r.environment}, ${event.actor_id}, ${event.kind},
        ${r.id}::uuid, ${JSON.stringify(event.metadata)}::jsonb)`);
  }

  async page(plan: Plan, anchor: StoredRecord | null) {
    const { scope, field, order, direction, limit } = plan;
    const filter = field ? indexJoin(sql`f`, field) : empty;
    const match = field ? sql`AND ${column(sql`f`, field)} = ${parameter(field, plan.match)}` : empty;
    const where = sql`WHERE ${visible(scope)} ${match}`;
    const [count] = await this.tx.$queryRaw<{ total: number }[]>(sql`
      SELECT count(*)::int AS total FROM platform_records r ${filter} ${where}`);

    const sort = order ? indexJoin(sql`s`, order) : empty;
    const key = order ? column(sql`s`, order) : empty;
    const dir = direction === "asc" ? sql`ASC` : sql`DESC`;
    const rows = await this.tx.$queryRaw<StoredRecord[]>(sql`
      SELECT r.* FROM platform_records r ${filter} ${sort}
      ${where} ${afterAnchor(plan, anchor, key)}
      ORDER BY ${order ? sql`${key} ${dir},` : empty} r.id ${dir} LIMIT ${limit + 1}`);
    return { rows, total: count.total };
  }

  async group(scope: RowScope, by?: Field, sum?: Field) {
    const total = sum ? sql`, trim_scale(COALESCE(sum(m.decimal_value), 0))::text AS total` : empty;
    return this.tx.$queryRaw<RecordGroup[]>(sql`
      SELECT ${by ? groupKey(by) : sql`NULL::text`} AS value, count(*)::int AS count ${total}
      FROM platform_records r ${by ? indexJoin(sql`g`, by) : empty} ${sum ? indexJoin(sql`m`, sum) : empty}
      WHERE ${visible(scope)}
      ${by ? sql`GROUP BY 1 ORDER BY 1 NULLS LAST LIMIT 101` : empty}`);
  }

  async history(scope: RowScope, id: string) {
    return this.tx.$queryRaw<History[]>(sql`
      SELECT e.id, e.kind, e.actor_id, e.metadata, e.created_at FROM platform_app_events e
      JOIN platform_records r ON (e.tenant_id, e.app_id, e.environment, e.record_id)
        = (r.tenant_id, r.app_id, r.environment, r.id)
      WHERE ${visible(scope)} AND r.id = ${id}::uuid
      ORDER BY (e.metadata->>'row_version')::int DESC, e.created_at DESC, e.id DESC LIMIT 100`);
  }
}
