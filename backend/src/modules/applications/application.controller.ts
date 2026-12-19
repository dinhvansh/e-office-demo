import { inspectDocx } from "../dynamicForms/docxSecurity";
import { identifier } from "./guidance";
import { requireAction } from "./policy";
import type { Request } from "express";
import { z } from "zod";
import { ApiError } from "../../core/errors/api-error";
import { asyncHandler } from "../../core/utils/asyncHandler";
import * as service from "./application.service";
import * as rows from "./record.service";
import { tasks, proposal, checkProposal } from "../ai/tasks";
import { available, liveInput, runLive } from "../ai/live";
import { environments } from "./policy";

const environment = z.enum(environments);
const uuid = z.string().uuid().toLowerCase();
const target = z.object({ appId: uuid, environment });
const key = z.string().regex(/^[a-z][a-z0-9_]{0,79}$/);
const positive = z.number().int().positive().max(2147483647);
const lock_version = z.number().int().min(0).max(2147483647);
const row_version = positive;
const empty = z.strictObject({});
const values = z.custom<Record<string, unknown>>(value => value !== null && typeof value === "object" && !Array.isArray(value));
const manifest = z.custom<string | Record<string, unknown>>(value =>
  typeof value === "string" ? value.length <= 1048576 : values.safeParse(value).success);
const decision = z.strictObject({ lock_version: positive, hash: z.string().regex(/^[a-f0-9]{64}$/) });
const listOptions = z.strictObject({
  direction: z.enum(["asc", "desc"]).optional(), sort: key.optional(), filter: key.optional(),
  value: z.string().max(4096).optional(), cursor: z.string().max(92).optional(),
  limit: z.string().regex(/^[1-9][0-9]{0,2}$/).transform(Number).optional(),
  includeInactive: z.enum(["true", "false"]).transform(value => value === "true").optional(),
});

type Session = Parameters<typeof service.catalog>[0];
type Context = Parameters<typeof service.open>[0];
function endpoint(run: (session: Session, req: Request) => Promise<unknown>, status = 200) {
  return asyncHandler(async (req, res) => {
    if (req.auth?.credential !== "session") throw ApiError.forbidden("Session required", "APP_SESSION_REQUIRED");
    const { userId, tenantId } = req.auth;
    if (req.method === "GET" || req.method === "HEAD") empty.parse(req.body ?? {});
    else empty.parse(req.query);
    const data = await run({ userId, tenantId, session: true }, req);
    res.set("Cache-Control", "no-store").status(status).json({ success: true, data });
  });
}

function studio<T>(schema: z.ZodType<T>, run: (ctx: Context, input: T) => Promise<unknown>, write = true) {
  return endpoint((session, req) => {
    const input = schema.parse(req.method === "GET" || req.method === "HEAD" ? req.query : req.body);
    return service.inApp(session, target.parse(req.params), write, ctx => run(ctx, input));
  });
}

function record<T>(write: boolean, schema: z.ZodType<T>,
  run: (ctx: rows.RecordContext, entity: string, input: T, id: string) => Promise<unknown>) {
  return endpoint((session, req) => {
    const input = schema.parse(write ? req.body : req.query);
    const entity = key.parse(req.params.entity);
    const id = req.params.id === undefined ? undefined : uuid.parse(req.params.id);
    return service.inApp(session, target.parse(req.params), write, ctx => run(service.records(ctx), entity, input, id));
  });
}

export const controller = {
  catalog: endpoint((session, req) => { empty.parse(req.query); return service.catalog(session); }),
  dependencies: endpoint((session, req) => { empty.parse(req.query); return service.dependencies(session); }),
  create: endpoint((session, req) => service.create(session, z.strictObject({
    code: z.string().regex(/^[A-Z][A-Z0-9_]{1,79}$/), name: z.string().min(1).max(200), environment, manifest,
  }).parse(req.body)), 201),
  open: studio(empty, service.open, false),
  tasks: studio(empty, tasks, false),
  providers: studio(empty, available, false),
  suggest: endpoint((session, req) => {
    const dest = target.parse(req.params);
    return runLive({ ...session, target: dest, env: dest.environment }, liveInput.parse(req.body));
  }),
  placeholders: studio(z.strictObject({ docx: z.string().min(4).max(14_000_000).regex(/^[A-Za-z0-9+/]+=*$/) }),
    async ({ app, actor }, { docx }) => {
      requireAction(actor.role, "edit");
      if (app.scope.environment === "PROD") throw ApiError.forbidden("Design environment required", "AI_DENIED");
      const { placeholderManifest: markers } = await inspectDocx(Buffer.from(docx, "base64"));
      const anchors = [...new Set(markers.placeholders.filter(p => p.kind === "SCALAR" && !p.section_key &&
        identifier.safeParse(p.key).success).map(p => p.key))];
      return { anchors, ignored: markers.scalar_keys.length - anchors.length + markers.section_keys.length };
    }, false),
  checkProposal: studio(proposal, checkProposal, false),
  download: studio(empty, service.download),
  preview: studio(z.strictObject({ manifest: values, entity: key, values }), service.preview, false),
  draft: studio(z.strictObject({ manifest, lock_version, active_release_id: uuid.nullable() }), service.draft),
  members: studio(z.strictObject({ user_id: positive,
    role: z.enum(["BUILDER", "REVIEWER", "PUBLISHER", "STEWARD", "USER", "NONE"]) }), service.members),
  rollback: studio(z.strictObject({ lock_version, release_id: uuid, active_release_id: uuid.nullable() }), service.rollback),
  review: studio(decision, service.review),
  publish: studio(decision, service.publish),
  list: record(false, listOptions, rows.listRecords),
  report: record(false, z.strictObject({ group: key.optional(), sum: key.optional() }), rows.recordReport),
  read: record(false, empty, (ctx, entity, _, id) => rows.getRecord(ctx, entity, id)),
  history: record(false, empty, (ctx, entity, _, id) => rows.recordHistory(ctx, entity, id)),
  insert: record(true, z.strictObject({ values }), (ctx, entity, body) => rows.createRecord(ctx, entity, body.values)),
  import: record(true, z.strictObject({ rows: z.array(values).min(1).max(100) }),
    (ctx, entity, body) => rows.importMaster(ctx, entity, body.rows)),
  update: record(true, z.strictObject({ row_version, values }),
    (ctx, entity, body, id) => rows.updateRecord(ctx, entity, id, body.row_version, body.values)),
  archive: record(true, z.strictObject({ row_version }),
    (ctx, entity, body, id) => rows.archiveRecord(ctx, entity, id, body.row_version)),
  active: record(true, z.strictObject({ row_version, active: z.boolean() }),
    (ctx, entity, body, id) => rows.setMasterActive(ctx, entity, id, body.row_version, body.active)),
};
