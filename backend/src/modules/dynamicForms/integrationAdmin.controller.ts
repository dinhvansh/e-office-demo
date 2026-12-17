import type { Request, Response } from "express"; import { z } from "zod"; import { integrationAdminService } from "./integrationAdmin.service"; import { documentFormContextService } from "./documentFormContext.service"; import { referenceDataService } from "./referenceData.service"; import { operationalDiagnosticsService } from "./operationalDiagnostics.service";
import { testSandbox } from "./integrationSandbox.service";
import { prisma } from "../../config/prisma";
import { authorizationService } from "../authorization/authorization.service";
import { ApiError } from "../../core/errors/api-error";

async function recover(req: Request, res: Response, action: "retry" | "reconcile") {
  const { tenantId, userId } = req.auth!;
  const recordId = id.parse(req.params.id);
  z.object({}).strict().parse(req.body ?? {});
  const record = await prisma.integration_sync_records.findFirst({
    where: { id: recordId, tenant_id: tenantId }, select: { document_id: true },
  });
  if (!record || !(await authorizationService.canAccessDocumentWithAudit(userId, tenantId, record.document_id, "read")).allowed) {
    throw ApiError.notFound("Sync record unavailable", "INTEGRATION_SYNC_NOT_FOUND");
  }
  const data = await integrationAdminService[action](tenantId, recordId, userId);
  res.json({ success: true, data });
}

const id = z.coerce.number().int().positive();
const sourceKey = z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/);
export const integrationAdminController = {
  async testSandbox(req: Request, res: Response) {
    z.object({}).strict().parse(req.body);
    const data = await testSandbox(req.auth!.tenantId, id.parse(req.params.id), req.auth!.userId);
    res.json({ success: true, data });
  },
  async listConnections(req: Request, res: Response) { res.json({ success: true, data: await integrationAdminService.listConnections(req.auth!.tenantId) }); },
  async createConnection(req: Request, res: Response) { const body = z.object({ name: z.string().min(1).max(120), connector_type: z.string(), base_url: z.string().url().optional(), credential_reference: z.string(), config: z.unknown().optional() }).strict().parse(req.body); const data = await integrationAdminService.createConnection({ tenantId: req.auth!.tenantId, actorId: req.auth!.userId, name: body.name, connectorType: body.connector_type, baseUrl: body.base_url, credentialReference: body.credential_reference, config: body.config }); res.status(201).json({ success: true, data }); },
  async updateConnection(req: Request, res: Response) { const body = z.object({ name: z.string().min(1).max(120).optional(), status: z.enum(["DISABLED", "ACTIVE"]).optional(), base_url: z.string().url().nullable().optional(), credential_reference: z.string().optional(), config: z.unknown().optional() }).strict().parse(req.body); res.json({ success: true, data: await integrationAdminService.updateConnection({ tenantId: req.auth!.tenantId, id: id.parse(req.params.id), status: body.status, name: body.name, baseUrl: body.base_url, credentialReference: body.credential_reference, config: body.config }) }); },
  async listMappings(req: Request, res: Response) { const documentTypeId = req.query.document_type_id ? id.parse(req.query.document_type_id) : undefined; res.json({ success: true, data: await integrationAdminService.listMappings(req.auth!.tenantId, documentTypeId) }); },
  async getMapping(req: Request, res: Response) { res.json({ success: true, data: await integrationAdminService.getMapping(req.auth!.tenantId, id.parse(req.params.id)) }); },
  async createMapping(req: Request, res: Response) { const body = z.object({ document_type_id: id, connection_id: id, request_mapping: z.unknown(), response_mapping: z.unknown(), connector_contract_version: z.string().min(1).max(80) }).strict().parse(req.body); const data = await integrationAdminService.createMapping({ tenantId: req.auth!.tenantId, actorId: req.auth!.userId, documentTypeId: body.document_type_id, connectionId: body.connection_id, requestMapping: body.request_mapping, responseMapping: body.response_mapping, contractVersion: body.connector_contract_version }); res.status(201).json({ success: true, data }); },
  async validateMapping(req: Request, res: Response) { const body = z.object({ expected_lock_version: z.number().int().positive() }).strict().parse(req.body); res.json({ success: true, data: await integrationAdminService.validateMapping({ tenantId: req.auth!.tenantId, actorId: req.auth!.userId, id: id.parse(req.params.id), expectedLockVersion: body.expected_lock_version }) }); },
  async testResponse(req: Request, res: Response) { const body = z.object({ sample_response: z.unknown() }).strict().parse(req.body); res.json({ success: true, data: await integrationAdminService.testResponseMapping(req.auth!.tenantId, id.parse(req.params.id), body.sample_response) }); },
  async references(req: Request, res: Response) { res.json({ success: true, data: await integrationAdminService.externalReferences(req.auth!.tenantId, id.parse(req.params.id)) }); },
  async status(req: Request, res: Response) { res.json({ success: true, data: await integrationAdminService.status(req.auth!.tenantId, id.parse(req.params.id)) }); },
  async formContext(req: Request, res: Response) { res.json({ success: true, data: await documentFormContextService.get(req.auth!.tenantId, id.parse(req.params.id)) }); },
  async retry(req: Request, res: Response) { return recover(req, res, "retry"); },
  async reconcile(req: Request, res: Response) { return recover(req, res, "reconcile"); },
  async syncReferenceData(req: Request, res: Response) { const body = z.object({ idempotency_key: z.string().min(8).max(160) }).strict().parse(req.body); const data = await referenceDataService.enqueueSync({ tenantId: req.auth!.tenantId, connectionId: id.parse(req.params.id), sourceKey: sourceKey.parse(req.params.sourceKey), actorId: req.auth!.userId, idempotencyKey: body.idempotency_key }); res.status(202).json({ success: true, data }); },
  async referenceDataStatus(req: Request, res: Response) { res.json({ success: true, data: await referenceDataService.sourceStatus(req.auth!.tenantId, id.parse(req.params.id)) }); },
  async diagnostics(req: Request, res: Response) { res.json({ success: true, data: await operationalDiagnosticsService.snapshot(req.auth!.tenantId) }); },
};
