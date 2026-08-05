/* eslint-disable no-console */
const { PrismaClient, WorkflowStepType } = require("@prisma/client");

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

function resolve(step) {
  if (step.step_type) return { status: "RESOLVED", stepType: step.step_type, source: "explicit" };
  const role = step.participant_role?.trim().toLowerCase() || null;
  const method = step.signature_method?.trim().toLowerCase() || null;
  if (!role || role === "approver") return { status: "RESOLVED", stepType: WorkflowStepType.APPROVAL, source: "legacy" };
  if (role === "signer" && method === "electronic") {
    return { status: "RESOLVED", stepType: WorkflowStepType.INTERNAL_ELECTRONIC_SIGN, source: "legacy" };
  }
  if (role === "signer" && method === "usb_token") {
    return { status: "RESOLVED", stepType: WorkflowStepType.USB_TOKEN_SIGN, source: "legacy" };
  }
  if (["external", "external_signer", "external_placeholder"].includes(role)) {
    return { status: "RESOLVED", stepType: WorkflowStepType.EXTERNAL_SIGN, source: "legacy" };
  }
  return { status: "UNRESOLVED", reason: role === "signer" ? "signer_missing_or_unknown_signature_method" : `unknown_participant_role:${role}` };
}

async function main() {
  const steps = await prisma.workflow_steps.findMany({
    where: { step_type: null },
    select: {
      id: true,
      workflow_id: true,
      step_order: true,
      step_name: true,
      participant_role: true,
      signature_method: true,
    },
    orderBy: [{ workflow_id: "asc" }, { step_order: "asc" }],
  });
  const resolved = [];
  const unresolved = [];
  for (const step of steps) {
    const result = resolve(step);
    if (result.status === "RESOLVED") resolved.push({ ...step, ...result });
    else unresolved.push({ ...step, ...result });
  }

  if (apply && resolved.length > 0) {
    await prisma.$transaction(
      resolved.map((step) => prisma.workflow_steps.update({
        where: { id: step.id },
        data: { step_type: step.stepType },
      })),
    );
  }

  const report = {
    mode: apply ? "apply" : "dry-run",
    scanned: steps.length,
    resolved: resolved.length,
    unresolved: unresolved.length,
    updated: apply ? resolved.length : 0,
    unresolvedRows: unresolved.map((step) => ({
      id: step.id,
      workflowId: step.workflow_id,
      stepOrder: step.step_order,
      stepName: step.step_name,
      reason: step.reason,
    })),
  };
  console.log(JSON.stringify(report, null, 2));
  if (unresolved.length > 0) process.exitCode = 2;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Workflow step backfill failed");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
