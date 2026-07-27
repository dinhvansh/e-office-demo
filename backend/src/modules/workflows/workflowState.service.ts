import type { Prisma } from "@prisma/client";
import type { DbClient } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { assertDocumentStatusTransition } from "./workflowState.policy";

class WorkflowStateService {
  async transitionDocument(
    db: DbClient,
    input: { documentId: number; status: string; signedFilePath?: string; hash?: string; artifactMetadata?: Prisma.InputJsonValue },
  ): Promise<void> {
    const document = await db.documents.findUnique({
      where: { id: input.documentId },
      select: { status: true },
    });
    if (!document) throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    try {
      assertDocumentStatusTransition(document.status, input.status);
    } catch {
      throw ApiError.conflict("Invalid workflow status transition", "WORKFLOW_TRANSITION_INVALID");
    }
    await db.documents.update({
      where: { id: input.documentId },
      data: {
        status: input.status,
        ...(input.signedFilePath ? { signed_file_path: input.signedFilePath } : {}),
        ...(input.hash ? { hash: input.hash } : {}),
        ...(input.artifactMetadata ? { artifact_metadata: input.artifactMetadata } : {}),
      },
    });
  }

  async transitionSigningPair(
    db: DbClient,
    input: {
      documentId: number;
      signRequestId: number;
      documentStatus: string;
      signRequestStatus: string;
      signedFilePath?: string;
      hash?: string;
      artifactMetadata?: Prisma.InputJsonValue;
    },
  ): Promise<void> {
    await this.transitionDocument(db, {
      documentId: input.documentId,
      status: input.documentStatus,
      signedFilePath: input.signedFilePath,
      hash: input.hash,
      artifactMetadata: input.artifactMetadata,
    });
    await db.sign_requests.update({
      where: { id: input.signRequestId },
      data: { status: input.signRequestStatus },
    });
  }

  /** USB PAdES is already the immutable final PDF; it must not enter the PDF artifact worker. */
  async transitionUsbTokenSigningPair(
    db: DbClient,
    input: {
      documentId: number;
      signRequestId: number;
      documentStatus: string;
      signRequestStatus: string;
      signedFilePath: string;
      hash: string;
      artifactMetadata: Prisma.InputJsonValue;
    },
  ): Promise<void> {
    const document = await db.documents.findUnique({ where: { id: input.documentId }, select: { status: true } });
    if (!document) throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    if (input.documentStatus === "completed" && !["pending_signature", "in_progress"].includes(document.status || "")) {
      throw ApiError.conflict("Invalid workflow status transition", "WORKFLOW_TRANSITION_INVALID");
    }
    await db.documents.update({
      where: { id: input.documentId },
      data: { status: input.documentStatus, signed_file_path: input.signedFilePath, hash: input.hash, artifact_metadata: input.artifactMetadata },
    });
    await db.sign_requests.update({ where: { id: input.signRequestId }, data: { status: input.signRequestStatus } });
  }
}

export const workflowStateService = new WorkflowStateService();
