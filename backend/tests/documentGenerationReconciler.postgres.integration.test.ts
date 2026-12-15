import { documentGenerationWorker } from "../src/modules/dynamicForms/documentGeneration.worker";
import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/config/prisma";
import { storageService } from "../src/core/storage/storage.service";
import { documentGenerationCleanupService } from "../src/modules/dynamicForms/documentGenerationCleanup.service";
import { canonicalFormSnapshot } from "../src/modules/dynamicForms/canonicalJson";
import { converterProfile, documentGenerationService, generationKey } from "../src/modules/dynamicForms/documentGeneration.service";
import { DocumentGenerationPurpose } from "@prisma/client";
import { env } from "../src/config/env";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";

test("Generation reconciler recovers READY state, requeues stale leases and cleans only expired Preview artifacts", { skip: !enabled }, async () => {
  const prefix = `generation-reconcile-${process.pid}-${Date.now()}`;
  const tenant = await prisma.tenants.create({ data: { name: prefix, domain: `${prefix}.test`, status: "active" } });
  const actor = await prisma.users.create({ data: { tenant_id: tenant.id, email: `${prefix}@test.local`, password_hash: "test-only", status: "active" } });
  const documentType = await prisma.document_types.create({ data: { tenant_id: tenant.id, code: prefix, name: prefix } });
  const form = await prisma.form_definitions.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, code: `${prefix}_form`, name: prefix } });
  const formVersion = await prisma.form_definition_versions.create({ data: { tenant_id: tenant.id, form_definition_id: form.id, version_no: 1, definition_json: { version: 1, sections: [{ id: "general", title: "General", columns: 1, fields: [] }] }, definition_hash: "a".repeat(64), compiled_schema_json: { schema: "dynamic-form/v1", definition: { sections: [{ fields: [] }] }, computed_order: [] } } });
  const template = await prisma.document_templates.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, code: `${prefix}_template`, name: prefix } });
  const templateVersion = await prisma.document_template_versions.create({ data: { tenant_id: tenant.id, template_id: template.id, version_no: 1, source_storage_key: `${prefix}.docx`, source_sha256: "b".repeat(64), source_size: 100 } });
  const release = await prisma.document_type_releases.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, version_no: 1, creation_mode: "FORM_ONLY", form_schema_version_id: formVersion.id, template_version_id: templateVersion.id } });
  const dataHash = "c".repeat(64);
  const instance = await prisma.form_instances.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, document_type_release_id: release.id, form_schema_version_id: formVersion.id, template_version_id: templateVersion.id, owner_id: actor.id, user_input_json: {}, computed_json: {}, references_json: {}, system_context_json: {}, canonical_data_json: {}, data_hash: dataHash, status: "GENERATION_PENDING" } });
  const officialKey = `storage/${tenant.id}/document-generation/${"d".repeat(64)}/attempt-1/official.pdf`;
  const officialSourceKey = `storage/${tenant.id}/document-generation/${"d".repeat(64)}/attempt-1/source.docx`;
  const previewSourceKey = `storage/${tenant.id}/document-generation/${"e".repeat(64)}/attempt-1/source.docx`;
  const previewOutputKey = `storage/${tenant.id}/document-generation/${"e".repeat(64)}/attempt-1/preview.pdf`;
  let refreshSourceKey: string | null = null;
  let refreshOutputKey: string | null = null;
  await storageService.put({ key: officialKey, body: Buffer.from("official") });
  await storageService.put({ key: officialSourceKey, body: Buffer.from("official-source") });
  await storageService.put({ key: previewSourceKey, body: Buffer.from("source") });
  await storageService.put({ key: previewOutputKey, body: Buffer.from("preview") });

  try {
    await prisma.document_generation_runs.create({ data: { tenant_id: tenant.id, form_instance_id: instance.id, template_version_id: templateVersion.id, purpose: "OFFICIAL", input_canonical_hash: dataHash, template_hash: templateVersion.source_sha256, converter_profile_hash: "f".repeat(64), generation_key: "d".repeat(64), status: "READY", attempt_count: 1, source_docx_key: officialSourceKey, output_pdf_key: officialKey, output_pdf_sha256: "1".repeat(64), output_size: 8, output_mime_type: "application/pdf", output_page_count: 1, completed_at: new Date() } });
    const preview = await prisma.document_generation_runs.create({ data: { tenant_id: tenant.id, form_instance_id: instance.id, template_version_id: templateVersion.id, purpose: "PREVIEW", input_canonical_hash: dataHash, template_hash: templateVersion.source_sha256, converter_profile_hash: "f".repeat(64), generation_key: "e".repeat(64), status: "READY", attempt_count: 1, source_docx_key: previewSourceKey, output_pdf_key: previewOutputKey, output_pdf_sha256: "2".repeat(64), output_size: 7, output_mime_type: "application/pdf", output_page_count: 1, watermark_applied: true, expires_at: new Date(Date.now() - 60_000), completed_at: new Date() } });
    const stale = await prisma.document_generation_runs.create({ data: { tenant_id: tenant.id, form_instance_id: instance.id, template_version_id: templateVersion.id, purpose: "PREVIEW", input_canonical_hash: dataHash, template_hash: templateVersion.source_sha256, converter_profile_hash: "f".repeat(64), generation_key: "3".repeat(64), status: "PROCESSING", attempt_count: 1, lease_owner: "dead-worker", lease_expires_at: new Date(Date.now() - 60_000), expires_at: new Date(Date.now() + 60_000) } });

    // A delayed failure cannot reset a reclaimed run or emit cleanup for its successor.
    const lateFailure = (owner: string) => documentGenerationWorker.fail(tenant.id, owner, stale.id, "STALE", "stale", false);
    await lateFailure("dead-worker");
    const staleWhere = { id: stale.id, tenant_id: tenant.id };
    const unchanged = await prisma.document_generation_runs.findFirstOrThrow({ where: staleWhere });
    assert.equal(unchanged.status, "PROCESSING");
    await prisma.document_generation_runs.updateMany({ where: staleWhere, data: {
      lease_owner: "replacement", lease_expires_at: new Date(Date.now() + 60000),
    } });
    await lateFailure("dead-worker");
    assert.equal((await prisma.document_generation_runs.findFirstOrThrow({ where: staleWhere })).lease_owner, "replacement");
    assert.equal(await prisma.outbox_events.count({ where: { tenant_id: tenant.id, aggregate_id: String(stale.id) } }), 0);
    await prisma.document_generation_runs.updateMany({ where: staleWhere, data: { lease_expires_at: stale.lease_expires_at } });

    const refreshSnapshot = canonicalFormSnapshot({ userInput: {}, computed: {}, references: {}, systemContext: {} });
    const refreshInstance = await prisma.form_instances.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, document_type_release_id: release.id, form_schema_version_id: formVersion.id, template_version_id: templateVersion.id, owner_id: actor.id, user_input_json: {}, computed_json: {}, references_json: {}, system_context_json: {}, canonical_data_json: refreshSnapshot.canonical, data_hash: refreshSnapshot.hash, status: "DRAFT" } });
    const profile = converterProfile();
    const refreshGenerationKey = generationKey({ purpose: DocumentGenerationPurpose.PREVIEW, instanceId: refreshInstance.id, releaseId: release.id, dataHash: refreshSnapshot.hash, templateHash: templateVersion.source_sha256, converterProfileHash: profile.hash });
    refreshSourceKey = `storage/${tenant.id}/document-generation/${refreshGenerationKey}/attempt-1/source.docx`;
    refreshOutputKey = `storage/${tenant.id}/document-generation/${refreshGenerationKey}/attempt-1/preview.pdf`;
    await storageService.put({ key: refreshSourceKey, body: Buffer.from("refresh-source") });
    await storageService.put({ key: refreshOutputKey, body: Buffer.from("refresh-preview") });
    const expiredRefresh = await prisma.document_generation_runs.create({ data: { tenant_id: tenant.id, form_instance_id: refreshInstance.id, template_version_id: templateVersion.id, purpose: "PREVIEW", input_canonical_hash: refreshSnapshot.hash, template_hash: templateVersion.source_sha256, converter_profile_hash: profile.hash, generation_key: refreshGenerationKey, status: "READY", attempt_count: 1, source_docx_key: refreshSourceKey, output_pdf_key: refreshOutputKey, output_pdf_sha256: "5".repeat(64), output_size: 15, output_mime_type: "application/pdf", output_page_count: 1, watermark_applied: true, expires_at: new Date(Date.now() - 60_000), completed_at: new Date() } });
    const previousDynamicForms = env.DYNAMIC_FORMS_ENABLED;
    const previousDocx = env.DOCX_TEMPLATE_ENABLED;
    env.DYNAMIC_FORMS_ENABLED = "true";
    env.DOCX_TEMPLATE_ENABLED = "true";
    try {
      const refreshed = await documentGenerationService.request({ tenantId: tenant.id, instanceId: refreshInstance.id, actorId: actor.id, expectedLockVersion: refreshInstance.lock_version, idempotencyKey: `${prefix}-preview-refresh`, purpose: DocumentGenerationPurpose.PREVIEW });
      assert.equal(refreshed.run.id, expiredRefresh.id);
      assert.equal(refreshed.run.status, "PENDING");
      assert.equal(refreshed.run.output_pdf_key, null);
    } finally {
      env.DYNAMIC_FORMS_ENABLED = previousDynamicForms;
      env.DOCX_TEMPLATE_ENABLED = previousDocx;
    }
    const refreshCleanup = await prisma.outbox_events.findFirstOrThrow({ where: { tenant_id: tenant.id, aggregate_id: String(expiredRefresh.id), event_type: "DOCUMENT_GENERATION_CLEANUP_REQUESTED" } });
    await documentGenerationCleanupService.process(tenant.id, refreshCleanup.payload as { tenant_id: number; generation_run_id: number; storage_keys: string[]; reason: string });
    assert.equal(await storageService.exists(refreshSourceKey), false);
    assert.equal(await storageService.exists(refreshOutputKey), false);

    const result = await documentGenerationCleanupService.enqueueDueReconciliation();
    assert.equal(result.recovered_instances, 1);
    assert.equal((await prisma.form_instances.findUniqueOrThrow({ where: { id: instance.id } })).status, "READY");
    const cleanupEvent = await prisma.outbox_events.findFirstOrThrow({ where: { tenant_id: tenant.id, aggregate_id: String(preview.id), event_type: "DOCUMENT_GENERATION_CLEANUP_REQUESTED" } });
    assert.ok(await prisma.outbox_events.findFirst({ where: { tenant_id: tenant.id, aggregate_id: String(stale.id), event_type: "DOCUMENT_GENERATION_REQUESTED" } }));

    await documentGenerationCleanupService.process(tenant.id, cleanupEvent.payload as { tenant_id: number; generation_run_id: number; storage_keys: string[]; reason: string });
    assert.equal(await storageService.exists(previewSourceKey), false);
    assert.equal(await storageService.exists(previewOutputKey), false);
    assert.equal(await storageService.exists(officialKey), true);
    assert.equal(await storageService.exists(officialSourceKey), true);
    const cleaned = await prisma.document_generation_runs.findUniqueOrThrow({ where: { id: preview.id } });
    assert.equal(cleaned.status, "CANCELLED");
    assert.equal(cleaned.output_pdf_key, null);

    await prisma.document_generation_runs.updateMany({ where: staleWhere, data: {
      status: "PROCESSING", lease_owner: "final-attempt", lease_expires_at: new Date(Date.now() + 60000),
    } });
    await lateFailure("final-attempt");
    await lateFailure("final-attempt");
    assert.equal((await prisma.document_generation_runs.findFirstOrThrow({ where: staleWhere })).status, "PERMANENT_FAILED");
    assert.equal(await prisma.outbox_events.count({ where: {
      tenant_id: tenant.id, aggregate_id: String(stale.id), event_type: "DOCUMENT_GENERATION_FAILED",
    } }), 1);
  } finally {
    await storageService.delete(officialKey);
    await storageService.delete(officialSourceKey);
    await storageService.delete(previewSourceKey);
    await storageService.delete(previewOutputKey);
    if (refreshSourceKey) await storageService.delete(refreshSourceKey);
    if (refreshOutputKey) await storageService.delete(refreshOutputKey);
    await prisma.outbox_events.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.dynamic_form_audit_events.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_generation_runs.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_instances.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_type_releases.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_template_versions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_templates.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_definition_versions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_definitions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_types.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.users.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.tenants.delete({ where: { id: tenant.id } });
  }
});
