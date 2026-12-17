import assert from "node:assert/strict";
import test from "node:test";
import { DocumentCreationMode } from "@prisma/client";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";
import { formDefinitionService } from "../src/modules/dynamicForms/formDefinition.service";
import { documentTypeReleaseService } from "../src/modules/dynamicForms/documentTypeRelease.service";
import { createBlockStep } from "../src/modules/workflows/workflowBlockPersistence";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";

test("ERP publish validates paths atomically and reuses an immutable pinned mapping", { skip: !enabled }, async t => {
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
      compiledSchema: { field_catalog: [{ key: "payment.amount", type: "MONEY" }] },
      dependencyManifest: { fields: ["payment.amount"] },
    });
    const template = await prisma.document_templates.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, code: "payment", name: "Payment" } });
    const templateVersion = await prisma.document_template_versions.create({
      data: { tenant_id: tenant.id, template_id: template.id, version_no: 1, source_storage_key: `${prefix}.docx`, source_sha256: "a".repeat(64), source_size: 100 },
    });
    const connection = await prisma.integration_connections.create({ data: {
      tenant_id: tenant.id, name: prefix, connector_type: "EPICOR_REST", status: "ACTIVE",
      base_url: "https://sandbox.example.test", credential_reference: "none", config_json: {}, created_by: owner.id,
    } });
    const previous = { enabled: env.ERP_INTEGRATION_ENABLED, bindings: env.ERP_CONNECTION_BINDINGS };
    t.after(() => { env.ERP_INTEGRATION_ENABLED = previous.enabled; env.ERP_CONNECTION_BINDINGS = previous.bindings; });
    env.ERP_INTEGRATION_ENABLED = "true";
    env.ERP_CONNECTION_BINDINGS = "[]";
    const mapping = await prisma.integration_mapping_versions.create({ data: {
      tenant_id: tenant.id, document_type_id: documentType.id, integration_connection_id: connection.id,
      version_no: 1, request_mapping_json: { amount: { from: "computed.payment.amount" } },
      response_mapping_json: { references: [] }, connector_contract_version: "test-v1",
    } });
    const create = () => documentTypeReleaseService.createDraft(tenant.id, documentType.id, owner.id, {
      creationMode: DocumentCreationMode.FORM_ONLY, baseWorkflowId: workflow.id, formSchemaVersionId: compiledVersion.id,
      templateVersionId: templateVersion.id, integrationMappingVersionId: mapping.id,
    });
    const draft = await create();
    const publish = (release: typeof draft, lock: number) => documentTypeReleaseService.publish({
      tenantId: tenant.id, documentTypeId: documentType.id, releaseId: release.id, actorId: owner.id,
      expectedReleaseLockVersion: release.lock_version, expectedConfigurationLockVersion: lock,
      idempotencyKey: prefix + "-" + release.id,
    });
    const where = { id: mapping.id, tenant_id: tenant.id };
    await assert.rejects(publish(draft, 0), { code: "INTEGRATION_MAPPING_SOURCE_UNKNOWN" });
    await prisma.integration_mapping_versions.update({ where, data: { request_mapping_json: { amount: { from: "user_input.payment.amount" } } } });
    await assert.rejects(publish(draft, 0), { code: "INTEGRATION_DESTINATION_DENIED" });
    assert.equal((await prisma.integration_mapping_versions.findFirstOrThrow({ where })).status, "DRAFT");
    env.ERP_CONNECTION_BINDINGS = JSON.stringify([{ tenantId: tenant.id, connectionId: connection.id, origin: connection.base_url, reference: "none" }]);
    await publish(draft, 0);
    const pinned = await prisma.integration_mapping_versions.findFirstOrThrow({ where });
    assert.equal(pinned.status, "PUBLISHED");
    assert.match(pinned.mapping_hash!, /^[0-9a-f]{64}$/);
    const config = await prisma.document_type_configurations.findFirstOrThrow({ where: { tenant_id: tenant.id, document_type_id: documentType.id } });
    await publish(await create(), config.lock_version);
    assert.deepEqual(await prisma.integration_mapping_versions.findFirstOrThrow({ where }), pinned);
  } finally {
    await prisma.outbox_events.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.dynamic_form_audit_events.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_instances.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_type_configurations.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_type_releases.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.integration_mapping_versions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.integration_connections.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_template_versions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_templates.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_definition_versions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_definitions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_step_assignments.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_steps.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflow_blocks.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.workflows.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_types.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.users.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.tenants.delete({ where: { id: tenant.id } });
  }
});
