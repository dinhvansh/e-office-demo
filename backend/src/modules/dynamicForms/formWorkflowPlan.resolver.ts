import { Prisma, WorkflowCompletionMode } from "@prisma/client";
import type { DbClient } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { asInputJson, canonicalizeJson } from "./canonicalJson";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";
import type { CompiledPlanAction } from "./formWorkflowPlan.compiler";
import { resolvePlanActions } from "./formWorkflowPlan.service";
import { env } from "../../config/env";

const ENGINE_VERSION = "form-workflow-resolver-v1";

export async function resolveFormWorkflowPlan(input: { db: DbClient; tenantId: number; formInstanceId: number; documentId: number; actorId: number; idempotencyKey: string }) {
  const existing = await input.db.form_workflow_plan_resolutions.findUnique({ where: { tenant_id_form_instance_id: { tenant_id: input.tenantId, form_instance_id: input.formInstanceId } } });
  if (existing) return existing;
  const instance = await input.db.form_instances.findFirst({ where: { id: input.formInstanceId, tenant_id: input.tenantId } });
  if (!instance?.form_workflow_plan_version_id) return null;
  if (env.FORM_WORKFLOW_CONDITIONS_ENABLED !== "true") throw ApiError.conflict("New Form Workflow Plan resolutions are disabled", "FORM_WORKFLOW_PLAN_DISABLED");
  const plan = await input.db.form_workflow_plan_versions.findFirst({ where: { id: instance.form_workflow_plan_version_id, tenant_id: input.tenantId, status: "PUBLISHED" } });
  if (!plan?.compiled_plan_json || !plan.plan_hash || !plan.compiler_version || plan.form_schema_version_id !== instance.form_schema_version_id) throw ApiError.conflict("Pinned Form Workflow Plan is not published or does not match the Form snapshot", "FORM_WORKFLOW_PLAN_NOT_READY");
  const compiled = plan.compiled_plan_json as unknown as { schema: string; actions: CompiledPlanAction[] };
  if (compiled.schema !== "form-workflow-plan/v1" || !Array.isArray(compiled.actions)) throw ApiError.conflict("Pinned Form Workflow Plan is invalid", "FORM_WORKFLOW_PLAN_NOT_READY");
  const resolution = resolvePlanActions(compiled.actions, instance.canonical_data_json);
  const base = await input.db.workflows.findFirst({
    where: { id: plan.base_workflow_id, tenant_id: input.tenantId, document_type_id: instance.document_type_id },
    include: { blocks: { where: { id: { in: resolution.blockIds } }, include: { steps: { include: { assignments: true } } } } },
  });
  if (!base || base.blocks.length !== resolution.blockIds.length) throw ApiError.conflict("Base Workflow changed after Plan publish", "FORM_WORKFLOW_BASE_CHANGED");
  const blockById = new Map(base.blocks.map((block) => [block.id, block]));
  const resolvedManifest = resolution.blockIds.map((id, index) => {
    const block = blockById.get(id)!;
    return { source_block_id: id, order: index + 1, completion_mode: block.completion_mode, minimum_required: block.minimum_required, steps: [...block.steps].sort((a, b) => a.order_in_block - b.order_in_block).map((step) => ({ source_step_id: step.id, type: step.step_type, completion_mode: step.completion_mode, minimum_required: step.minimum_required, assignments: step.assignments.map((assignment) => ({ type: assignment.assignment_type, user_id: assignment.user_id, department_id: assignment.department_id, position_id: assignment.position_id, role_label: assignment.role_label, quantity: assignment.quantity })) })) };
  });
  const resolved = canonicalizeJson({ schema: "resolved-form-workflow/v1", plan_hash: plan.plan_hash, data_hash: instance.data_hash, blocks: resolvedManifest });
  const workflow = await input.db.workflows.create({ data: { tenant_id: input.tenantId, name: `Form ${instance.id} resolved ${plan.plan_hash.slice(0, 10)}`, description: base.description, document_type_id: instance.document_type_id, is_template: false, created_for_doc: input.documentId, based_on_template: base.id, is_active: true, approval_mode: base.approval_mode, created_by: input.actorId } });
  let stepOrder = 1;
  for (const [index, sourceBlockId] of resolution.blockIds.entries()) {
    const sourceBlock = blockById.get(sourceBlockId)!;
    const blockAction = resolution.blockActions[index];
    const block = await input.db.workflow_blocks.create({ data: { tenant_id: input.tenantId, workflow_id: workflow.id, block_order: index + 1, name: sourceBlock.name, completion_mode: sourceBlock.completion_mode, minimum_required: sourceBlock.minimum_required } });
    for (const sourceStep of [...sourceBlock.steps].sort((a, b) => a.order_in_block - b.order_in_block)) {
      const sourceConditions = sourceStep.conditions && typeof sourceStep.conditions === "object" && !Array.isArray(sourceStep.conditions) ? sourceStep.conditions as Record<string, unknown> : {};
      const assignmentPolicy = blockAction.assignment_mode === "SELECT_BEFORE_SUBMIT" && blockAction.assignment_policy && typeof blockAction.assignment_policy === "object"
        ? (blockAction.assignment_policy as { steps?: Record<string, unknown> }).steps?.[String(sourceStep.id)] : undefined;
      const stepConditions = assignmentPolicy ? { ...sourceConditions, _form_assignment_policy: assignmentPolicy, _form_source_step_id: sourceStep.id } : sourceConditions;
      const step = await input.db.workflow_steps.create({ data: { tenant_id: input.tenantId, workflow_id: workflow.id, workflow_block_id: block.id, step_order: stepOrder++, order_in_block: sourceStep.order_in_block, step_name: sourceStep.step_name, description: sourceStep.description, due_in_days: sourceStep.due_in_days, is_required: sourceStep.is_required, conditions: stepConditions as Prisma.InputJsonValue, completion_mode: sourceStep.completion_mode, minimum_required: sourceStep.minimum_required, step_type: sourceStep.step_type } });
      if (sourceStep.assignments.length) await input.db.workflow_step_assignments.createMany({ data: sourceStep.assignments.map((assignment) => ({ tenant_id: input.tenantId, workflow_step_id: step.id, assignment_type: assignment.assignment_type, user_id: assignment.user_id, department_id: assignment.department_id, position_id: assignment.position_id, role_label: assignment.role_label, quantity: assignment.quantity })) });
      if (step.completion_mode === WorkflowCompletionMode.MINIMUM_N && (!step.minimum_required || step.minimum_required > sourceStep.assignments.length)) throw ApiError.conflict("Resolved Step completion policy is impossible", "FORM_WORKFLOW_PLAN_RESOLUTION_INVALID");
    }
  }
  const created = await input.db.form_workflow_plan_resolutions.create({ data: { tenant_id: input.tenantId, form_instance_id: instance.id, plan_version_id: plan.id, base_workflow_id: base.id, resolved_workflow_id: workflow.id, canonical_data_hash: instance.data_hash, plan_hash: plan.plan_hash, resolved_plan_hash: resolved.hash, result_summary_json: asInputJson(canonicalizeJson(resolution.results).value), evidence_json: asInputJson(canonicalizeJson(resolution.evidence).value), engine_version: ENGINE_VERSION, idempotency_key: input.idempotencyKey } });
  await dynamicFormAuditService.record(input.db, { tenantId: input.tenantId, aggregateType: "form_workflow_plan_resolution", aggregateId: created.id, event: "form_workflow_plan.resolved", actorId: input.actorId, beforeHash: plan.plan_hash, afterHash: resolved.hash, metadata: { form_instance_id: instance.id, resolved_workflow_id: workflow.id } });
  await input.db.outbox_events.create({ data: { tenant_id: input.tenantId, aggregate_type: "form_workflow_plan_resolution", aggregate_id: String(created.id), event_type: "FORM_WORKFLOW_PLAN_RESOLVED", payload: { form_instance_id: instance.id, document_id: input.documentId, resolved_workflow_id: workflow.id, plan_hash: plan.plan_hash, canonical_data_hash: instance.data_hash }, deduplication_key: `form-workflow-plan-resolved:${input.tenantId}:${instance.id}` } });
  return created;
}
