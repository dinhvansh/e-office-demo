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

export class ApprovalTaskHandler {
  complete(context: HandlerContext) { return workflowRuntimeService.completeTask(context.taskId, context.tenantId, context.completionKey); }
  reject(taskId: number, tenantId: number, reason: string) { return workflowRuntimeService.rejectTask(taskId, tenantId, reason); }
}

export class InternalElectronicSignTaskHandler {
  async bindSignRequest(taskId: number, tenantId: number, signRequestId: number) {
    const task = await assertType(taskId, tenantId, WorkflowStepType.INTERNAL_ELECTRONIC_SIGN);
    const request = await prisma.sign_requests.updateMany({ where: { id: signRequestId, tenant_id: tenantId, workflow_task_id: null }, data: { workflow_task_id: task.id } });
    if (request.count !== 1) throw ApiError.conflict("Sign request is already bound to another workflow task", "SIGN_REQUEST_TASK_ALREADY_BOUND");
    return prisma.sign_requests.findUniqueOrThrow({ where: { id: signRequestId } });
  }
  async complete(context: HandlerContext) { await assertType(context.taskId, context.tenantId, WorkflowStepType.INTERNAL_ELECTRONIC_SIGN); return workflowRuntimeService.completeTask(context.taskId, context.tenantId, context.completionKey); }
  reject(taskId: number, tenantId: number, reason: string) { return workflowRuntimeService.rejectTask(taskId, tenantId, reason); }
}

export class UsbTokenTaskHandler {
  async bindSignRequest(taskId: number, tenantId: number, signRequestId: number) {
    const task = await assertType(taskId, tenantId, WorkflowStepType.USB_TOKEN_SIGN);
    const request = await prisma.sign_requests.updateMany({ where: { id: signRequestId, tenant_id: tenantId, workflow_task_id: null }, data: { workflow_task_id: task.id } });
    if (request.count !== 1) throw ApiError.conflict("Sign request is already bound to another workflow task", "SIGN_REQUEST_TASK_ALREADY_BOUND");
    return prisma.sign_requests.findUniqueOrThrow({ where: { id: signRequestId } });
  }
  async complete(context: HandlerContext) { await assertType(context.taskId, context.tenantId, WorkflowStepType.USB_TOKEN_SIGN); return workflowRuntimeService.completeTask(context.taskId, context.tenantId, context.completionKey); }
  reject(taskId: number, tenantId: number, reason: string) { return workflowRuntimeService.rejectTask(taskId, tenantId, reason); }
}

export class ExternalSignTaskHandler {
  async bindSignRequest(taskId: number, tenantId: number, signRequestId: number) {
    const task = await assertType(taskId, tenantId, WorkflowStepType.EXTERNAL_SIGN);
    const request = await prisma.sign_requests.updateMany({ where: { id: signRequestId, tenant_id: tenantId, workflow_task_id: null }, data: { workflow_task_id: task.id } });
    if (request.count !== 1) throw ApiError.conflict("Sign request is already bound to another workflow task", "SIGN_REQUEST_TASK_ALREADY_BOUND");
    return prisma.sign_requests.findUniqueOrThrow({ where: { id: signRequestId } });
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
