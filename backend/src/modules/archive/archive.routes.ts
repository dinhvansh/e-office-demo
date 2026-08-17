import { Router } from "express";
import { z } from "zod";
import { authGuard } from "../auth/auth.middleware";
import { requirePermission } from "../../middleware/permission";
import { asyncHandler } from "../../core/utils/asyncHandler";
import { archiveService } from "./archive.service";
import { ok } from "../../core/utils/response";
import { auditService } from "../audit/audit.service";
import { documentFlowService } from "../documentFlow/documentFlow.service";
import { documentsService } from "../documents/documents.service";

export const archiveRouter = Router();
archiveRouter.use(authGuard);

const archivedFileHandler = (signed: boolean, download: boolean) => asyncHandler(async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  await archiveService.get(req.auth!.tenantId, id);
  const file = signed
    ? await documentsService.getSignedDocumentFile(id, req.auth!.tenantId)
    : await documentsService.getDocumentDeliveryFile(id, req.auth!.tenantId);

  await auditService.record({
    tenantId: req.auth!.tenantId,
    documentId: id,
    event: download ? "archive.document.downloaded" : "archive.document.viewed",
    userId: req.auth!.userId,
    ip: req.ip,
    ua: req.headers["user-agent"],
  });

  res.setHeader("Content-Type", file.mimeType || "application/pdf");
  res.setHeader("Content-Disposition", `${download ? "attachment" : "inline"}; filename="${file.fileName}"`);
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.send(file.fileBytes);
});

archiveRouter.get("/documents", requirePermission("archive", "view"), asyncHandler(async (req, res) => res.json(ok({ documents: await archiveService.list(req.auth!.tenantId, typeof req.query.search === "string" ? req.query.search : undefined) }))));
archiveRouter.get("/documents/:id/flow", requirePermission("archive", "view"), asyncHandler(async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  await archiveService.get(req.auth!.tenantId, id);
  res.json(ok(await documentFlowService.getDocumentFlow(id, req.auth!.tenantId, req.auth!.userId)));
}));
archiveRouter.get("/documents/:id/view", requirePermission("archive", "view"), archivedFileHandler(false, false));
archiveRouter.get("/documents/:id/view-signed", requirePermission("archive", "view"), archivedFileHandler(true, false));
archiveRouter.get("/documents/:id/download", requirePermission("archive", "view"), archivedFileHandler(false, true));
archiveRouter.get("/documents/:id/download-signed", requirePermission("archive", "view"), archivedFileHandler(true, true));
archiveRouter.get("/documents/:id", requirePermission("archive", "view"), asyncHandler(async (req, res) => res.json(ok({ document: await archiveService.get(req.auth!.tenantId, z.coerce.number().int().positive().parse(req.params.id)) }))));
archiveRouter.post("/documents/:id/restore", requirePermission("archive", "restore"), asyncHandler(async (req, res) => res.json(ok(await archiveService.restore(req.auth!.tenantId, z.coerce.number().int().positive().parse(req.params.id), req.auth!.userId)))));
archiveRouter.delete("/documents/:id/permanent", requirePermission("archive", "delete_permanently"), asyncHandler(async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  res.json(ok(await archiveService.permanentlyDelete(req.auth!.tenantId, id, req.auth!.userId)));
}));
