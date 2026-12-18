import { randomUUID } from "node:crypto";
import { env } from "../../config/env";
import { ApiError } from "../../core/errors/api-error";
import type { ApplicationManifest, Entity } from "./manifest";
import { requireAction } from "./policy";
import { cursorFor, indexedField, planList, projection, readCursor, recordScope, type ListOptions, type Scope } from "./record.query";
import type { RecordRepository, RecordWrite, RowScope, StoredRecord } from "./record.repository";
import { resolveEntity, validateRecord, type Values } from "./record.validation";

export { previewRecord } from "./record.validation";
export type RecordContext = Scope & { manifest: ApplicationManifest; repository: RecordRepository };
const unavailable = () => ApiError.notFound("Record unavailable", "APP_RECORD_NOT_FOUND");
const conflict = () => ApiError.conflict("Record changed. Reload before editing", "APP_RECORD_VERSION_CONFLICT");
const badReference = () => ApiError.badRequest("Record reference unavailable", "APP_REFERENCE_INVALID");

function permitted(scope: RowScope, row: StoredRecord | null, id: string): row is StoredRecord {
  return !!row && id === row.id && row.tenant_id === scope.tenant_id && row.app_id === scope.app_id &&
    row.environment === scope.environment && row.entity_key === scope.entity_key &&
    (!("owner_id" in scope) || scope.owner_id === row.owner_id) &&
    (typeof scope.state === "string" ? row.state === scope.state : scope.state.in.includes(row.state));
}

async function find(ctx: RecordContext, scope: RowScope, id: string) {
  const row = await ctx.repository.find(scope, id);
  if (!permitted(scope, row, id)) throw unavailable();
  return row;
}

function safeFields(fields: Entity["fields"]): Entity["fields"] {
  return fields.filter(field => !field.sensitive).map(field => {
    const { key, label, type, required, unique, indexed, currency, choices, referenceEntity, min, max,
      minRows, maxRows, formula, visibleWhen, children } = field;
    return {
      key, label, type, ...(required !== undefined && { required }), ...(unique !== undefined && { unique }),
      ...(indexed !== undefined && { indexed }), ...(currency !== undefined && { currency }),
      ...(choices !== undefined && { choices: [...choices] }), ...(referenceEntity !== undefined && { referenceEntity }),
      ...(min !== undefined && { min }), ...(max !== undefined && { max }),
      ...(minRows !== undefined && { minRows }), ...(maxRows !== undefined && { maxRows }),
      ...(formula !== undefined && { formula: structuredClone(formula) }),
      ...(visibleWhen !== undefined && { visibleWhen: structuredClone(visibleWhen) }),
      ...(children && { children: safeFields(children) }),
    };
  });
}

function dto(entity: Entity, row: StoredRecord, detail = false) {
  const { id, entity_key, release_id, row_version, state, created_at, updated_at } = row;
  const values: Values = {};
  for (const field of entity.fields) {
    if (field.sensitive) continue;
    const data = field.type === "COMPUTED" ? row.computed_json : row.input_json;
    if (!Object.prototype.hasOwnProperty.call(data, field.key)) continue;
    const value = data[field.key];
    if (field.type === "ARRAY" && Array.isArray(value)) {
      const allowed = new Set(field.children?.filter(child => !child.sensitive).map(child => child.key));
      values[field.key] = value.map(cell => {
        if (!cell || typeof cell !== "object" || Array.isArray(cell)) throw unavailable();
        return Object.fromEntries(Object.entries(cell).filter(([key]) => allowed.has(key)));
      });
    } else values[field.key] = value;
  }
  const field_keys = entity.fields.filter(field => !field.sensitive).map(field => field.key);
  return { id, entity_key, release_id, row_version, state, created_at, updated_at, values, field_keys, ...(detail && { fields: safeFields(entity.fields) }) };
}

async function pinnedEntity(ctx: RecordContext, entity: Entity, row: StoredRecord) {
  if (row.release_id === ctx.releaseId) return entity;
  const pinned = await ctx.repository.pinned(recordScope(ctx, entity), row.release_id);
  if (!pinned || pinned.key !== entity.key || !!pinned.master !== !!entity.master) throw unavailable();
  return pinned;
}

async function save(ctx: RecordContext, entity: Entity, row: StoredRecord, kind: string, prior: StoredRecord | null) {
  const { row_version, release_id, state } = row;
  const write: RecordWrite = {
    row, expectedVersion: prior?.row_version ?? null,
    event: { actor_id: ctx.userId, kind, metadata: { row_version, release_id, state } },
    indexes: [], reservations: [], links: [],
  };
  const scope = recordScope(ctx, entity, true);
  if (state === "ARCHIVED" || state === "INACTIVE") {
    if (await ctx.repository.referencesTo(scope, row.id)) {
      throw ApiError.conflict("Record is still referenced", "APP_RECORD_IN_USE");
    }
  }
  const { values } = dto(entity, row);
  for (const field of entity.fields) {
    const value = values[field.key];
    if (value == null || state === "ARCHIVED") continue;
    const field_key = field.key;
    if (field.indexed) write.indexes.push({ field_key, ...projection(field, value) });
    if (field.unique) {
      const prefix = entity.master ? "master:" : "user:" + row.owner_id + ":";
      write.reservations.push({ field_key, normalized_value: prefix + String(value).normalize("NFC").toLowerCase() });
    }
    if (field.type !== "REFERENCE" || state === "INACTIVE") continue;
    const target = resolveEntity(ctx.manifest, field.referenceEntity!);
    if (entity.master && !target.master) throw badReference();
    const targetScope = recordScope(ctx, target);
    const targetId = String(value);
    const related = await ctx.repository.find(targetScope, targetId);
    if (!permitted(targetScope, related, targetId) || (target.key === entity.key && (row.id === targetId ||
      await ctx.repository.reaches(targetScope, targetId, row.id)))) throw badReference();
    write.links.push({ field_key, target_id: targetId });
  }
  await ctx.repository.save(write);
  return dto(entity, row);
}

export async function createRecord(ctx: RecordContext, key: string, values: unknown) {
  const entity = resolveEntity(ctx.manifest, key);
  recordScope(ctx, entity, true);
  const { input, computed } = validateRecord(entity, values);
  const now = new Date();
  return save(ctx, entity, {
    id: randomUUID(), app_id: ctx.appId, tenant_id: ctx.tenantId, environment: ctx.environment, entity_key: key,
    owner_id: ctx.userId, release_id: ctx.releaseId, state: entity.master ? "ACTIVE" : "DRAFT", row_version: 1,
    input_json: input, computed_json: computed, created_at: now, updated_at: now,
  }, "created", null);
}

export async function getRecord(ctx: RecordContext, key: string, id: string) {
  const entity = resolveEntity(ctx.manifest, key);
  const row = await find(ctx, recordScope(ctx, entity, false, !!entity.master && ctx.role === "STEWARD"), id);
  return dto(await pinnedEntity(ctx, entity, row), row, true);
}

export async function updateRecord(ctx: RecordContext, key: string, id: string, version: number, values: unknown) {
  const active = resolveEntity(ctx.manifest, key);
  const prior = await find(ctx, recordScope(ctx, active, true), id);
  if (prior.row_version !== version) throw conflict();
  const entity = await pinnedEntity(ctx, active, prior);
  const { input, computed } = validateRecord(entity, values, prior.input_json);
  if (entity.master && prior.input_json.code !== input.code) {
    throw ApiError.conflict("Master code is immutable", "APP_MASTER_CODE_IMMUTABLE");
  }
  for (const field of entity.fields) {
    if (field.sensitive && prior.input_json[field.key] !== undefined) input[field.key] = prior.input_json[field.key];
  }
  return save(ctx, entity, { ...prior, input_json: input, computed_json: computed,
    row_version: version + 1, updated_at: new Date() }, "updated", prior);
}

async function changeState(ctx: RecordContext, key: string, id: string, version: number, state: string) {
  const active = resolveEntity(ctx.manifest, key);
  if (!!active.master !== (state !== "ARCHIVED")) throw ApiError.badRequest("Invalid state transition", "APP_RECORD_TRANSITION");
  const prior = await find(ctx, recordScope(ctx, active, true, !!active.master), id);
  if (prior.row_version !== version || prior.state === state) throw conflict();
  return save(ctx, await pinnedEntity(ctx, active, prior), {
    ...prior, row_version: version + 1, state, updated_at: new Date(),
  }, state.toLowerCase(), prior);
}

export function archiveRecord(ctx: RecordContext, key: string, id: string, version: number) {
  return changeState(ctx, key, id, version, "ARCHIVED");
}

export function setMasterActive(ctx: RecordContext, key: string, id: string, version: number, active: boolean) {
  return changeState(ctx, key, id, version, active ? "ACTIVE" : "INACTIVE");
}

export async function importMaster(ctx: RecordContext, key: string, rows: unknown[]) {
  requireAction(ctx.role, "steward");
  if (!resolveEntity(ctx.manifest, key).master || !Array.isArray(rows) || !rows.length || rows.length > 100) {
    throw ApiError.badRequest("Invalid master import", "APP_IMPORT_INVALID");
  }
  for (const row of rows) await createRecord(ctx, key, row);
  return { created: rows.length };
}

export async function recordHistory(ctx: RecordContext, key: string, id: string) {
  const entity = resolveEntity(ctx.manifest, key);
  const scope = recordScope(ctx, entity, !!entity.master, !!entity.master);
  await find(ctx, scope, id);
  const events = await ctx.repository.history(scope, id);
  return { items: events.slice(0, 100).map(({ id, kind, actor_id, created_at, metadata }) => ({
    id, kind, actor_id, created_at,
    metadata: { row_version: metadata.row_version, release_id: metadata.release_id, state: metadata.state },
  })) };
}

export async function listRecords(ctx: RecordContext, key: string, query: ListOptions = {}) {
  const entity = resolveEntity(ctx.manifest, key);
  const plan = planList(ctx, entity, query);
  let anchor: StoredRecord | null = null;
  if (query.cursor !== undefined) {
    const parsed = readCursor(env.JWT_SECRET, plan.digest, query.cursor);
    anchor = await ctx.repository.find(plan.scope, parsed.id);
    if (!permitted(plan.scope, anchor, parsed.id) || parsed.version !== anchor.row_version) throw ApiError.conflict("Restart pagination", "APP_CURSOR_STALE");
  }
  const { rows, total } = await ctx.repository.page(plan, anchor);
  const releases = new Map<string, Promise<Entity>>();
  const items = await Promise.all(rows.slice(0, plan.limit).map(async row => {
    if (!permitted(plan.scope, row, row.id)) throw unavailable();
    if (!releases.has(row.release_id)) releases.set(row.release_id, pinnedEntity(ctx, entity, row));
    return dto(await releases.get(row.release_id)!, row);
  }));
  const last = items[items.length - 1];
  const nextCursor = rows.length > plan.limit ? cursorFor(env.JWT_SECRET, plan.digest, last.id, last.row_version) : null;
  return { items, total, nextCursor };
}

export async function recordReport(ctx: RecordContext, key: string, query: { group?: string; sum?: string } = {}) {
  const entity = resolveEntity(ctx.manifest, key);
  const scope = recordScope(ctx, entity);
  const group = query.group === undefined ? undefined : indexedField(entity, query.group);
  const sum = query.sum === undefined ? undefined : indexedField(entity, query.sum, true);
  const groups = await ctx.repository.group(scope, group, sum);
  return { groups: groups.slice(0, 100), truncated: groups.length > 100 };
}
