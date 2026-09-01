import crypto from "node:crypto";
import { FormAttachmentCopyPolicy, FormAttachmentScanStatus, FormInstanceStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { readStoredFile } from "../../core/storage/fileStorage";
import { storageService } from "../../core/storage/storage.service";
import { numberingService } from "../numbering/numbering.service";
import { canCreateFromDocumentTypePolicy, normalizeDocumentTypePolicyV2 } from "../settings/document-type-policy.helper";
import { documentWorkflowOrchestratorService } from "../documents/documentWorkflowOrchestrator.service";
import { documentsRepository } from "../documents/documents.repository";
import { documentAclSnapshotService } from "../documents/documentAclSnapshot.service";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";
import { resolveFormWorkflowPlan } from "./formWorkflowPlan.resolver";

export const formMaterializationService = {
  async materialize(input: { tenantId: number; instanceId: number; actorId: number; expectedLockVersion: number; idempotencyKey: string; title?: string; message?: string }) {
    const source = await prisma.form_instances.findFirst({
      where: { id: input.instanceId, tenant_id: input.tenantId },
      include: {
        release: true, document_type: true,
        supersedes_instance: { include: { document: true } },
        generation_runs: { where: { purpose: "OFFICIAL", status: "READY" }, orderBy: { completed_at: "desc" }, take: 1 },
        attachments: { where: { withdrawn_at: null } },
      },
    });
    if (!source) throw ApiError.notFound("Form Instance not found", "FORM_INSTANCE_NOT_FOUND");
    if (source.owner_id !== input.actorId) throw ApiError.forbidden("Form Instance access denied", "FORM_INSTANCE_ACCESS_DENIED");
    if (source.status === FormInstanceStatus.MATERIALIZED && source.document_id) return documentsRepository.findById(source.document_id, input.tenantId);
    if (source.status !== FormInstanceStatus.READY || source.lock_version !== input.expectedLockVersion) throw ApiError.conflict("Form Instance is not ready or changed before materialization", "FORM_INSTANCE_MATERIALIZE_CONFLICT");
    const run = source.generation_runs[0];
    if (!run?.output_pdf_key || !run.output_pdf_sha256 || run.input_canonical_hash !== source.data_hash || run.template_version_id !== source.template_version_id) throw ApiError.conflict("A matching verified official PDF is required", "OFFICIAL_GENERATION_REQUIRED");
    const invalidAttachment = source.attachments.find((item) => item.scan_status !== FormAttachmentScanStatus.CLEAN || item.copy_policy === FormAttachmentCopyPolicy.REQUIRE_REUPLOAD);
    if (invalidAttachment) throw ApiError.badRequest("Every staged attachment must be clean and materializable", "FORM_ATTACHMENT_NOT_READY", { attachment_id: invalidAttachment.id });
    const pdf = await readStoredFile(storageService, run.output_pdf_key).catch(() => Buffer.alloc(0));
    if (!pdf.subarray(0, 5).equals(Buffer.from("%PDF-")) || crypto.createHash("sha256").update(pdf).digest("hex") !== run.output_pdf_sha256) throw ApiError.conflict("Official PDF verification failed", "OFFICIAL_ARTIFACT_VERIFY_FAILED");

    const copiedKeys: string[] = [];
    const attachmentTargets = [] as Array<{ stagingId: number; key: string; fileName: string; mimeType: string; size: number }>;
    try {
      for (const attachment of source.attachments) {
        const bytes = await readStoredFile(storageService, attachment.storage_key);
        if (bytes.length !== attachment.size_bytes || crypto.createHash("sha256").update(bytes).digest("hex") !== attachment.sha256) throw ApiError.conflict("Staged attachment verification failed", "FORM_ATTACHMENT_VERIFY_FAILED");
        const key = attachment.copy_policy === FormAttachmentCopyPolicy.COPY
          ? `storage/${input.tenantId}/form-materialization/${source.id}/${attachment.sha256}/${attachment.id}`
          : attachment.storage_key;
        if (attachment.copy_policy === FormAttachmentCopyPolicy.COPY) {
          await storageService.put({ key, body: bytes, contentType: attachment.mime_type });
          copiedKeys.push(key);
        }
        attachmentTargets.push({ stagingId: attachment.id, key, fileName: attachment.file_name, mimeType: attachment.mime_type, size: attachment.size_bytes });
      }

      return await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM form_instances WHERE id = ${input.instanceId} AND tenant_id = ${input.tenantId} FOR UPDATE`;
        const current = await tx.form_instances.findFirst({ where: { id: input.instanceId, tenant_id: input.tenantId }, include: { release: true, document_type: true, supersedes_instance: { include: { document: true } } } });
        if (!current) throw ApiError.notFound("Form Instance not found", "FORM_INSTANCE_NOT_FOUND");
        if (current.status === FormInstanceStatus.MATERIALIZED && current.document_id) return documentsRepository.findById(current.document_id, input.tenantId, tx);
        if (current.owner_id !== input.actorId || current.status !== FormInstanceStatus.READY || current.lock_version !== input.expectedLockVersion || current.data_hash !== run.input_canonical_hash) throw ApiError.conflict("Form Instance changed before materialization", "FORM_INSTANCE_MATERIALIZE_CONFLICT");
        const [owner, setting] = await Promise.all([
          tx.users.findFirst({ where: { id: input.actorId, tenant_id: input.tenantId, status: "active" }, include: { user_roles: true } }),
          tx.tenant_settings.findFirst({ where: { tenant_id: input.tenantId, setting_key: `doc_type_policy:${current.document_type_id}` }, select: { setting_value: true } }),
        ]);
        if (!owner) throw ApiError.forbidden("Active tenant owner is required", "FORM_OWNER_REQUIRED");
        const policy = normalizeDocumentTypePolicyV2(setting?.setting_value ?? {});
        if (!canCreateFromDocumentTypePolicy(policy, owner)) throw ApiError.forbidden("Document Type create policy denied", "DOCUMENT_TYPE_CREATE_DENIED");
        let documentNumber: string | null = null; let numberingRuleId: number | null = null;
        if (current.document_type.require_numbering) {
          try { const numbered = await numberingService.generateNumberForDocumentWithClient(input.tenantId, current.document_type_id, tx); documentNumber = numbered.documentNumber; numberingRuleId = numbered.ruleId; }
          catch { throw ApiError.badRequest("Numbering rule not configured for this Document Type", "NUMBERING_RULE_NOT_CONFIGURED"); }
        }
        const departmentId = policy.visibility.auto_assign_creator_department ? owner.department_id : null;
        const priorDocument = current.supersedes_instance?.document ?? null;
        if (current.supersedes_instance_id && (!priorDocument || !["rejected", "cancelled"].includes((priorDocument.status ?? "").toLowerCase()))) throw ApiError.conflict("Revision source Document is no longer eligible", "FORM_REVISION_DOCUMENT_STATE_INVALID");
        const document = await documentsRepository.create({
          tenant_id: input.tenantId, owner_id: input.actorId, document_type_id: current.document_type_id, department_id: departmentId,
          file_path: run.output_pdf_key!, original_file_name: `${documentNumber ?? `form-${current.id}`}.pdf`, hash: run.output_pdf_sha256,
          status: "draft", source_kind: priorDocument ? "revision" : "dynamic_form", document_number: documentNumber, numbering_rule_id: numberingRuleId,
          root_document_id: priorDocument ? priorDocument.root_document_id ?? priorDocument.id : null,
          supersedes_document_id: priorDocument?.id ?? null, revision_no: priorDocument ? current.revision_no : 1,
          title: input.title?.trim() || current.document_type.name, priority_level: "normal", confidential_level: "normal",
          visibility_scope: policy.visibility.force_private_on_create ? "private" : policy.visibility.default_visibility_scope,
        }, tx);
        if (priorDocument) {
          const sourceAcl = await tx.document_permissions.findMany({ where: { document_id: priorDocument.id } });
          if (sourceAcl.length) await tx.document_permissions.createMany({ data: sourceAcl.map(({ id, document_id: sourceDocumentId, ...permission }) => {
            void id;
            void sourceDocumentId;
            return { ...permission, document_id: document.id };
          }) });
        } else await documentAclSnapshotService.snapshot({ tenantId: input.tenantId, ownerId: input.actorId, documentId: document.id, policy, db: tx });
        for (const attachment of attachmentTargets) {
          const created = await tx.document_attachments.create({ data: { document_id: document.id, file_name: attachment.fileName, file_path: attachment.key, file_size: BigInt(attachment.size), file_type: attachment.mimeType, uploaded_by: input.actorId } });
          await tx.form_instance_attachments.updateMany({ where: { id: attachment.stagingId, tenant_id: input.tenantId, form_instance_id: current.id, copied_to_document_attachment_id: null }, data: { copied_to_document_attachment_id: created.id } });
        }
        const planResolution = await resolveFormWorkflowPlan({ db: tx, tenantId: input.tenantId, formInstanceId: current.id, documentId: document.id, actorId: input.actorId, idempotencyKey: input.idempotencyKey });
        const draftPackage = await documentWorkflowOrchestratorService.prepareDraftPackageWithClient({
          documentId: document.id, tenantId: input.tenantId, ownerId: input.actorId, documentTitle: document.title,
          documentFileName: document.original_file_name ?? `form-${current.id}.pdf`, message: input.message,
          workflowId: current.release.base_workflow_id ?? undefined, preparedWorkflowId: planResolution?.resolved_workflow_id,
          documentType: { default_workflow_id: current.release.base_workflow_id },
        }, tx);
        const changed = await tx.form_instances.updateMany({ where: { id: current.id, tenant_id: input.tenantId, status: FormInstanceStatus.READY, lock_version: input.expectedLockVersion, document_id: null }, data: { status: FormInstanceStatus.MATERIALIZED, document_id: document.id, materialized_at: new Date(), locked_at: new Date(), lock_version: { increment: 1 } } });
        if (changed.count !== 1) throw ApiError.conflict("Form Instance changed before materialization", "FORM_INSTANCE_MATERIALIZE_CONFLICT");
        if (current.supersedes_instance_id) await tx.form_instances.updateMany({ where: { id: current.supersedes_instance_id, tenant_id: input.tenantId, status: FormInstanceStatus.MATERIALIZED }, data: { status: FormInstanceStatus.SUPERSEDED } });
        await tx.audit_logs.create({ data: { document_id: document.id, event: "document.materialized_from_form", user_id: input.actorId, metadata: { form_instance_id: current.id, generation_run_id: run.id, data_hash: current.data_hash } } });
        await tx.outbox_events.create({ data: { tenant_id: input.tenantId, aggregate_type: "document", aggregate_id: String(document.id), event_type: "DOCUMENT_CREATED", payload: { document_id: document.id, title: document.title, document_number: document.document_number, status: document.status, owner_id: document.owner_id, document_type_id: document.document_type_id, source_kind: document.source_kind, revision_no: document.revision_no, original_file_name: document.original_file_name, created_at: document.created_at.toISOString() }, deduplication_key: `document-created:${document.id}` } });
        await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "form_instance", aggregateId: current.id, event: "document.materialized_from_form", actorId: input.actorId, beforeHash: current.data_hash, afterHash: run.output_pdf_sha256, metadata: { document_id: document.id, sign_request_id: draftPackage.signRequest.id, generation_run_id: run.id, idempotency_key_hash: crypto.createHash("sha256").update(input.idempotencyKey).digest("hex") } });
        return documentsRepository.findById(document.id, input.tenantId, tx);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      await Promise.all(copiedKeys.map((key) => storageService.delete(key).catch(() => undefined)));
      throw error;
    }
  },
};
