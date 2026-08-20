import { WorkflowStepType } from "@prisma/client";
import { workflowRuntimeService } from "./workflowRuntime.service";

type HandlerContext = { taskId: number; tenantId: number; completionKey: string };

async function bindSignRequest(taskId: number, tenantId: number, signRequestId: number, expected: WorkflowStepType) {
  return workflowRuntimeService.bindTaskSignRequest(taskId, tenantId, signRequestId, expected);
}

export class ApprovalTaskHandler {
  complete(context: HandlerContext) { return workflowRuntimeService.completeTypedTask(context.taskId, context.tenantId, context.completionKey, WorkflowStepType.APPROVAL); }
  reject(taskId: number, tenantId: number, reason: string) { return workflowRuntimeService.rejectTask(taskId, tenantId, reason); }
}

export class InternalElectronicSignTaskHandler {
  async bindSignRequest(taskId: number, tenantId: number, signRequestId: number) {
    return bindSignRequest(taskId, tenantId, signRequestId, WorkflowStepType.INTERNAL_ELECTRONIC_SIGN);
  }
  complete(context: HandlerContext) { return workflowRuntimeService.completeTypedTask(context.taskId, context.tenantId, context.completionKey, WorkflowStepType.INTERNAL_ELECTRONIC_SIGN); }
  reject(taskId: number, tenantId: number, reason: string) { return workflowRuntimeService.rejectTask(taskId, tenantId, reason); }
}

export class UsbTokenTaskHandler {
  async bindSignRequest(taskId: number, tenantId: number, signRequestId: number) {
    return bindSignRequest(taskId, tenantId, signRequestId, WorkflowStepType.USB_TOKEN_SIGN);
  }
  complete(context: HandlerContext) { return workflowRuntimeService.completeTypedTask(context.taskId, context.tenantId, context.completionKey, WorkflowStepType.USB_TOKEN_SIGN); }
  reject(taskId: number, tenantId: number, reason: string) { return workflowRuntimeService.rejectTask(taskId, tenantId, reason); }
}

export class ExternalSignTaskHandler {
  async bindSignRequest(taskId: number, tenantId: number, signRequestId: number) {
    return bindSignRequest(taskId, tenantId, signRequestId, WorkflowStepType.EXTERNAL_SIGN);
  }
  complete(context: HandlerContext) { return workflowRuntimeService.completeTypedTask(context.taskId, context.tenantId, context.completionKey, WorkflowStepType.EXTERNAL_SIGN); }
  reject(taskId: number, tenantId: number, reason: string) { return workflowRuntimeService.rejectTask(taskId, tenantId, reason); }
}

export const workflowTaskHandlers = {
  approval: new ApprovalTaskHandler(),
  internalElectronicSign: new InternalElectronicSignTaskHandler(),
  usbToken: new UsbTokenTaskHandler(),
  externalSign: new ExternalSignTaskHandler(),
};
