import { DocumentCreationMode, DocumentGenerationPurpose, DocumentGenerationStatus, DocumentTypeReleaseStatus, FormInstanceStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { asInputJson, canonicalFormSnapshot } from "./canonicalJson";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";
import { evaluateForm } from "./formRuntime.engine";
import crypto from "node:crypto";
import { readStoredFile } from "../../core/storage/fileStorage";
import { storageService } from "../../core/storage/storage.service";
import { referenceDataService } from "./referenceData.service";
import { documentGenerationCleanupService } from "./documentGenerationCleanup.service";

type CatalogField = { key: string; type: string; required?: boolean; read_only?: boolean };

function catalog(value: unknown): CatalogField[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const schema = value as { definition?: { sections?: Array<{ fields?: Array<CatalogField & { children?: CatalogField[] }> }> }; field_catalog?: unknown };
  const definitionFields = schema.definition?.sections?.flatMap((section) => (section.fields ?? []).flatMap((field) => [field, ...(field.children ?? [])])) ?? [];
  if (definitionFields.length) return definitionFields.filter((field) => typeof field.key === "string" && typeof field.type === "string");
  const fields = schema.field_catalog;
  if (!Array.isArray(fields)) return [];
  return fields.filter((field): field is CatalogField => Boolean(field && typeof field === "object" && typeof (field as CatalogField).key === "string" && typeof (field as CatalogField).type === "string"));
}

export function compareReleaseCatalogs(sourceSchema: unknown, targetSchema: unknown) {
  const source = catalog(sourceSchema);
  const target = catalog(targetSchema);
  const sourceKeys = new Set(source.map((field) => field.key));
  const targetKeys = new Set(target.map((field) => field.key));
  return {
    dropped_field_keys: [...sourceKeys].filter((key) => !targetKeys.has(key)).sort(),
    added_field_keys: [...targetKeys].filter((key) => !sourceKeys.has(key)).sort(),
    added_required_field_keys: target.filter((field) => field.required === true && !sourceKeys.has(field.key)).map((field) => field.key).sort(),
    target_field_keys: targetKeys,
  };
}

export const formInstanceService = {
  async get(tenantId: number, instanceId: number, actorId: number) {
    const instance = await prisma.form_instances.findFirst({
      where: { id: instanceId, tenant_id: tenantId },
      include: { form_schema_version: true, release: true, document: { select: { id: true, status: true, revision_no: true } } },
    });
    if (!instance) throw ApiError.notFound("Form Instance not found", "FORM_INSTANCE_NOT_FOUND");
    if (instance.owner_id !== actorId) throw ApiError.forbidden("Form Instance access denied", "FORM_INSTANCE_ACCESS_DENIED");
    return instance;
  },

  async validateUserInput(tenantId: number, instanceId: number, actorId: number, userInput: unknown) {
    const instance = await this.get(tenantId, instanceId, actorId);
    const evaluation = evaluateForm({ compiledSchema: instance.form_schema_version.compiled_schema_json, userInput });
    const resolved = await referenceDataService.resolveForRelease({ tenantId, releaseId: instance.document_type_release_id, compiledSchema: instance.form_schema_version.compiled_schema_json, userInput: evaluation.userInput });
    const issues = [...evaluation.issues, ...resolved.issues];
    return { ...evaluation, references: resolved.references, issues, valid: issues.length === 0 };
  },

  async saveUserInput(input: { tenantId: number; instanceId: number; actorId: number; expectedLockVersion: number; userInput: unknown }) {
    const instance = await this.get(input.tenantId, input.instanceId, input.actorId);
    if (instance.status !== FormInstanceStatus.DRAFT) throw ApiError.conflict("Only Draft Form Instances can be edited", "FORM_INSTANCE_IMMUTABLE");
    const evaluation = evaluateForm({ compiledSchema: instance.form_schema_version.compiled_schema_json, userInput: input.userInput });
    const resolved = await referenceDataService.resolveForRelease({ tenantId: input.tenantId, releaseId: instance.document_type_release_id, compiledSchema: instance.form_schema_version.compiled_schema_json, userInput: evaluation.userInput });
    const owner = await prisma.users.findFirst({
      where: { id: input.actorId, tenant_id: input.tenantId, status: "active" },
      include: { department: { select: { id: true, name: true, code: true } } },
    });
    if (!owner) throw ApiError.forbidden("Active tenant owner is required", "FORM_OWNER_REQUIRED");
    const systemContext = {
      creator: { id: owner.id, full_name: owner.full_name, email: owner.email },
      department: owner.department ? { id: owner.department.id, name: owner.department.name, code: owner.department.code } : null,
    };
    const saved = await this.saveCanonicalDraft({
      tenantId: input.tenantId,
      instanceId: input.instanceId,
      actorId: input.actorId,
      expectedLockVersion: input.expectedLockVersion,
      userInput: evaluation.userInput,
      computed: evaluation.computed,
      references: resolved.references,
      systemContext,
    });
    const issues = [...evaluation.issues, ...resolved.issues];
    return { instance: saved, validation: { valid: issues.length === 0, issues } };
  },

  async createDraft(input: {
    tenantId: number;
    documentTypeId: number;
    ownerId: number;
    systemContext?: unknown;
  }) {
    return prisma.$transaction(async (tx) => {
      const [configuration, owner] = await Promise.all([
        tx.document_type_configurations.findUnique({
          where: { tenant_id_document_type_id: { tenant_id: input.tenantId, document_type_id: input.documentTypeId } },
          include: { current_release: true },
        }),
        tx.users.findFirst({ where: { id: input.ownerId, tenant_id: input.tenantId, status: "active" }, select: { id: true } }),
      ]);
      if (!owner) throw ApiError.forbidden("Active tenant owner is required", "FORM_OWNER_REQUIRED");
      const release = configuration?.current_release;
      if (!release || release.status !== DocumentTypeReleaseStatus.PUBLISHED) {
        throw ApiError.badRequest("No published Form release is available", "FORM_RELEASE_NOT_AVAILABLE");
      }
      if (release.creation_mode === DocumentCreationMode.UPLOAD_ONLY || !release.form_schema_version_id) {
        throw ApiError.badRequest("This Document Type does not allow Form intake", "FORM_INTAKE_DISABLED");
      }
      const snapshot = canonicalFormSnapshot({ userInput: {}, computed: {}, references: {}, systemContext: input.systemContext ?? {} });
      const instance = await tx.form_instances.create({
        data: {
          tenant_id: input.tenantId,
          document_type_id: input.documentTypeId,
          document_type_release_id: release.id,
          form_schema_version_id: release.form_schema_version_id,
          template_version_id: release.template_version_id,
          form_workflow_plan_version_id: release.form_workflow_plan_version_id,
          owner_id: input.ownerId,
          user_input_json: asInputJson(snapshot.zones.user_input),
          computed_json: asInputJson(snapshot.zones.computed),
          references_json: asInputJson(snapshot.zones.references),
          system_context_json: asInputJson(snapshot.zones.system_context),
          canonical_data_json: asInputJson(snapshot.canonical),
          data_hash: snapshot.hash,
        },
      });
      await dynamicFormAuditService.record(tx, {
        tenantId: input.tenantId,
        aggregateType: "form_instance",
        aggregateId: instance.id,
        event: "form_instance.created",
        actorId: input.ownerId,
        afterHash: instance.data_hash,
        metadata: { document_type_id: input.documentTypeId, release_id: release.id, revision_no: 1 },
      });
      await tx.outbox_events.create({ data: { tenant_id: input.tenantId, aggregate_type: "form_instance", aggregate_id: String(instance.id), event_type: "FORM_INSTANCE_CREATED", payload: { form_instance_id: instance.id, document_type_id: input.documentTypeId, release_id: release.id, revision_no: 1 }, deduplication_key: `form-instance-created:${instance.id}` } });
      return instance;
    });
  },

  async saveCanonicalDraft(input: {
    tenantId: number;
    instanceId: number;
    actorId: number;
    expectedLockVersion: number;
    userInput: unknown;
    computed: unknown;
    references: unknown;
    systemContext: unknown;
  }) {
    const snapshot = canonicalFormSnapshot(input);
    return prisma.$transaction(async (tx) => {
      const before = await tx.form_instances.findFirst({ where: { id: input.instanceId, tenant_id: input.tenantId } });
      if (!before) throw ApiError.notFound("Form Instance not found", "FORM_INSTANCE_NOT_FOUND");
      if (before.owner_id !== input.actorId) throw ApiError.forbidden("Only the Form owner can edit this draft", "FORM_INSTANCE_EDIT_DENIED");
      if (before.status !== FormInstanceStatus.DRAFT) throw ApiError.conflict("Only Draft Form Instances can be edited", "FORM_INSTANCE_IMMUTABLE");
      const changed = await tx.form_instances.updateMany({
        where: {
          id: input.instanceId,
          tenant_id: input.tenantId,
          owner_id: input.actorId,
          status: FormInstanceStatus.DRAFT,
          lock_version: input.expectedLockVersion,
        },
        data: {
          user_input_json: asInputJson(snapshot.zones.user_input),
          computed_json: asInputJson(snapshot.zones.computed),
          references_json: asInputJson(snapshot.zones.references),
          system_context_json: asInputJson(snapshot.zones.system_context),
          canonical_data_json: asInputJson(snapshot.canonical),
          data_hash: snapshot.hash,
          lock_version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw ApiError.conflict("Form draft changed; reload before saving", "FORM_INSTANCE_LOCK_CONFLICT");
      const after = await tx.form_instances.findFirstOrThrow({ where: { id: input.instanceId, tenant_id: input.tenantId } });
      await dynamicFormAuditService.record(tx, {
        tenantId: input.tenantId,
        aggregateType: "form_instance",
        aggregateId: input.instanceId,
        event: "form_instance.saved",
        actorId: input.actorId,
        beforeHash: before.data_hash,
        afterHash: after.data_hash,
        metadata: { expected_lock_version: input.expectedLockVersion, lock_version: after.lock_version },
      });
      return after;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },

  async cancel(input: { tenantId: number; instanceId: number; actorId: number; expectedLockVersion: number }) {
    return prisma.$transaction(async (tx) => {
      const instance = await tx.form_instances.findFirst({ where: { id: input.instanceId, tenant_id: input.tenantId, owner_id: input.actorId }, include: { generation_runs: true, attachments: { where: { withdrawn_at: null } } } });
      if (!instance) throw ApiError.notFound("Form Instance not found", "FORM_INSTANCE_NOT_FOUND");
      const cancellable = new Set<FormInstanceStatus>([FormInstanceStatus.DRAFT, FormInstanceStatus.GENERATION_PENDING, FormInstanceStatus.GENERATION_FAILED]);
      if (!cancellable.has(instance.status) || instance.lock_version !== input.expectedLockVersion) throw ApiError.conflict("Form Instance cannot be cancelled or changed", "FORM_INSTANCE_CANCEL_CONFLICT");
      const changed = await tx.form_instances.updateMany({ where: { id: instance.id, tenant_id: input.tenantId, owner_id: input.actorId, lock_version: input.expectedLockVersion, status: { in: [FormInstanceStatus.DRAFT, FormInstanceStatus.GENERATION_PENDING, FormInstanceStatus.GENERATION_FAILED] } }, data: { status: FormInstanceStatus.CANCELLED, cancelled_at: new Date(), locked_at: new Date(), lock_version: { increment: 1 } } });
      if (changed.count !== 1) throw ApiError.conflict("Form Instance changed during cancellation", "FORM_INSTANCE_CANCEL_CONFLICT");
      await tx.document_generation_runs.updateMany({ where: { tenant_id: input.tenantId, form_instance_id: instance.id, status: { in: ["PENDING", "PROCESSING", "RETRYABLE_FAILED"] } }, data: { status: "CANCELLED", lease_owner: null, lease_expires_at: null, completed_at: new Date() } });
      const generationKeys = instance.generation_runs.flatMap((run) => [run.source_docx_key, run.output_pdf_key].filter((key): key is string => !!key));
      const attachmentKeys: string[] = [];
      for (const attachment of instance.attachments) {
        const shared = await tx.form_instance_attachments.count({ where: { tenant_id: input.tenantId, storage_key: attachment.storage_key, id: { not: attachment.id }, withdrawn_at: null } });
        if (shared === 0) attachmentKeys.push(attachment.storage_key);
      }
      const storageKeys = [...new Set([...generationKeys, ...attachmentKeys])];
      if (storageKeys.length) await tx.outbox_events.create({ data: { tenant_id: input.tenantId, aggregate_type: "form_instance", aggregate_id: String(instance.id), event_type: "DOCUMENT_STORAGE_DELETE_REQUESTED", payload: { document_id: instance.id, storage_keys: storageKeys }, deduplication_key: `form-instance-cancel-cleanup:${instance.id}` } });
      await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "form_instance", aggregateId: instance.id, event: "form_instance.cancelled", actorId: input.actorId, beforeHash: instance.data_hash, metadata: { lock_version: input.expectedLockVersion } });
      return tx.form_instances.findFirstOrThrow({ where: { id: instance.id, tenant_id: input.tenantId } });
    });
  },

  async migrateRelease(input: { tenantId: number; instanceId: number; actorId: number; targetReleaseId: number; expectedLockVersion: number; idempotencyKey: string; apply: boolean }) {
    const idempotencyHash = crypto.createHash("sha256").update(input.idempotencyKey).digest("hex");
    return prisma.$transaction(async (tx) => {
      const instance = await tx.form_instances.findFirst({
        where: { id: input.instanceId, tenant_id: input.tenantId, owner_id: input.actorId },
        include: { form_schema_version: true, attachments: { where: { withdrawn_at: null } }, generation_runs: { where: { purpose: DocumentGenerationPurpose.PREVIEW, status: { notIn: [DocumentGenerationStatus.SUPERSEDED, DocumentGenerationStatus.CANCELLED] } } } },
      });
      if (!instance) throw ApiError.notFound("Form Instance not found", "FORM_INSTANCE_NOT_FOUND");
      if (instance.status !== FormInstanceStatus.DRAFT) throw ApiError.conflict("Only a Draft Form Instance can migrate releases", "FORM_RELEASE_MIGRATION_STATE_INVALID");
      const existingAudit = await tx.dynamic_form_audit_events.findFirst({ where: { tenant_id: input.tenantId, aggregate_type: "form_instance", aggregate_id: String(instance.id), event: "form_instance.release_migrated", metadata_json: { path: ["idempotency_key_hash"], equals: idempotencyHash } } });
      if (existingAudit) {
        if (instance.document_type_release_id !== input.targetReleaseId) throw ApiError.conflict("Idempotency key was already used for another release migration", "IDEMPOTENCY_KEY_REUSED");
        return { applied: true, instance, preview: null };
      }
      if (instance.lock_version !== input.expectedLockVersion) throw ApiError.conflict("Form draft changed; reload before release migration", "FORM_INSTANCE_LOCK_CONFLICT");

      const configuration = await tx.document_type_configurations.findUnique({ where: { tenant_id_document_type_id: { tenant_id: input.tenantId, document_type_id: instance.document_type_id } } });
      const target = await tx.document_type_releases.findFirst({
        where: { id: input.targetReleaseId, tenant_id: input.tenantId, document_type_id: instance.document_type_id, status: DocumentTypeReleaseStatus.PUBLISHED },
        include: { form_schema_version: true },
      });
      if (!target || configuration?.current_release_id !== target.id) throw ApiError.badRequest("Target must be the current Published release for this Document Type", "FORM_RELEASE_MIGRATION_TARGET_INVALID");
      if (target.creation_mode === DocumentCreationMode.UPLOAD_ONLY || !target.form_schema_version_id || !target.form_schema_version) throw ApiError.badRequest("Target release does not allow Form intake", "FORM_RELEASE_MIGRATION_TARGET_INVALID");

      const comparison = compareReleaseCatalogs(instance.form_schema_version.compiled_schema_json, target.form_schema_version.compiled_schema_json);
      const evaluation = evaluateForm({ compiledSchema: target.form_schema_version.compiled_schema_json, userInput: instance.user_input_json });
      const resolved = await referenceDataService.resolveForRelease({ tenantId: input.tenantId, releaseId: target.id, compiledSchema: target.form_schema_version.compiled_schema_json, userInput: evaluation.userInput, db: tx });
      const attachmentBlockers = instance.attachments.filter((attachment) => attachment.field_key && !comparison.target_field_keys.has(attachment.field_key)).map((attachment) => ({ attachment_id: attachment.id, field_key: attachment.field_key!, code: "ATTACHMENT_FIELD_REMOVED" }));
      const issues = [...evaluation.issues, ...resolved.issues];
      const snapshot = canonicalFormSnapshot({ userInput: evaluation.userInput, computed: evaluation.computed, references: resolved.references, systemContext: instance.system_context_json });
      const preview = {
        source_release_id: instance.document_type_release_id,
        target_release_id: target.id,
        target_release_version: target.version_no,
        dropped_field_keys: comparison.dropped_field_keys,
        added_field_keys: comparison.added_field_keys,
        added_required_field_keys: comparison.added_required_field_keys,
        validation: { valid: issues.length === 0, issues },
        blockers: attachmentBlockers,
        canonical_data_hash: snapshot.hash,
      };
      if (!input.apply || instance.document_type_release_id === target.id) return { applied: false, instance, preview };
      if (attachmentBlockers.length) throw ApiError.badRequest("Release migration has attachment-field blockers", "FORM_RELEASE_MIGRATION_BLOCKED", { blockers: attachmentBlockers });

      const changed = await tx.form_instances.updateMany({
        where: { id: instance.id, tenant_id: input.tenantId, owner_id: input.actorId, status: FormInstanceStatus.DRAFT, lock_version: input.expectedLockVersion, document_type_release_id: instance.document_type_release_id },
        data: { document_type_release_id: target.id, form_schema_version_id: target.form_schema_version_id, template_version_id: target.template_version_id, form_workflow_plan_version_id: target.form_workflow_plan_version_id, user_input_json: asInputJson(snapshot.zones.user_input), computed_json: asInputJson(snapshot.zones.computed), references_json: asInputJson(snapshot.zones.references), canonical_data_json: asInputJson(snapshot.canonical), data_hash: snapshot.hash, lock_version: { increment: 1 } },
      });
      if (changed.count !== 1) throw ApiError.conflict("Form draft changed during release migration", "FORM_INSTANCE_LOCK_CONFLICT");
      for (const run of instance.generation_runs) {
        const superseded = await tx.document_generation_runs.updateMany({ where: { id: run.id, tenant_id: input.tenantId, purpose: DocumentGenerationPurpose.PREVIEW, status: run.status }, data: { status: DocumentGenerationStatus.SUPERSEDED, lease_owner: null, lease_expires_at: null, completed_at: new Date() } });
        if (superseded.count) {
          const event = documentGenerationCleanupService.cleanupEvent(run, "RELEASE_MIGRATED");
          if (event) await tx.outbox_events.createMany({ data: [event], skipDuplicates: true });
        }
      }
      const migrated = await tx.form_instances.findFirstOrThrow({ where: { id: instance.id, tenant_id: input.tenantId } });
      await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "form_instance", aggregateId: instance.id, event: "form_instance.release_migrated", actorId: input.actorId, beforeHash: instance.data_hash, afterHash: migrated.data_hash, metadata: { idempotency_key_hash: idempotencyHash, source_release_id: instance.document_type_release_id, target_release_id: target.id, target_release_version: target.version_no, dropped_field_keys: comparison.dropped_field_keys, added_field_keys: comparison.added_field_keys, validation_issue_codes: issues.map((issue) => issue.code), superseded_preview_runs: instance.generation_runs.length } });
      return { applied: true, instance: migrated, preview };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },

  async createRevision(input: { tenantId: number; sourceInstanceId: number; actorId: number; idempotencyKey: string }) {
    const source = await prisma.form_instances.findFirst({ where: { id: input.sourceInstanceId, tenant_id: input.tenantId, owner_id: input.actorId }, include: { document: true, attachments: { where: { withdrawn_at: null, scan_status: "CLEAN" } } } });
    if (!source?.document_id || !source.document || source.status !== FormInstanceStatus.MATERIALIZED) throw ApiError.conflict("Only a materialized Form Instance can be revised", "FORM_REVISION_SOURCE_INVALID");
    if (!["rejected", "cancelled"].includes((source.document.status ?? "").toLowerCase())) throw ApiError.conflict("Document must be rejected or cancelled before Form revision", "FORM_REVISION_DOCUMENT_STATE_INVALID");
    const existingAudit = await prisma.dynamic_form_audit_events.findFirst({ where: { tenant_id: input.tenantId, aggregate_type: "form_instance", event: "form_instance.revision_created", metadata_json: { path: ["idempotency_key"], equals: input.idempotencyKey } } });
    if (existingAudit) return prisma.form_instances.findFirstOrThrow({ where: { id: Number(existingAudit.aggregate_id), tenant_id: input.tenantId } });
    const copiedObjects: string[] = [];
    const attachments: Array<{ sourceId: number; fieldKey: string | null; key: string; fileName: string; mime: string; size: number; sha256: string; policy: "COPY" | "REFERENCE_IMMUTABLE" }> = [];
    try {
      for (const attachment of source.attachments) {
        if (attachment.copy_policy === "REQUIRE_REUPLOAD") continue;
        let key = attachment.storage_key;
        if (attachment.copy_policy === "COPY") {
          const bytes = await readStoredFile(storageService, attachment.storage_key);
          if (bytes.length !== attachment.size_bytes || crypto.createHash("sha256").update(bytes).digest("hex") !== attachment.sha256) throw ApiError.conflict("Revision attachment verification failed", "FORM_ATTACHMENT_VERIFY_FAILED");
          key = `storage/${input.tenantId}/form-revisions/${source.id}/${attachment.sha256}/${crypto.randomUUID()}`;
          await storageService.put({ key, body: bytes, contentType: attachment.mime_type }); copiedObjects.push(key);
        }
        attachments.push({ sourceId: attachment.id, fieldKey: attachment.field_key, key, fileName: attachment.file_name, mime: attachment.mime_type, size: attachment.size_bytes, sha256: attachment.sha256, policy: attachment.copy_policy });
      }
      return await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM form_instances WHERE id = ${source.id} AND tenant_id = ${input.tenantId} FOR UPDATE`;
        const active = await tx.form_instances.findFirst({ where: { tenant_id: input.tenantId, supersedes_instance_id: source.id, status: { notIn: [FormInstanceStatus.CANCELLED, FormInstanceStatus.SUPERSEDED] } } });
        if (active) throw ApiError.conflict("A newer Form revision already exists", "FORM_REVISION_ALREADY_EXISTS");
        const rootId = source.root_instance_id ?? source.id;
        const latest = await tx.form_instances.aggregate({ where: { tenant_id: input.tenantId, OR: [{ id: rootId }, { root_instance_id: rootId }] }, _max: { revision_no: true } });
        const revision = await tx.form_instances.create({ data: { tenant_id: input.tenantId, document_type_id: source.document_type_id, document_type_release_id: source.document_type_release_id, form_schema_version_id: source.form_schema_version_id, template_version_id: source.template_version_id, form_workflow_plan_version_id: source.form_workflow_plan_version_id, owner_id: input.actorId, root_instance_id: rootId, supersedes_instance_id: source.id, revision_no: (latest._max.revision_no ?? source.revision_no) + 1, user_input_json: source.user_input_json as Prisma.InputJsonValue, computed_json: source.computed_json as Prisma.InputJsonValue, references_json: source.references_json as Prisma.InputJsonValue, system_context_json: source.system_context_json as Prisma.InputJsonValue, canonical_data_json: source.canonical_data_json as Prisma.InputJsonValue, data_hash: source.data_hash } });
        if (attachments.length) await tx.form_instance_attachments.createMany({ data: attachments.map((attachment) => ({ tenant_id: input.tenantId, form_instance_id: revision.id, field_key: attachment.fieldKey, storage_key: attachment.key, file_name: attachment.fileName, mime_type: attachment.mime, size_bytes: attachment.size, sha256: attachment.sha256, scan_status: "CLEAN", copy_policy: attachment.policy, created_by: input.actorId })) });
        await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "form_instance", aggregateId: revision.id, event: "form_instance.revision_created", actorId: input.actorId, afterHash: revision.data_hash, metadata: { idempotency_key: input.idempotencyKey, source_instance_id: source.id, source_document_id: source.document_id, revision_no: revision.revision_no, attachment_count: attachments.length } });
        await tx.outbox_events.create({ data: { tenant_id: input.tenantId, aggregate_type: "form_instance", aggregate_id: String(revision.id), event_type: "FORM_REVISION_CREATED", payload: { owner_id: input.actorId, form_instance_id: revision.id, source_instance_id: source.id, revision_no: revision.revision_no }, deduplication_key: `form-revision-created:${revision.id}` } });
        return revision;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) { await Promise.all(copiedObjects.map((key) => storageService.delete(key).catch(() => undefined))); throw error; }
  },
};
