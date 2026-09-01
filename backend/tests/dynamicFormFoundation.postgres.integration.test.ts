import assert from "node:assert/strict";
import test from "node:test";
import { DocumentCreationMode } from "@prisma/client";
import { prisma } from "../src/config/prisma";
import { formDefinitionService } from "../src/modules/dynamicForms/formDefinition.service";
import { documentTypeReleaseService } from "../src/modules/dynamicForms/documentTypeRelease.service";
import { formInstanceService } from "../src/modules/dynamicForms/formInstance.service";
import { compileFormSchema } from "../src/modules/dynamicForms/formSchema.compiler";
import { operationalDiagnosticsService } from "../src/modules/dynamicForms/operationalDiagnostics.service";
import { createBlockStep } from "../src/modules/workflows/workflowBlockPersistence";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";

test("Phase 1A publishes one aggregate release and saves Form drafts optimistically", { skip: !enabled }, async () => {
  const prefix = `dynamic-form-${process.pid}-${Date.now()}`;
  const tenant = await prisma.tenants.create({ data: { name: prefix, domain: `${prefix}.test`, status: "active" } });
  const owner = await prisma.users.create({ data: { tenant_id: tenant.id, email: `${prefix}@test.local`, password_hash: "test-only", status: "active" } });
  const documentType = await prisma.document_types.create({ data: { tenant_id: tenant.id, code: prefix, name: prefix } });
  const workflow = await prisma.workflows.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, name: `${prefix}-workflow`, created_by: owner.id, is_active: true } });
  const step = await createBlockStep(prisma, { tenantId: tenant.id, workflowId: workflow.id, blockOrder: 1, blockName: "Approve", stepOrder: 1, stepName: "Approve", stepType: "APPROVAL", dueInDays: 2 });
  await prisma.workflow_step_assignments.create({ data: { tenant_id: tenant.id, workflow_step_id: step.id, assignment_type: "USER", user_id: owner.id } });

  try {
    const definition = await formDefinitionService.create(tenant.id, documentType.id, owner.id, { code: "payment_request", name: "Payment Request" });
    const formVersion = await formDefinitionService.createVersion(tenant.id, definition.id, owner.id, { fields: [{ key: "payment.amount", type: "MONEY" }] });
    const compiledVersion = await formDefinitionService.storeCompiledDraft({
      tenantId: tenant.id,
      versionId: formVersion.id,
      actorId: owner.id,
      expectedLockVersion: formVersion.lock_version,
      expectedDefinitionHash: formVersion.definition_hash,
      compiledSchema: { fields: [{ key: "payment.amount", type: "MONEY" }] },
      dependencyManifest: { fields: ["payment.amount"] },
    });
    const template = await prisma.document_templates.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, code: "payment", name: "Payment" } });
    const templateVersion = await prisma.document_template_versions.create({
      data: { tenant_id: tenant.id, template_id: template.id, version_no: 1, source_storage_key: `${prefix}.docx`, source_sha256: "a".repeat(64), source_size: 100 },
    });
    const release = await documentTypeReleaseService.createDraft(tenant.id, documentType.id, owner.id, {
      creationMode: DocumentCreationMode.FORM_ONLY,
      baseWorkflowId: workflow.id,
      formSchemaVersionId: compiledVersion.id,
      templateVersionId: templateVersion.id,
    });
    const published = await documentTypeReleaseService.publish({
      tenantId: tenant.id,
      documentTypeId: documentType.id,
      releaseId: release.id,
      actorId: owner.id,
      expectedReleaseLockVersion: release.lock_version,
      expectedConfigurationLockVersion: 0,
      idempotencyKey: `${prefix}-publish`,
    });
    assert.equal(published.status, "PUBLISHED");
    assert.match(published.release_hash || "", /^[a-f0-9]{64}$/);
    assert.equal(await prisma.document_type_releases.count({ where: { tenant_id: tenant.id, document_type_id: documentType.id, status: "PUBLISHED" } }), 1);

    const draft = await formInstanceService.createDraft({ tenantId: tenant.id, documentTypeId: documentType.id, ownerId: owner.id });
    assert.equal(draft.document_type_release_id, published.id);
    const saved = await formInstanceService.saveCanonicalDraft({
      tenantId: tenant.id,
      instanceId: draft.id,
      actorId: owner.id,
      expectedLockVersion: draft.lock_version,
      userInput: { payment: { amount: 100 } },
      computed: { payment: { total: 100 } },
      references: {},
      systemContext: { creator_id: owner.id },
    });
    assert.equal(saved.lock_version, draft.lock_version + 1);
    await assert.rejects(
      formInstanceService.saveCanonicalDraft({
        tenantId: tenant.id,
        instanceId: draft.id,
        actorId: owner.id,
        expectedLockVersion: draft.lock_version,
        userInput: {}, computed: {}, references: {}, systemContext: {},
      }),
      (error: unknown) => (error as { code?: string }).code === "FORM_INSTANCE_LOCK_CONFLICT",
    );

    const targetDefinition = { version: 1 as const, sections: [{ id: "payment", title: "Payment", fields: [
      { key: "payment.amount", label: "Amount", type: "MONEY", required: true },
      { key: "payment.note", label: "Note", type: "TEXT", required: true },
    ] }] };
    const targetVersion = await formDefinitionService.createVersion(tenant.id, definition.id, owner.id, targetDefinition);
    const targetCompilation = compileFormSchema(targetDefinition);
    const compiledTargetVersion = await formDefinitionService.storeCompiledDraft({ tenantId: tenant.id, versionId: targetVersion.id, actorId: owner.id, expectedLockVersion: targetVersion.lock_version, expectedDefinitionHash: targetVersion.definition_hash, compiledSchema: targetCompilation.compiledSchema, dependencyManifest: targetCompilation.dependencyManifest });
    const targetRelease = await documentTypeReleaseService.createDraft(tenant.id, documentType.id, owner.id, { creationMode: DocumentCreationMode.FORM_ONLY, baseWorkflowId: workflow.id, formSchemaVersionId: compiledTargetVersion.id, templateVersionId: templateVersion.id });
    const configuration = await prisma.document_type_configurations.findUniqueOrThrow({ where: { tenant_id_document_type_id: { tenant_id: tenant.id, document_type_id: documentType.id } } });
    const publishedTarget = await documentTypeReleaseService.publish({ tenantId: tenant.id, documentTypeId: documentType.id, releaseId: targetRelease.id, actorId: owner.id, expectedReleaseLockVersion: targetRelease.lock_version, expectedConfigurationLockVersion: configuration.lock_version, idempotencyKey: `${prefix}-publish-target` });

    const migrationKey = `${prefix}-migrate`;
    const preview = await formInstanceService.migrateRelease({ tenantId: tenant.id, instanceId: draft.id, actorId: owner.id, targetReleaseId: publishedTarget.id, expectedLockVersion: saved.lock_version, idempotencyKey: migrationKey, apply: false });
    assert.equal(preview.applied, false);
    assert.equal(preview.preview?.validation.valid, false);
    assert.deepEqual(preview.preview?.added_required_field_keys, ["payment.amount", "payment.note"]);
    const migrated = await formInstanceService.migrateRelease({ tenantId: tenant.id, instanceId: draft.id, actorId: owner.id, targetReleaseId: publishedTarget.id, expectedLockVersion: saved.lock_version, idempotencyKey: migrationKey, apply: true });
    assert.equal(migrated.applied, true);
    assert.equal(migrated.instance.document_type_release_id, publishedTarget.id);
    assert.deepEqual(migrated.instance.user_input_json, { payment: { amount: 100 } });
    const replay = await formInstanceService.migrateRelease({ tenantId: tenant.id, instanceId: draft.id, actorId: owner.id, targetReleaseId: publishedTarget.id, expectedLockVersion: saved.lock_version, idempotencyKey: migrationKey, apply: true });
    assert.equal(replay.applied, true);
    assert.equal(replay.instance.id, draft.id);
    const diagnostics = await operationalDiagnosticsService.snapshot(tenant.id);
    assert.equal(diagnostics.schema, "dynamic-form-operational-diagnostics/v1");
    assert.equal(diagnostics.tenant_id, tenant.id);
    assert.equal(diagnostics.forms.draft_count, 1);
    assert.equal(diagnostics.erp.completed_document_without_sync_count, 0);
  } finally {
    await prisma.outbox_events.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.dynamic_form_audit_events.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_instances.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_type_configurations.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_type_releases.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_template_versions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_templates.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_definition_versions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_definitions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_step_assignments.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_steps.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflows.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_types.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.users.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.tenants.delete({ where: { id: tenant.id } });
  }
});
