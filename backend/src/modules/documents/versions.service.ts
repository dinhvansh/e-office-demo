import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { env } from "../../config/env";
import { storageService } from "../../core/storage/storage.service";
import { normalizeStorageKey } from "../../core/storage/fileStorage";


export class VersionsService {
  async createVersion(
    documentId: number,
    data: {
      file_path: string;
      version_no: number;
      comment?: string;
      uploaded_by: number;
    },
    tenantId: number
  ) {
    // Verify document belongs to tenant
    const doc = await prisma.documents.findFirst({
      where: { id: documentId, tenant_id: tenantId },
    });
    if (!doc) {
      throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    }

    // A version must reference an object already written through the storage
    // service. Never accept absolute paths or keys outside this tenant's
    // storage prefix from the request body.
    let storageKey: string;
    try {
      storageKey = normalizeStorageKey(data.file_path);
    } catch {
      throw ApiError.badRequest("Invalid version storage key", "INVALID_STORAGE_KEY");
    }
    const base = env.STORAGE_BASE_PATH.replace(/^[.][\\/]/, "").replace(/\\/g, "/").replace(/\/+$/, "");
    const tenantPrefixes = [`${base}/${tenantId}/`, `${base}/tenants/${tenantId}/`];
    if (!tenantPrefixes.some((prefix) => storageKey.startsWith(prefix)) || !(await storageService.exists(storageKey))) {
      throw ApiError.badRequest("Version file must be an existing tenant storage object", "INVALID_VERSION_FILE");
    }

    return prisma.document_versions.create({
      data: {
        document_id: documentId,
        file_path: storageKey,
        version_no: data.version_no,
        comment: data.comment,
        uploaded_by: data.uploaded_by,
      },
    });
  }

  async getDocumentVersions(documentId: number, tenantId: number) {
    // Verify document belongs to tenant
    const doc = await prisma.documents.findFirst({
      where: { id: documentId, tenant_id: tenantId },
    });
    if (!doc) {
      throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    }

    return prisma.document_versions.findMany({
      where: { document_id: documentId },
      orderBy: { version_no: "desc" },
      select: {
        id: true,
        document_id: true,
        version_no: true,
        file_size: true,
        uploaded_by: true,
        uploaded_at: true,
        comment: true,
        sha256: true,
        signing_method: true,
        signer_id: true,
        sign_request_id: true,
        certificate_fingerprint: true,
        signing_time: true,
        validation_status: true,
        validation_summary: true,
      },
    });
  }

  async getLatestVersion(documentId: number, tenantId: number) {
    // Verify document belongs to tenant
    const doc = await prisma.documents.findFirst({
      where: { id: documentId, tenant_id: tenantId },
    });
    if (!doc) {
      throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    }

    return prisma.document_versions.findFirst({
      where: { document_id: documentId },
      orderBy: { version_no: "desc" },
      select: {
        id: true,
        document_id: true,
        version_no: true,
        file_size: true,
        uploaded_by: true,
        uploaded_at: true,
        comment: true,
        sha256: true,
        signing_method: true,
        signer_id: true,
        sign_request_id: true,
        certificate_fingerprint: true,
        signing_time: true,
        validation_status: true,
        validation_summary: true,
      },
    });
  }

  async getVersionById(versionId: number, tenantId: number) {
    const version = await prisma.document_versions.findUnique({
      where: { id: versionId },
      include: {
        document: true,
      },
    });

    if (!version || version.document.tenant_id !== tenantId) {
      throw ApiError.notFound("Version not found", "VERSION_NOT_FOUND");
    }

    return version;
  }

  async getNextVersionNumber(documentId: number, tenantId: number): Promise<number> {
    const document = await prisma.documents.findFirst({
      where: { id: documentId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!document) throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    const latest = await prisma.document_versions.findFirst({
      where: { document_id: documentId },
      orderBy: { version_no: "desc" },
    });

    return latest ? latest.version_no + 1 : 1;
  }
}

export const versionsService = new VersionsService();
