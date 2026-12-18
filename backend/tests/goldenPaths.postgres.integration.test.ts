import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";
import { readStoredFile } from "../src/core/storage/fileStorage";
import { LocalFileStorage } from "../src/core/storage/localFileStorage";
import { storageService } from "../src/core/storage/storage.service";
import { documentTemplateService } from "../src/modules/dynamicForms/documentTemplate.service";
import { documentGenerationService } from "../src/modules/dynamicForms/documentGeneration.service";
import { documentTypeReleaseService } from "../src/modules/dynamicForms/documentTypeRelease.service";
import { formDefinitionService } from "../src/modules/dynamicForms/formDefinition.service";
import { formAttachmentService } from "../src/modules/dynamicForms/formAttachment.service";
import { formInstanceService } from "../src/modules/dynamicForms/formInstance.service";
import { compileFormSchema } from "../src/modules/dynamicForms/formSchema.compiler";
import { formWorkflowPlanService } from "../src/modules/dynamicForms/formWorkflowPlan.service";
import { createBlockStep } from "../src/modules/workflows/workflowBlockPersistence";
import payment from "../examples/golden-paths/payment_request.json";
import travel from "../examples/golden-paths/travel_expense.json";
import purchase from "../examples/golden-paths/purchase_request.json";

const loadExample = createRequire(__filename);
const { prepare } = loadExample(resolve("examples/golden-paths/prepare.cjs"));
const { templateDocx } = loadExample(resolve("examples/golden-paths/docx.cjs"));

for (const template of [payment, travel, purchase]) {
  test(`EX09 ${template.code} publishes, resolves actual block IDs and protects the owner's draft`, {
    skip: process.env.RUN_POSTGRES_INTEGRATION !== "1",
  }, async t => {
    assert.equal(env.FILE_STORAGE_DRIVER, "local");
    assert.ok(storageService instanceof LocalFileStorage);
    const previous = { FORM_WORKFLOW_CONDITIONS_ENABLED: env.FORM_WORKFLOW_CONDITIONS_ENABLED,
      DYNAMIC_FORMS_ENABLED: env.DYNAMIC_FORMS_ENABLED, DOCX_TEMPLATE_ENABLED: env.DOCX_TEMPLATE_ENABLED };
    const prefix = `gp-${process.pid}-${Date.now()}`;
    const tenant = await prisma.tenants.create({ data: { name: prefix, domain: prefix + ".test", status: "active" } });
    const tenantId = tenant.id;
    const where = { tenant_id: tenantId };
    try {
      env.FORM_WORKFLOW_CONDITIONS_ENABLED = env.DYNAMIC_FORMS_ENABLED = env.DOCX_TEMPLATE_ENABLED = "true";
      const user = (name: string) => prisma.users.create({ data: { ...where, email: `${name}-${prefix}@example.test`, password_hash: "test", status: "active" } });
      const owner = await user("owner");
      const actorId = owner.id;
      const type = await prisma.document_types.create({ data: { ...where, name: template.name, code: template.code } });
      const workflow = await prisma.workflows.create({ data: { ...where, document_type_id: type.id, name: template.name, created_by: actorId, is_active: true } });
      const ids: number[] = [];
      const reviewers: number[] = [];
      for (const [i, name] of template.blocks.entries()) {
        const reviewer = await user("reviewer" + i);
        reviewers.push(reviewer.id);
        const step = await createBlockStep(prisma, { tenantId, workflowId: workflow.id, blockOrder: i + 1,
          blockName: name, stepOrder: i + 1, stepName: name, stepType: "APPROVAL" });
        ids.push(step.workflow_block_id);
        await prisma.workflow_step_assignments.create({ data: { ...where, workflow_step_id: step.id, assignment_type: "USER", user_id: reviewer.id } });
      }
      const metadata = prepare(template.code, ids);
      const definition = await formDefinitionService.create(tenantId, type.id, actorId, { code: metadata.code, name: metadata.name });
      const version = await formDefinitionService.createVersion(tenantId, definition.id, actorId, metadata.form);
      const compilation = compileFormSchema(version.definition_json);
      await formDefinitionService.storeCompiledDraft({ tenantId, versionId: version.id, actorId, expectedLockVersion: version.lock_version,
        expectedDefinitionHash: version.definition_hash, compiledSchema: compilation.compiledSchema, dependencyManifest: compilation.dependencyManifest });
      // Use the real upload and binding services without invoking a converter or ERP worker.
      const bytes: Buffer = templateDocx(metadata);
      const sha = createHash("sha256").update(bytes).digest("hex");
      const sourceKey = `storage/${tenantId}/document-templates/${sha}.docx`;
      assert.equal(await storageService.exists(sourceKey), false, "Refusing to overwrite an existing DOCX");
      t.after(async () => {
        if (!await storageService.exists(sourceKey)) return;
        const stored = await readStoredFile(storageService, sourceKey);
        assert.equal(createHash("sha256").update(stored).digest("hex"), sha, "Refusing to delete a changed DOCX");
        await storageService.delete(sourceKey);
        assert.equal(await storageService.exists(sourceKey), false);
      });
      const uploaded = await documentTemplateService.uploadVersion({
        tenantId, documentTypeId: type.id, actorId, fileName: template.code + ".docx", base64: bytes.toString("base64"),
      });
      assert.equal(uploaded.tenant_id, tenantId);
      assert.equal(uploaded.source_storage_key, sourceKey);
      assert.equal(uploaded.source_size, bytes.length);
      assert.equal(uploaded.source_sha256, sha);
      const stored = await readStoredFile(storageService, sourceKey);
      assert.deepEqual(stored, bytes);
      assert.equal(createHash("sha256").update(stored).digest("hex"), uploaded.source_sha256);
      assert.equal((uploaded.placeholder_manifest_json as { syntax?: string }).syntax, "double-curly-v1");
      const bind = { tenantId, actorId, versionId: uploaded.id, expectedLockVersion: uploaded.lock_version };
      const docxVersion = await documentTemplateService.bindDraft(bind);
      assert.equal(docxVersion.lock_version, uploaded.lock_version + 1);
      assert.deepEqual(docxVersion.binding_config_json, { mode: "FIELD_KEY" });
      assert.equal(docxVersion.source_sha256, sha);
      await assert.rejects(documentTemplateService.bindDraft(bind), { code: "TEMPLATE_VERSION_LOCK_CONFLICT" });
      const pinned = await documentTemplateService.getVersion(tenantId, uploaded.id);
      assert.equal(pinned.lock_version, docxVersion.lock_version);
      assert.equal(pinned.source_sha256, sha);
      const release = await documentTypeReleaseService.createDraft(tenantId, type.id, actorId, {
        creationMode: "FORM_ONLY", baseWorkflowId: workflow.id, formSchemaVersionId: version.id, templateVersionId: docxVersion.id,
      });
      const plan = await formWorkflowPlanService.create({ tenantId, releaseId: release.id, actorId, definition: metadata.plan });
      const published = await documentTypeReleaseService.publish({ tenantId, documentTypeId: type.id, releaseId: release.id, actorId,
        expectedReleaseLockVersion: release.lock_version + 1, expectedConfigurationLockVersion: 0, idempotencyKey: prefix + "-publish" });
      assert.equal(published.status, "PUBLISHED");
      const draft = await formInstanceService.createDraft({ tenantId, documentTypeId: type.id, ownerId: actorId });
      assert.equal(draft.form_workflow_plan_version_id, plan.id);
      const request = { tenantId, instanceId: draft.id, actorId, expectedLockVersion: draft.lock_version, userInput: metadata.sample };
      const { instance, validation } = await formInstanceService.saveUserInput(request);
      assert.deepEqual(validation.issues, []);
      const tested = await formWorkflowPlanService.test({ tenantId, id: plan.id, sampleData: instance.canonical_data_json });
      assert.deepEqual(tested.resolved_block_ids, ids.slice(0, 2));
      await assert.rejects(formInstanceService.saveUserInput(request), { code: "FORM_INSTANCE_LOCK_CONFLICT" });
      await assert.rejects(formInstanceService.get(tenantId, draft.id, reviewers[0]), { code: "FORM_INSTANCE_ACCESS_DENIED" });
      await assert.rejects(formInstanceService.get(-1, draft.id, actorId), { code: "FORM_INSTANCE_NOT_FOUND" });
      if (template !== purchase) {
        const generate = () => documentGenerationService.request({ tenantId, instanceId: draft.id, actorId, expectedLockVersion: instance.lock_version,
          purpose: "OFFICIAL", idempotencyKey: prefix + "-official" });
        await assert.rejects(generate(), { code: "FORM_VALIDATION_FAILED" });
        const file = await prisma.form_instance_attachments.create({ data: { ...where, form_instance_id: draft.id, storage_key: prefix,
          file_name: "demo.pdf", mime_type: "application/pdf", size_bytes: 1, sha256: "b".repeat(64), created_by: actorId } });
        await assert.rejects(generate(), { code: "FORM_VALIDATION_FAILED" });
        await prisma.form_instance_attachments.update({ where: { id: file.id }, data: { scan_status: "CLEAN" } });
        await formAttachmentService.withdraw(tenantId, draft.id, file.id, actorId);
        await assert.rejects(generate(), { code: "FORM_VALIDATION_FAILED" });
        assert.equal(await prisma.document_generation_runs.count({ where }), 0);
        const replacement = await prisma.form_instance_attachments.create({ data: { ...where, form_instance_id: draft.id, storage_key: prefix + "-new",
          file_name: "demo.pdf", mime_type: "application/pdf", size_bytes: 1, sha256: "c".repeat(64), created_by: actorId, scan_status: "CLEAN" } });
        const started = await generate();
        assert.equal((await generate()).run.id, started.run.id);
        assert.equal(await prisma.document_generation_runs.count({ where }), 1);
        await assert.rejects(formAttachmentService.withdraw(tenantId, draft.id, replacement.id, actorId), { code: "FORM_INSTANCE_IMMUTABLE" });
      }
      assert.equal(await prisma.form_instances.count({ where }), 1);
    } finally {
      Object.assign(env, previous);
      await prisma.outbox_events.deleteMany({ where });
      await prisma.dynamic_form_audit_events.deleteMany({ where });
      await prisma.document_generation_runs.deleteMany({ where });
      await prisma.form_instance_attachments.deleteMany({ where });
      await prisma.form_instances.deleteMany({ where });
      await prisma.document_type_configurations.deleteMany({ where });
      await prisma.document_type_releases.deleteMany({ where });
      await prisma.form_workflow_plan_versions.deleteMany({ where });
      await prisma.document_template_versions.deleteMany({ where });
      await prisma.document_templates.deleteMany({ where });
      await prisma.form_definition_versions.deleteMany({ where });
      await prisma.form_definitions.deleteMany({ where });
      await prisma.workflow_step_assignments.deleteMany({ where });
      await prisma.workflow_steps.deleteMany({ where });
      await prisma.workflow_blocks.deleteMany({ where });
      await prisma.workflows.deleteMany({ where });
      await prisma.document_types.deleteMany({ where });
      await prisma.users.deleteMany({ where });
      await prisma.tenants.delete({ where: { id: tenantId } });
    }
  });
}
