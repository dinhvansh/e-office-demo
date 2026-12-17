import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { documentLifecycleService } from "../documents/documentLifecycle.service";

export function sanitizeArchiveDocument(document: Record<string, any>): Record<string, any> {
  const { file_path: _filePath, signed_file_path: _signedPath, hash: _hash, artifact_metadata: _metadata, ...safe }: any = document;
  if (safe.sign_request && Array.isArray(safe.sign_request.signers)) {
    safe.sign_request = {
      ...safe.sign_request,
      signers: safe.sign_request.signers.map(({ signing_token: _token, otp_code: _otp, otp_hash: _otpHash, ...signer }: any) => signer),
    };
  }
  return safe;
}

class ArchiveService {
  async list(tenantId: number, search?: string) {
    return prisma.documents.findMany({
      where: { tenant_id: tenantId, status: "archived", ...(search ? { OR: [{ title: { contains: search, mode: "insensitive" } }, { document_number: { contains: search, mode: "insensitive" } }] } : {}) },
      include: { sign_request: { select: { id: true, status: true } } },
      orderBy: { archived_at: "desc" },
    }).then(documents => documents.map(document => sanitizeArchiveDocument(document as unknown as Record<string, any>)));
  }
  async get(tenantId: number, id: number) {
    const document = await prisma.documents.findFirst({ where: { id, tenant_id: tenantId, status: "archived" }, include: { sign_request: { include: { signers: true } }, approvals: true, workflow_instances: true } });
    if (!document) throw ApiError.notFound("Archived document not found", "ARCHIVE_NOT_FOUND");
    return sanitizeArchiveDocument(document as unknown as Record<string, any>);
  }
  async restore(tenantId: number, id: number, userId: number) {
    const document = await this.get(tenantId, id);
    await documentLifecycleService.restore(document as any, userId);
    return { status: document.previous_status === "completed" ? "completed" : "cancelled" };
  }

  async permanentlyDelete(tenantId: number, id: number, userId: number) {
    const actor = await prisma.users.findFirst({
      where: { id: userId, tenant_id: tenantId, role: "super_admin", status: "active" },
      select: { id: true },
    });
    if (!actor) {
      throw ApiError.forbidden(
        "Only a Super Admin can permanently delete archived documents",
        "SUPER_ADMIN_REQUIRED",
      );
    }

    return prisma.$transaction(async (tx) => {
      const document = await tx.documents.findFirst({
        where: { id, tenant_id: tenantId, status: "archived" },
        include: {
          attachments: { select: { file_path: true } },
          versions: { select: { file_path: true } },
          usb_token_signing_sessions: {
            select: { source_storage_key: true, result_storage_key: true },
          },
        },
      });
      if (!document) {
        throw ApiError.notFound("Archived document not found", "ARCHIVE_NOT_FOUND");
      }

      const referencingRevision = await tx.documents.findFirst({
        where: {
          tenant_id: tenantId,
          id: { not: id },
          OR: [{ root_document_id: id }, { supersedes_document_id: id }],
        },
        select: { id: true },
      });
      if (referencingRevision) {
        throw ApiError.conflict(
          "This archived document is still referenced by another revision",
          "ARCHIVED_DOCUMENT_HAS_REVISIONS",
        );
      }

      const signRequests = await tx.sign_requests.findMany({
        where: { document_id: id, tenant_id: tenantId },
        select: { id: true },
      });
      const signRequestIds = signRequests.map(({ id: signRequestId }) => signRequestId);
      const workflowInstances = await tx.workflow_instances.findMany({
        where: { document_id: id, tenant_id: tenantId },
        select: { id: true },
      });

      const storageKeys = Array.from(new Set([
        document.file_path,
        document.signed_file_path,
        ...document.attachments.map(({ file_path }) => file_path),
        ...document.versions.map(({ file_path }) => file_path),
        ...document.usb_token_signing_sessions.flatMap(({ source_storage_key, result_storage_key }) => [source_storage_key, result_storage_key]),
      ].filter((key): key is string => Boolean(key))));

      // Break the optional document -> sign request link before removing the
      // request tree. All other runtime state is removed in dependency order.
      await tx.documents.update({ where: { id }, data: { sign_request_id: null } });
      await tx.usb_token_signing_sessions.deleteMany({ where: { tenant_id: tenantId, document_id: id } });
      await tx.audit_logs.deleteMany({ where: { document_id: id } });
      await tx.document_approvals.deleteMany({ where: { document_id: id } });

      if (signRequestIds.length > 0) {
        await tx.sign_request_field_values.deleteMany({
          where: { field: { sign_request_id: { in: signRequestIds } } },
        });
        await tx.sign_request_fields.deleteMany({ where: { sign_request_id: { in: signRequestIds } } });
        await tx.signers.deleteMany({ where: { sign_request_id: { in: signRequestIds } } });
        await tx.sign_requests.deleteMany({
          where: { id: { in: signRequestIds }, tenant_id: tenantId },
        });
      }

      await tx.workflow_instances.deleteMany({ where: { document_id: id, tenant_id: tenantId } });
      await tx.workflows.deleteMany({
        where: { tenant_id: tenantId, created_for_doc: id, is_template: false },
      });

      await tx.outbox_events.create({
        data: {
          tenant_id: tenantId,
          aggregate_type: "document_storage_cleanup",
          aggregate_id: String(id),
          event_type: "DOCUMENT_STORAGE_DELETE_REQUESTED",
          payload: { document_id: id, deleted_by: userId, storage_keys: storageKeys },
          deduplication_key: `document-storage-delete:${tenantId}:${id}:${document.created_at.toISOString()}`,
        },
      });
      await tx.outbox_events.create({
        data: {
          tenant_id: tenantId,
          aggregate_type: "document",
          aggregate_id: String(id),
          event_type: "DOCUMENT_DELETED",
          payload: { document_id: id, deleted_by: userId, deletion_type: "permanent_delete" },
          deduplication_key: `document-deleted:${tenantId}:${id}:${document.created_at.toISOString()}`,
        },
      });
      await tx.documents.delete({ where: { id } });

      return {
        deleted: true,
        storage_cleanup_queued: storageKeys.length > 0,
        removed_workflow_instances: workflowInstances.length,
      };
    });
  }
}
export const archiveService = new ArchiveService();
