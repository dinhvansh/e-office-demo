import type { Prisma } from "@prisma/client";
import type { DbClient } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { assertDocumentStatusTransition } from "./workflowState.policy";

class WorkflowStateService {
  async transitionDocument(
    db: DbClient,
    input: { tenantId: number; documentId: number; status: string; signedFilePath?: string; hash?: string; artifactMetadata?: Prisma.InputJsonValue },
  ): Promise<void> {
    const document = await db.documents.findFirst({
      where: { id: input.documentId, tenant_id: input.tenantId },
      select: { status: true },
    });
    if (!document) throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    try {
      assertDocumentStatusTransition(document.status, input.status);
    } catch {
      throw ApiError.conflict("Invalid workflow status transition", "WORKFLOW_TRANSITION_INVALID");
    }
    const updated = await db.documents.updateMany({
      where: { id: input.documentId, tenant_id: input.tenantId },
      data: {
        status: input.status,
        ...(input.signedFilePath ? { signed_file_path: input.signedFilePath } : {}),
        ...(input.hash ? { hash: input.hash } : {}),
        ...(input.artifactMetadata ? { artifact_metadata: input.artifactMetadata } : {}),
      },
    });
    if (updated.count !== 1) throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
  }

  async transitionSigningPair(
    db: DbClient,
    input: {
      tenantId: number;
      documentId: number;
      signRequestId: number;
      documentStatus: string;
      signRequestStatus: string;
      signedFilePath?: string;
      hash?: string;
      artifactMetadata?: Prisma.InputJsonValue;
    },
  ): Promise<void> {
    const signRequest = await db.sign_requests.findFirst({
      where: { id: input.signRequestId, tenant_id: input.tenantId, document_id: input.documentId },
      select: { id: true },
    });
    if (!signRequest) throw ApiError.notFound("Sign request not found", "SIGN_REQUEST_NOT_FOUND");
    await this.transitionDocument(db, {
      tenantId: input.tenantId,
      documentId: input.documentId,
      status: input.documentStatus,
      signedFilePath: input.signedFilePath,
      hash: input.hash,
      artifactMetadata: input.artifactMetadata,
    });
    const updated = await db.sign_requests.updateMany({
      where: { id: input.signRequestId, tenant_id: input.tenantId, document_id: input.documentId },
      data: { status: input.signRequestStatus },
    });
    if (updated.count !== 1) throw ApiError.notFound("Sign request not found", "SIGN_REQUEST_NOT_FOUND");
  }

  /** USB PAdES is already the immutable final PDF; it must not enter the PDF artifact worker. */
  async transitionUsbTokenSigningPair(
    db: DbClient,
    input: {
      tenantId: number;
      documentId: number;
      signRequestId: number;
      documentStatus: string;
      signRequestStatus: string;
      signedFilePath: string;
      hash: string;
      artifactMetadata: Prisma.InputJsonValue;
    },
  ): Promise<void> {
    const signRequest = await db.sign_requests.findFirst({
      where: { id: input.signRequestId, tenant_id: input.tenantId, document_id: input.documentId },
      select: { id: true },
    });
    if (!signRequest) throw ApiError.notFound("Sign request not found", "SIGN_REQUEST_NOT_FOUND");
    const document = await db.documents.findFirst({ where: { id: input.documentId, tenant_id: input.tenantId }, select: { status: true } });
    if (!document) throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    if (input.documentStatus === "completed" && !["pending_signature", "in_progress"].includes(document.status || "")) {
      throw ApiError.conflict("Invalid workflow status transition", "WORKFLOW_TRANSITION_INVALID");
    }
    const updatedDocument = await db.documents.updateMany({
      where: { id: input.documentId, tenant_id: input.tenantId },
      data: { status: input.documentStatus, signed_file_path: input.signedFilePath, hash: input.hash, artifact_metadata: input.artifactMetadata },
    });
    if (updatedDocument.count !== 1) throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    const updatedRequest = await db.sign_requests.updateMany({
      where: { id: input.signRequestId, tenant_id: input.tenantId, document_id: input.documentId },
      data: { status: input.signRequestStatus },
    });
    if (updatedRequest.count !== 1) throw ApiError.notFound("Sign request not found", "SIGN_REQUEST_NOT_FOUND");
  }
}

export const workflowStateService = new WorkflowStateService();
