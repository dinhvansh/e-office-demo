import { ConfigVersionStatus, Prisma } from "@prisma/client";
import { prisma, type DbClient } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { asInputJson, canonicalizeJson } from "./canonicalJson";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";
import { compileFormWorkflowPlan, evaluateCompiledCondition, type CompiledPlanAction } from "./formWorkflowPlan.compiler";
import { env } from "../../config/env";

function requireEnabled() { if (env.FORM_WORKFLOW_CONDITIONS_ENABLED !== "true") throw ApiError.notFound("Form Workflow Plan Conditions are not enabled", "FORM_WORKFLOW_PLAN_DISABLED"); }

async function compilationInputs(tenantId: number, planId: number, db: DbClient = prisma) {
  const plan = await db.form_workflow_plan_versions.findFirst({ where: { id: planId, tenant_id: tenantId } });
  if (!plan) throw ApiError.notFound("Form Workflow Plan not found", "FORM_WORKFLOW_PLAN_NOT_FOUND");
  const [documentType, workflow, schema] = await Promise.all([
    db.document_types.findFirst({ where: { id: plan.document_type_id, tenant_id: tenantId } }),
    db.workflows.findFirst({ where: { id: plan.base_workflow_id, tenant_id: tenantId, document_type_id: plan.document_type_id }, include: { blocks: { orderBy: { block_order: "asc" }, include: { steps: { include: { assignments: true } } } } } }),
    db.form_definition_versions.findFirst({ where: { id: plan.form_schema_version_id, tenant_id: tenantId }, include: { form_definition: true } }),
  ]);
  if (!documentType || !workflow || workflow.blocks.length === 0 || !schema?.compiled_schema_json || schema.form_definition.document_type_id !== plan.document_type_id) throw ApiError.badRequest("Plan dependencies are missing or cross-scoped", "FORM_WORKFLOW_PLAN_DEPENDENCY_INVALID");
  const compiledSchema = schema.compiled_schema_json as { field_catalog?: Array<{ key: string; type: string; sensitive?: boolean }> };
  return { plan, workflow, schema, result: compileFormWorkflowPlan({ definition: plan.definition_json, fieldCatalog: compiledSchema.field_catalog ?? [], baseBlocks: workflow.blocks }) };
}

export const formWorkflowPlanService = {
  async create(input: { tenantId: number; releaseId: number; actorId: number; definition: unknown }) {
    requireEnabled();
    return prisma.$transaction(async (tx) => {
      const release = await tx.document_type_releases.findFirst({ where: { id: input.releaseId, tenant_id: input.tenantId, status: "DRAFT" } });
      if (!release) throw ApiError.notFound("Draft release not found", "RELEASE_NOT_FOUND");
      if (!release.base_workflow_id || !release.form_schema_version_id) throw ApiError.badRequest("Release must pin a base Workflow and Form Schema", "FORM_WORKFLOW_PLAN_DEPENDENCY_INVALID");
      const actor = await tx.users.findFirst({ where: { id: input.actorId, tenant_id: input.tenantId, status: "active" }, select: { id: true } });
      if (!actor) throw ApiError.forbidden("Active tenant actor is required", "TENANT_ACTOR_REQUIRED");
      const latest = await tx.form_workflow_plan_versions.aggregate({ where: { tenant_id: input.tenantId, document_type_id: release.document_type_id, base_workflow_id: release.base_workflow_id }, _max: { version_no: true } });
      const definition = canonicalizeJson(input.definition);
      const plan = await tx.form_workflow_plan_versions.create({ data: { tenant_id: input.tenantId, document_type_id: release.document_type_id, base_workflow_id: release.base_workflow_id, form_schema_version_id: release.form_schema_version_id, version_no: (latest._max.version_no ?? 0) + 1, definition_json: asInputJson(definition.value) } });
      await tx.document_type_releases.update({ where: { id: release.id }, data: { form_workflow_plan_version_id: plan.id, lock_version: { increment: 1 }, release_hash: null, compiler_version: null, dependency_manifest_json: {} } });
      await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "form_workflow_plan_version", aggregateId: plan.id, event: "form_workflow_plan.created", actorId: input.actorId, afterHash: definition.hash, metadata: { release_id: release.id, version_no: plan.version_no } });
      return plan;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },

  get(tenantId: number, id: number) { return prisma.form_workflow_plan_versions.findFirst({ where: { id, tenant_id: tenantId } }).then((value) => value ?? Promise.reject(ApiError.notFound("Form Workflow Plan not found", "FORM_WORKFLOW_PLAN_NOT_FOUND"))); },

  async update(input: { tenantId: number; id: number; actorId: number; expectedLockVersion: number; definition: unknown }) {
    requireEnabled();
    const canonical = canonicalizeJson(input.definition);
    const changed = await prisma.form_workflow_plan_versions.updateMany({ where: { id: input.id, tenant_id: input.tenantId, status: ConfigVersionStatus.DRAFT, lock_version: input.expectedLockVersion }, data: { definition_json: asInputJson(canonical.value), compiled_plan_json: Prisma.DbNull, dependency_manifest_json: {}, plan_hash: null, compiler_version: null, lock_version: { increment: 1 } } });
    if (changed.count !== 1) throw ApiError.conflict("Plan changed or is immutable", "FORM_WORKFLOW_PLAN_LOCK_CONFLICT");
    return this.get(input.tenantId, input.id);
  },

  async compile(input: { tenantId: number; id: number; actorId: number; expectedLockVersion: number }) {
    requireEnabled();
    return prisma.$transaction(async (tx) => {
      const compiled = await compilationInputs(input.tenantId, input.id, tx);
      if (compiled.plan.status !== ConfigVersionStatus.DRAFT || compiled.plan.lock_version !== input.expectedLockVersion) throw ApiError.conflict("Plan changed or is immutable", "FORM_WORKFLOW_PLAN_LOCK_CONFLICT");
      const changed = await tx.form_workflow_plan_versions.updateMany({ where: { id: input.id, tenant_id: input.tenantId, status: ConfigVersionStatus.DRAFT, lock_version: input.expectedLockVersion }, data: { compiled_plan_json: asInputJson(compiled.result.compiledPlan), dependency_manifest_json: asInputJson(compiled.result.dependencyManifest), plan_hash: compiled.result.planHash, compiler_version: compiled.result.compilerVersion, lock_version: { increment: 1 } } });
      if (changed.count !== 1) throw ApiError.conflict("Plan changed during compile", "FORM_WORKFLOW_PLAN_LOCK_CONFLICT");
      await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "form_workflow_plan_version", aggregateId: input.id, event: "form_workflow_plan.compiled", actorId: input.actorId, afterHash: compiled.result.planHash, metadata: { compiler_version: compiled.result.compilerVersion } });
      return tx.form_workflow_plan_versions.findFirstOrThrow({ where: { id: input.id, tenant_id: input.tenantId } });
    });
  },

  async test(input: { tenantId: number; id: number; sampleData: unknown }) {
    requireEnabled();
    const compiled = await compilationInputs(input.tenantId, input.id);
    const actions = (compiled.result.compiledPlan as unknown as { actions: CompiledPlanAction[] }).actions;
    const summary: Array<{ condition_id: string; result: boolean }> = []; const evidence: unknown[] = [];
    const walk = (nodes: CompiledPlanAction[]) => { for (const action of nodes) if (action.kind === "CONDITION") { const evaluated = evaluateCompiledCondition(action.condition, input.sampleData); summary.push({ condition_id: action.id, result: evaluated.result }); evidence.push(...evaluated.evidence); walk(evaluated.result ? action.if_yes : action.if_no); } };
    walk(actions);
    return { result_summary: summary, evidence, resolved_block_ids: resolvePlanActions(actions, input.sampleData).blockIds };
  },
};

export function resolvePlanActions(actions: CompiledPlanAction[], snapshot: unknown) {
  const blockIds: number[] = []; const blockActions: Extract<CompiledPlanAction, { kind: "BLOCK" }>[] = []; const results: Array<{ condition_id: string; result: boolean; selected_branch: "IF_YES" | "IF_NO" }> = []; const evidence: unknown[] = [];
  const visit = (nodes: CompiledPlanAction[]) => { for (const action of nodes) { if (action.kind === "BLOCK") { blockIds.push(action.source_block_id); blockActions.push(action); } else { const evaluated = evaluateCompiledCondition(action.condition, snapshot); const branch = evaluated.result ? "IF_YES" : "IF_NO"; results.push({ condition_id: action.id, result: evaluated.result, selected_branch: branch }); evidence.push(...evaluated.evidence); visit(evaluated.result ? action.if_yes : action.if_no); } } };
  visit(actions);
  if (!blockIds.length || new Set(blockIds).size !== blockIds.length) throw ApiError.badRequest("Resolved plan has no blocks or duplicate blocks", "FORM_WORKFLOW_PLAN_RESOLUTION_INVALID");
  return { blockIds, blockActions, results, evidence };
}
