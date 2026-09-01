export const WEBHOOK_EVENTS = [
  "*",
  "webhook.test",
  "sign.started",
  "sign.signature_submitted",
  "sign.completed",
  "signer.activated",
  "document.created",
  "document.deleted",
  "document.rejected",
  "approval.started",
  "approval.completed",
  "approval.rejected",
  "sign.declined",
  "workflow.step_activated",
  "workflow.completed",
  "form_workflow_plan.resolved",
  "form.instance_created",
  "document.generated",
  "document.generation_failed",
  "erp.sync_completed",
  "erp.sync_failed",
  "erp.references_updated",
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

const webhookEventSet = new Set<string>(WEBHOOK_EVENTS);

export function isWebhookEvent(value: string): value is WebhookEvent {
  return webhookEventSet.has(value);
}
