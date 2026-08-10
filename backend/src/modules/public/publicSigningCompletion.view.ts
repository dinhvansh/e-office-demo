import { WorkflowInstanceStatus, WorkflowTaskStatus } from "@prisma/client";
import { prisma } from "../../config/prisma";

export type PublicSigningCompletionView = {
  workflow_complete: boolean;
  artifact_ready: boolean;
  artifact_status: "waiting_workflow" | "generating" | "ready";
  next_step: null | {
    order: number;
    name: string;
    step_type: string;
    actors: Array<{ name: string; role: string | null }>;
  };
};

export async function getPublicSigningCompletionView(input: {
  workflowTaskId: number | null;
  tenantId: number;
  signRequestStatus: string | null;
  documentStatus: string | null;
  signedFilePath: string | null;
}): Promise<PublicSigningCompletionView> {
  let workflowComplete = ["generating_artifact", "completed"].includes(input.signRequestStatus || "")
    || ["generating_artifact", "completed"].includes(input.documentStatus || "");
  let nextStep: PublicSigningCompletionView["next_step"] = null;

  if (input.workflowTaskId) {
    const sourceTask = await prisma.workflow_tasks.findFirst({
      where: { id: input.workflowTaskId, tenant_id: input.tenantId },
      select: { workflow_instance_id: true, workflow_instance: { select: { runtime_status: true } } },
    });
    workflowComplete = sourceTask?.workflow_instance.runtime_status === WorkflowInstanceStatus.COMPLETED;
    if (sourceTask && !workflowComplete) {
      const activeTasks = await prisma.workflow_tasks.findMany({
        where: {
          tenant_id: input.tenantId,
          workflow_instance_id: sourceTask.workflow_instance_id,
          status: WorkflowTaskStatus.ACTIVE,
        },
        orderBy: [{ workflow_instance_step: { step_order: "asc" } }, { id: "asc" }],
        select: {
          workflow_instance_step: { select: { step_order: true, name: true, step_type: true } },
          participant: {
            select: {
              role_label: true,
              external_name: true,
              user: { select: { full_name: true, email: true } },
            },
          },
        },
      });
      const first = activeTasks[0];
      if (first) {
        const sameStep = activeTasks.filter((task) => task.workflow_instance_step.step_order === first.workflow_instance_step.step_order);
        nextStep = {
          order: first.workflow_instance_step.step_order,
          name: first.workflow_instance_step.name,
          step_type: first.workflow_instance_step.step_type,
          actors: sameStep.map((task) => ({
            name: task.participant.user?.full_name || task.participant.user?.email || task.participant.external_name || "Người xử lý",
            role: task.participant.role_label,
          })),
        };
      }
    }
  }

  const artifactReady = workflowComplete && Boolean(input.signedFilePath);
  return {
    workflow_complete: workflowComplete,
    artifact_ready: artifactReady,
    artifact_status: artifactReady ? "ready" : workflowComplete ? "generating" : "waiting_workflow",
    next_step: nextStep,
  };
}
