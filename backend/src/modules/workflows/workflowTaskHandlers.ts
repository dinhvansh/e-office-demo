import { WorkflowStepType } from "@prisma/client";
import { ApiError } from "../../core/errors/api-error";
import { prisma } from "../../config/prisma";
import { workflowRuntimeService } from "./workflowRuntime.service";

type HandlerContext = { taskId: number; tenantId: number; completionKey: string };

async function assertType(taskId: number, tenantId: number, expected: WorkflowStepType) {
  const task = await prisma.workflow_tasks.findFirst({ where: { id: taskId, tenant_id: tenantId }, include: { workflow_instance_step: true } });
  if (!task) throw ApiError.notFound("Workflow task not found", "WORKFLOW_TASK_NOT_FOUND");
  if (task.workflow_instance_step.step_type !== expected) throw ApiError.conflict("Workflow task handler does not match step type", "WORKFLOW_STEP_TYPE_MISMATCH");
  return task;
}

async function bindSignRequest(taskId: number, tenantId: number, signRequestId: number, expected: WorkflowStepType) {
  const task = await assertType(taskId, tenantId, expected);
  const request = await prisma.sign_requests.findFirst({ where: { id: signRequestId, tenant_id: tenantId }, select: { id: true } });
  if (!request) throw ApiError.notFound("Sign request not found", "SIGN_REQUEST_NOT_FOUND");
  if (task.sign_request_id === signRequestId) return task;
  const changed = await prisma.workflow_tasks.updateMany({ where: { id: taskId, tenant_id: tenantId, sign_request_id: null }, data: { sign_request_id: signRequestId } });
  if (changed.count !== 1) throw ApiError.conflict("Workflow task is already bound to another sign request", "SIGN_REQUEST_TASK_ALREADY_BOUND");
  return prisma.workflow_tasks.findUniqueOrThrow({ where: { id: taskId } });
}

export class ApprovalTaskHandler {
  complete(context: HandlerContext) { return workflowRuntimeService.completeTask(context.taskId, context.tenantId, context.completionKey); }
  reject(taskId: number, tenantId: number, reason: string) { return workflowRuntimeService.rejectTask(taskId, tenantId, reason); }
}

export class InternalElectronicSignTaskHandler {
  async bindSignRequest(taskId: number, tenantId: number, signRequestId: number) {
    return bindSignRequest(taskId, tenantId, signRequestId, WorkflowStepType.INTERNAL_ELECTRONIC_SIGN);
  }
  async complete(context: HandlerContext) { await assertType(context.taskId, context.tenantId, WorkflowStepType.INTERNAL_ELECTRONIC_SIGN); return workflowRuntimeService.completeTask(context.taskId, context.tenantId, context.completionKey); }
  reject(taskId: number, tenantId: number, reason: string) { return workflowRuntimeService.rejectTask(taskId, tenantId, reason); }
}

export class UsbTokenTaskHandler {
  async bindSignRequest(taskId: number, tenantId: number, signRequestId: number) {
    return bindSignRequest(taskId, tenantId, signRequestId, WorkflowStepType.USB_TOKEN_SIGN);
  }
  async complete(context: HandlerContext) { await assertType(context.taskId, context.tenantId, WorkflowStepType.USB_TOKEN_SIGN); return workflowRuntimeService.completeTask(context.taskId, context.tenantId, context.completionKey); }
  reject(taskId: number, tenantId: number, reason: string) { return workflowRuntimeService.rejectTask(taskId, tenantId, reason); }
}

export class ExternalSignTaskHandler {
  async bindSignRequest(taskId: number, tenantId: number, signRequestId: number) {
    return bindSignRequest(taskId, tenantId, signRequestId, WorkflowStepType.EXTERNAL_SIGN);
  }
  async complete(context: HandlerContext) { await assertType(context.taskId, context.tenantId, WorkflowStepType.EXTERNAL_SIGN); return workflowRuntimeService.completeTask(context.taskId, context.tenantId, context.completionKey); }
  reject(taskId: number, tenantId: number, reason: string) { return workflowRuntimeService.rejectTask(taskId, tenantId, reason); }
}

export const workflowTaskHandlers = {
  approval: new ApprovalTaskHandler(),
  internalElectronicSign: new InternalElectronicSignTaskHandler(),
  usbToken: new UsbTokenTaskHandler(),
  externalSign: new ExternalSignTaskHandler(),
};
