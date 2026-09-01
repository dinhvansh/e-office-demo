import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/config/prisma";
import { documentTemplateService } from "../src/modules/dynamicForms/documentTemplate.service";
import { formDefinitionService } from "../src/modules/dynamicForms/formDefinition.service";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";

test("Template-first creates one tenant-scoped immutable-source Form draft idempotently", { skip: !enabled }, async () => {
  const prefix = `template-first-${process.pid}-${Date.now()}`;
  const tenant = await prisma.tenants.create({ data: { name: prefix, domain: `${prefix}.test`, status: "active" } });
  const actor = await prisma.users.create({ data: { tenant_id: tenant.id, email: `${prefix}@test.local`, password_hash: "test-only", status: "active" } });
  const documentType = await prisma.document_types.create({ data: { tenant_id: tenant.id, code: prefix, name: prefix } });
  const template = await prisma.document_templates.create({ data: { tenant_id: tenant.id, document_type_id: documentType.id, code: `${prefix}_template`, name: prefix } });
  const templateVersion = await prisma.document_template_versions.create({
    data: {
      tenant_id: tenant.id,
      template_id: template.id,
      version_no: 1,
      source_storage_key: `${prefix}.docx`,
      source_sha256: "a".repeat(64),
      source_size: 100,
      placeholder_manifest_json: {
        syntax: "double-curly-v1",
        placeholders: [
          { marker: "{{payment.vendor_name}}", key: "payment.vendor_name", kind: "SCALAR" },
          { marker: "{{#payment.lines}}", key: "payment.lines", kind: "OPEN" },
          { marker: "{{description}}", key: "description", kind: "SCALAR", section_key: "payment.lines" },
          { marker: "{{/payment.lines}}", key: "payment.lines", kind: "CLOSE" },
          { marker: "{{system.document_number}}", key: "system.document_number", kind: "SCALAR" },
        ],
        scalar_keys: ["description", "payment.vendor_name", "system.document_number"],
        section_keys: ["payment.lines"],
        source_parts: ["word/document.xml"],
      },
    },
  });

  try {
    const idempotencyKey = `${prefix}-generate`;
    const created = await documentTemplateService.generateFormDraft({ tenantId: tenant.id, versionId: templateVersion.id, actorId: actor.id, idempotencyKey });
    assert.equal(created.form_version.status, "DRAFT");
    assert.equal(created.form_version.compiled_schema_json, null);
    const definition = created.generated_definition as { version: 1; sections: Array<{ id: string; title: string; description: string; columns: 2; fields: Array<{ key: string; label: string; type: string; required: boolean; read_only: boolean; sensitive: boolean; width?: "FULL"; review_status: "NEEDS_REVIEW" | "REVIEWED"; children?: Array<{ key: string; label: string; type: string; required: boolean; read_only: boolean; sensitive: boolean; review_status: "NEEDS_REVIEW" | "REVIEWED" }> }> }> };
    assert.deepEqual(definition.sections[0].fields.map((field) => [field.key, field.type, field.review_status]), [
      ["payment.lines", "ARRAY", "NEEDS_REVIEW"],
      ["payment.vendor_name", "TEXT", "NEEDS_REVIEW"],
    ]);

    const repeated = await documentTemplateService.generateFormDraft({ tenantId: tenant.id, versionId: templateVersion.id, actorId: actor.id, idempotencyKey });
    assert.equal(repeated.form_version.id, created.form_version.id);
    assert.equal(await prisma.form_definition_versions.count({ where: { tenant_id: tenant.id } }), 1);

    const beforeReview = await formDefinitionService.dependencies(tenant.id, created.form_version.id);
    assert.equal(beforeReview.compiled, false);
    assert.deepEqual(beforeReview.review_required_fields, ["payment.lines", "payment.lines[].description", "payment.vendor_name"]);
    await assert.rejects(
      formDefinitionService.preview(tenant.id, created.form_version.id, {}),
      (error: unknown) => (error as { code?: string }).code === "FORM_SCHEMA_INVALID",
    );

    const reviewed = structuredClone(definition);
    for (const field of reviewed.sections[0].fields) {
      field.review_status = "REVIEWED";
      for (const child of field.children ?? []) child.review_status = "REVIEWED";
    }
    const updated = await formDefinitionService.updateDraftVersion({ tenantId: tenant.id, versionId: created.form_version.id, actorId: actor.id, expectedLockVersion: created.form_version.lock_version, definitionJson: reviewed });
    const preview = await formDefinitionService.preview(tenant.id, updated.id, { payment: { vendor_name: "Vendor A", lines: [{ description: "Water" }] } });
    assert.equal(preview.valid, true);
    assert.match(preview.compiled_hash, /^[a-f0-9]{64}$/);
    assert.equal((await prisma.form_definition_versions.findUniqueOrThrow({ where: { id: updated.id } })).compiled_schema_json, null);

    await assert.rejects(
      documentTemplateService.generateFormDraft({ tenantId: tenant.id, versionId: templateVersion.id, actorId: actor.id, idempotencyKey: `${prefix}-different` }),
      (error: unknown) => (error as { code?: string }).code === "FORM_DRAFT_EXISTS",
    );
    await assert.rejects(
      documentTemplateService.generateFormDraft({ tenantId: tenant.id + 1_000_000, versionId: templateVersion.id, actorId: actor.id, idempotencyKey: `${prefix}-cross-tenant` }),
      (error: unknown) => (error as { code?: string }).code === "TEMPLATE_VERSION_NOT_FOUND",
    );
  } finally {
    await prisma.dynamic_form_audit_events.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_definition_versions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.form_definitions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_template_versions.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_templates.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.document_types.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.users.deleteMany({ where: { tenant_id: tenant.id } });
    await prisma.tenants.delete({ where: { id: tenant.id } });
  }
});
