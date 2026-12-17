import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { documentWorkflowOrchestratorService } from "../documents/documentWorkflowOrchestrator.service";
import { dynamicFormAuditService } from "./dynamicFormAudit.service";

type Assignment = { assignment_type: "USER" | "DEPARTMENT" | "POSITION"; user_id?: number; department_id?: number; position_id?: number };
type Policy = { allowed_assignment_types: string[]; allowed_department_ids: number[]; allowed_role_codes: string[]; allow_self: boolean; minimum_assignees: number; maximum_assignees: number };
const roleCode = (name: string) => name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");

export function validateAssignmentTargets(assignments: Assignment[]) {
  const seen = new Set<string>();
  for (const item of assignments) {
    const id = item.assignment_type === "USER" ? item.user_id : item.assignment_type === "DEPARTMENT" ? item.department_id : item.position_id;
    const key = `${item.assignment_type}:${id}`;
    if (!Number.isSafeInteger(id) || id! < 1 || [item.user_id, item.department_id, item.position_id].filter(value => value != null).length !== 1 || seen.has(key)) {
      throw ApiError.badRequest("Select exactly one distinct target per assignment", "PRE_SUBMIT_ASSIGNMENT_INVALID");
    }
    seen.add(key);
  }
}

export const preSubmitAssignmentService = {
  async get(tenantId: number, signRequestId: number, actorId: number) {
    const signRequest = await prisma.sign_requests.findFirst({
      where: { id: signRequestId, tenant_id: tenantId, status: "draft" },
      include: { document: { include: { form_instance: true } } },
    });
    if (!signRequest?.document.form_instance || signRequest.document.owner_id !== actorId) {
      throw ApiError.forbidden("Only the Form owner can view pre-submit assignments", "PRE_SUBMIT_ASSIGNMENT_DENIED");
    }
    const resolution = await prisma.form_workflow_plan_resolutions.findUnique({
      where: { tenant_id_form_instance_id: { tenant_id: tenantId, form_instance_id: signRequest.document.form_instance.id } },
    });
    if (!resolution) throw ApiError.notFound("Resolved Form Workflow Plan not found", "FORM_WORKFLOW_PLAN_RESOLUTION_NOT_FOUND");
    const workflow = await prisma.workflows.findFirst({
      where: { id: resolution.resolved_workflow_id, tenant_id: tenantId },
      include: {
        blocks: { orderBy: { block_order: "asc" } },
        steps: { orderBy: { step_order: "asc" }, include: { assignments: true } },
      },
    });
    if (!workflow) throw ApiError.notFound("Resolved Workflow not found", "FORM_WORKFLOW_PLAN_RESOLUTION_NOT_FOUND");
    return {
      sign_request_id: signRequest.id,
      workflow_id: workflow.id,
      workflow_name: workflow.name,
      steps: workflow.steps.map((step) => ({
        id: step.id,
        block_id: step.workflow_block_id,
        step_order: step.step_order,
        step_name: step.step_name,
        step_type: step.step_type,
        assignment_policy: (step.conditions as Record<string, unknown> | null)?._form_assignment_policy ?? null,
        assignments: step.assignments.map((assignment) => ({
          assignment_type: assignment.assignment_type,
          user_id: assignment.user_id,
          department_id: assignment.department_id,
          position_id: assignment.position_id,
        })),
      })),
    };
  },

  async update(input: { tenantId: number; signRequestId: number; actorId: number; assignments: Array<{ workflow_step_id: number; assignments: Assignment[] }> }) {
    return prisma.$transaction(async (tx) => {
      const signRequest = await tx.sign_requests.findFirst({ where: { id: input.signRequestId, tenant_id: input.tenantId, status: "draft" }, include: { document: { include: { form_instance: true } } } });
      if (!signRequest?.document.form_instance || signRequest.document.owner_id !== input.actorId) throw ApiError.forbidden("Only the Form owner can set pre-submit assignments", "PRE_SUBMIT_ASSIGNMENT_DENIED");
      const resolution = await tx.form_workflow_plan_resolutions.findUnique({ where: { tenant_id_form_instance_id: { tenant_id: input.tenantId, form_instance_id: signRequest.document.form_instance.id } } });
      if (!resolution) throw ApiError.notFound("Resolved Form Workflow Plan not found", "FORM_WORKFLOW_PLAN_RESOLUTION_NOT_FOUND");
      const requestedIds = input.assignments.map((item) => item.workflow_step_id);
      if (new Set(requestedIds).size !== requestedIds.length) throw ApiError.badRequest("Duplicate Workflow Step assignment update", "PRE_SUBMIT_ASSIGNMENT_INVALID");
      const steps = await tx.workflow_steps.findMany({ where: { id: { in: requestedIds }, tenant_id: input.tenantId, workflow_id: resolution.resolved_workflow_id } });
      if (steps.length !== requestedIds.length) throw ApiError.badRequest("Assignment update contains a foreign or unresolved Step", "PRE_SUBMIT_ASSIGNMENT_INVALID");
      for (const requested of input.assignments) {
        const step = steps.find((item) => item.id === requested.workflow_step_id)!;
        const conditions = step.conditions as Record<string, unknown> | null;
        const policy = conditions?._form_assignment_policy as Policy | undefined;
        if (!policy) throw ApiError.badRequest("Locked Workflow Steps cannot be reassigned", "PRE_SUBMIT_ASSIGNMENT_LOCKED");
        if (requested.assignments.length < policy.minimum_assignees || requested.assignments.length > policy.maximum_assignees) throw ApiError.badRequest("Assignment count violates the pinned policy", "PRE_SUBMIT_ASSIGNMENT_COUNT_INVALID");
        validateAssignmentTargets(requested.assignments);
        const users = requested.assignments.flatMap((item) => item.assignment_type === "USER" && item.user_id ? [item.user_id] : []);
        const userRows = users.length ? await tx.users.findMany({ where: { id: { in: users }, tenant_id: input.tenantId, status: "active" }, select: { id: true, department_id: true, user_roles: { where: { role: { tenant_id: input.tenantId } }, select: { role: { select: { name: true } } } } } }) : [];
        if (new Set(users).size !== users.length || userRows.length !== users.length) throw ApiError.badRequest("Every selected User must be unique, active and tenant-scoped", "PRE_SUBMIT_ASSIGNMENT_USER_INVALID");
        for (const assignment of requested.assignments) {
          if (!policy.allowed_assignment_types.includes(assignment.assignment_type)) throw ApiError.badRequest("Assignment type is outside the pinned policy", "PRE_SUBMIT_ASSIGNMENT_TYPE_INVALID");
          if (assignment.assignment_type === "USER") {
            const user = userRows.find((item) => item.id === assignment.user_id)!;
            if (!policy.allow_self && user.id === input.actorId) throw ApiError.badRequest("Self assignment is not allowed", "PRE_SUBMIT_ASSIGNMENT_SELF_DENIED");
            if (policy.allowed_department_ids.length && (!user.department_id || !policy.allowed_department_ids.includes(user.department_id))) throw ApiError.badRequest("User department is outside the pinned policy", "PRE_SUBMIT_ASSIGNMENT_DEPARTMENT_DENIED");
            const codes = user.user_roles.map((item) => roleCode(item.role.name));
            if (policy.allowed_role_codes.length && !codes.some((code) => policy.allowed_role_codes.includes(code))) throw ApiError.badRequest("User role is outside the pinned policy", "PRE_SUBMIT_ASSIGNMENT_ROLE_DENIED");
          } else if (assignment.assignment_type === "DEPARTMENT") {
            if (!assignment.department_id || (policy.allowed_department_ids.length && !policy.allowed_department_ids.includes(assignment.department_id)) || !(await tx.departments.findFirst({ where: { id: assignment.department_id, tenant_id: input.tenantId } }))) throw ApiError.badRequest("Department is outside the pinned policy", "PRE_SUBMIT_ASSIGNMENT_DEPARTMENT_DENIED");
          } else if (!assignment.position_id || !(await tx.positions.findFirst({ where: { id: assignment.position_id, tenant_id: input.tenantId } }))) throw ApiError.badRequest("Position is outside the tenant", "PRE_SUBMIT_ASSIGNMENT_POSITION_DENIED");
        }
        await tx.workflow_step_assignments.deleteMany({ where: { workflow_step_id: step.id, tenant_id: input.tenantId } });
        await tx.workflow_step_assignments.createMany({ data: requested.assignments.map((item) => ({ tenant_id: input.tenantId, workflow_step_id: step.id, assignment_type: item.assignment_type, user_id: item.user_id ?? null, department_id: item.department_id ?? null, position_id: item.position_id ?? null })) });
        await tx.workflow_steps.update({ where: { id: step.id, tenant_id: input.tenantId, workflow_id: resolution.resolved_workflow_id }, data: { conditions: { ...(conditions ?? {}), _form_assignment_policy: policy, _form_assignment_selected_by: input.actorId, _form_assignment_selected_at: new Date().toISOString() } as Prisma.InputJsonValue } });
      }
      await documentWorkflowOrchestratorService.refreshDraftWorkflowSignersWithClient(signRequest.id, resolution.resolved_workflow_id, input.tenantId, input.actorId, tx);
      await dynamicFormAuditService.record(tx, { tenantId: input.tenantId, aggregateType: "form_workflow_plan_resolution", aggregateId: resolution.id, event: "form_workflow_plan.pre_submit_assignments_updated", actorId: input.actorId, metadata: { sign_request_id: signRequest.id, step_ids: requestedIds } });
      return tx.workflows.findFirst({ where: { id: resolution.resolved_workflow_id, tenant_id: input.tenantId }, include: { steps: { orderBy: { step_order: "asc" }, include: { assignments: true } } } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },
};
