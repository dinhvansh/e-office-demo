import { prisma } from "../config/prisma";
import { signedArtifactWorker } from "../modules/signRequests/signedArtifact.worker";
import { webhookService } from "../modules/webhooks/webhooks.service";
import { emailService } from "../modules/common/email.service";
import { DeliveryError } from "../modules/outbox/deliveryError";
import { documentValidityReminderService } from "../modules/documents/documentValidityReminder.service";
import { notificationsService } from "../modules/notifications/notifications.service";
import { NotificationType } from "../modules/notifications/notifications.types";
import { signRequestsService } from "../modules/signRequests/signRequests.service";
import { storageService } from "../core/storage/storage.service";
import { env } from "../config/env";
import { documentGenerationWorker } from "../modules/dynamicForms/documentGeneration.worker";
import { integrationSyncService } from "../modules/dynamicForms/integrationSync.service";
import { documentGenerationCleanupService } from "../modules/dynamicForms/documentGenerationCleanup.service";
import { referenceDataService } from "../modules/dynamicForms/referenceData.service";

const MAX_ATTEMPTS = 5;
const STALE_LOCK_MS = 5 * 60 * 1000;

export function retryAt(attemptCount: number): Date {
  const delaySeconds = Math.min(3600, 2 ** Math.min(attemptCount, 12));
  return new Date(Date.now() + delaySeconds * 1000);
}

async function notifyActiveWorkflowApprovers(tenantId: number, workflowInstanceId: number): Promise<void> {
  const tasks = await prisma.workflow_tasks.findMany({
    where: {
      tenant_id: tenantId,
      workflow_instance_id: workflowInstanceId,
      status: "ACTIVE",
    },
    include: { approval_detail: true, participant: true, workflow_instance: { include: { document: true } } },
  });
  await Promise.all(tasks.filter((task) => task.approval_detail && task.participant.user_id).map((task) => notificationsService.createNotification({
    tenantId,
    userId: task.participant.user_id!,
    type: NotificationType.APPROVAL_REQUEST,
    title: "Yêu cầu phê duyệt",
    message: `Bạn có yêu cầu phê duyệt tài liệu “${task.workflow_instance.document.title}”.`,
    link: `/approvals/${task.approval_detail?.id ?? ""}`,
  })));
}

type DispatchableOutboxEvent = {
  id?: string;
  tenant_id: number | null;
  event_type: string;
  payload: unknown;
  created_at?: Date;
};

const webhookContext = (event: DispatchableOutboxEvent) => {
  if (!event.id) throw new DeliveryError("Webhook outbox event requires an id", false);
  return { sourceEventId: event.id, emittedAt: event.created_at ?? new Date() };
};

export async function dispatchOutboxEvent(event: DispatchableOutboxEvent): Promise<void> {
  if (event.event_type === "DOCUMENT_GENERATION_REQUESTED") {
    await documentGenerationWorker.process(event.tenant_id, event.payload as Parameters<typeof documentGenerationWorker.process>[1]);
    return;
  }
  if (event.event_type === "DOCUMENT_GENERATION_CLEANUP_REQUESTED") {
    await documentGenerationCleanupService.process(event.tenant_id, event.payload);
    return;
  }
  if (event.event_type === "REFERENCE_DATA_SYNC_REQUESTED") {
    await referenceDataService.process(event.tenant_id, event.payload as Parameters<typeof referenceDataService.process>[1]);
    return;
  }
  const dynamicWebhookEvents: Record<string, "form.instance_created" | "document.generated" | "document.generation_failed" | "erp.sync_completed" | "erp.sync_failed" | "erp.references_updated"> = {
    FORM_INSTANCE_CREATED: "form.instance_created",
    DOCUMENT_GENERATED: "document.generated",
    DOCUMENT_GENERATION_FAILED: "document.generation_failed",
    ERP_SYNC_COMPLETED: "erp.sync_completed",
    ERP_SYNC_FAILED: "erp.sync_failed",
    ERP_RECONCILIATION_REQUIRED: "erp.sync_failed",
    ERP_REFERENCES_UPDATED: "erp.references_updated",
  };
  const dynamicWebhookEvent = dynamicWebhookEvents[event.event_type];
  if (dynamicWebhookEvent) {
    if (event.tenant_id === null) throw new DeliveryError(`${event.event_type} requires a tenant`, false);
    await webhookService.emit(event.tenant_id, dynamicWebhookEvent, event.payload, webhookContext(event));
    if (event.event_type === "DOCUMENT_GENERATION_FAILED") {
      const payload = event.payload as { owner_id?: number; form_instance_id?: number; error_code?: string };
      if (!payload.owner_id || !payload.form_instance_id) throw new DeliveryError("Generation failure notification payload is invalid", false);
      await notificationsService.createNotification({ tenantId: event.tenant_id, userId: payload.owner_id, type: NotificationType.FORM_GENERATION_FAILED, title: "Tạo tài liệu thất bại", message: `Không thể tạo tài liệu (${payload.error_code ?? "GENERATION_FAILED"}). Bạn có thể kiểm tra và thử lại.`, link: `/requests/drafts/${payload.form_instance_id}` });
    }
    return;
  }
  if (event.event_type === "FORM_REVISION_CREATED") {
    if (event.tenant_id === null) throw new DeliveryError("Form revision notification requires a tenant", false);
    const payload = event.payload as { owner_id?: number; form_instance_id?: number; revision_no?: number };
    if (!payload.owner_id || !payload.form_instance_id) throw new DeliveryError("Form revision notification payload is invalid", false);
    await notificationsService.createNotification({ tenantId: event.tenant_id, userId: payload.owner_id, type: NotificationType.FORM_REVISION_AVAILABLE, title: "Đã tạo bản chỉnh sửa mới", message: `Form revision ${payload.revision_no ?? "mới"} đã sẵn sàng để cập nhật.`, link: `/requests/drafts/${payload.form_instance_id}` });
    return;
  }
  if (event.event_type === "FORM_WORKFLOW_PLAN_RESOLVED") {
    if (event.tenant_id === null) throw new DeliveryError("Form Workflow Plan resolution requires a tenant", false);
    await webhookService.emit(event.tenant_id, "form_workflow_plan.resolved", event.payload, webhookContext(event));
    return;
  }
  if (event.event_type === "DOCUMENT_STORAGE_DELETE_REQUESTED") {
    if (event.tenant_id === null) throw new Error("DOCUMENT_STORAGE_DELETE_REQUESTED requires a tenant");
    const payload = event.payload as { document_id?: number; storage_keys?: unknown };
    if (!payload.document_id || !Array.isArray(payload.storage_keys) || !payload.storage_keys.every((key) => typeof key === "string")) {
      throw new DeliveryError("Invalid document storage deletion event", false);
    }
    for (const key of Array.from(new Set(payload.storage_keys))) {
      await storageService.delete(key);
    }
    return;
  }

  if (event.event_type === "WORKFLOW_POLICY_CLEANUP_REQUESTED" || event.event_type === "WORKFLOW_RUNTIME_CLEANUP_REQUESTED") {
    if (event.tenant_id === null) throw new DeliveryError("Workflow policy cleanup requires a tenant", false);
    const policyCleanup = event.event_type === "WORKFLOW_POLICY_CLEANUP_REQUESTED";
    const payload = event.payload as { tenantId?: number; instanceId?: number; skippedTaskIds?: unknown; taskIds?: unknown };
    const rawTaskIds = policyCleanup ? payload.skippedTaskIds : payload.taskIds;
    if (payload.tenantId !== event.tenant_id || !payload.instanceId || !Array.isArray(rawTaskIds)
      || !rawTaskIds.every((id) => Number.isInteger(id) && Number(id) > 0)) {
      throw new DeliveryError("Invalid workflow policy cleanup event", false);
    }
    const taskIds = [...new Set(rawTaskIds as number[])];
    const storageKeys = await prisma.$transaction(async (tx) => {
      const tasks = await tx.workflow_tasks.findMany({
        where: {
          id: { in: taskIds },
          tenant_id: event.tenant_id!,
          workflow_instance_id: payload.instanceId,
          status: policyCleanup ? "SKIPPED" : { in: ["FAILED", "EXPIRED", "CANCELLED"] },
        },
        select: { id: true },
      });
      if (tasks.length !== taskIds.length) throw new DeliveryError("Cleanup task is missing, foreign, or not skipped", false);
      const sessions = await tx.usb_token_signing_sessions.findMany({
        where: {
          tenant_id: event.tenant_id!,
          workflow_task_id: { in: taskIds },
          status: { in: ["issued", "activated", "uploading", "received", "validating"] },
          result_version_id: null,
        },
        select: { result_storage_key: true },
      });
      await tx.signers.updateMany({
        where: { workflow_task_id: { in: taskIds }, status: { in: ["draft", "pending", "waiting_signing", "otp_sent"] } },
        data: { status: "cancelled", otp: null, otp_expire: null, signing_token: null },
      });
      await tx.document_approvals.updateMany({
        where: { workflow_task_id: { in: taskIds }, action: { in: ["waiting", "pending"] } },
        data: { action: policyCleanup ? "skipped" : "cancelled" },
      });
      await tx.usb_token_signing_sessions.updateMany({
        where: {
          tenant_id: event.tenant_id!,
          workflow_task_id: { in: taskIds },
          status: { in: ["issued", "activated", "uploading", "received", "validating"] },
        },
        data: { status: "cancelled", cancelled_at: new Date(), version: { increment: 1 } },
      });
      return sessions.flatMap((session) => session.result_storage_key ? [session.result_storage_key] : []);
    });
    for (const key of [...new Set(storageKeys)]) await storageService.delete(key);
    return;
  }

  if (event.event_type === "workflow.started" || event.event_type === "workflow.task.completed") {
    if (event.tenant_id === null) throw new Error(`${event.event_type} requires a tenant`);
    const payload = event.payload as { workflowInstanceId?: number; taskId?: number };
    let workflowInstanceId = payload.workflowInstanceId;
    if (payload.taskId) {
      const task = await prisma.workflow_tasks.findFirst({ where: { id: payload.taskId, tenant_id: event.tenant_id }, select: { workflow_instance_id: true } });
      if (!task) throw new Error(`${event.event_type} task does not belong to the event tenant`);
      if (workflowInstanceId && workflowInstanceId !== task.workflow_instance_id) throw new Error(`${event.event_type} task and workflow instance do not match`);
      workflowInstanceId = task.workflow_instance_id;
    }
    if (!workflowInstanceId) throw new Error(`${event.event_type} requires a workflow instance`);
    const workflowInstance = await prisma.workflow_instances.findFirst({ where: { id: workflowInstanceId, tenant_id: event.tenant_id }, select: { id: true } });
    if (!workflowInstance) throw new Error(`${event.event_type} workflow instance does not belong to the event tenant`);
    await notifyActiveWorkflowApprovers(event.tenant_id, workflowInstanceId);
    return;
  }
  if (event.event_type === 'DOCUMENT_VALIDITY_REMINDER') {
    if (event.tenant_id === null) throw new Error('DOCUMENT_VALIDITY_REMINDER requires a tenant');
    const payload = event.payload as { document_id: number; title: string; kind: 'expiring' | 'expired'; remaining_days: number; recipient_ids: number[] };
    const title = payload.kind === 'expired' ? 'Tài liệu đã hết hiệu lực' : 'Tài liệu sắp hết hiệu lực';
    const message = payload.kind === 'expired'
      ? `“${payload.title}” đã hết hiệu lực. Hãy tạo phiên bản mới hoặc gia hạn.`
      : `“${payload.title}” sẽ hết hiệu lực sau ${payload.remaining_days} ngày.`;
    await Promise.all(payload.recipient_ids.map((userId) => notificationsService.createNotification({ tenantId: event.tenant_id!, userId, type: payload.kind === 'expired' ? NotificationType.DOCUMENT_EXPIRED : NotificationType.DOCUMENT_EXPIRING, title, message, link: `/documents/${payload.document_id}` })));
    return;
  }
  if (event.event_type === "SIGNED_ARTIFACT_REQUESTED") {
    await signedArtifactWorker.processSignedArtifactEvent(event);
    return;
  }

  if (event.event_type === "SIGNING_STEP_ACTIVATED") {
    if (event.tenant_id === null) throw new Error("SIGNING_STEP_ACTIVATED requires a tenant");
    const payload = event.payload as { sign_request_id?: number };
    if (!payload.sign_request_id) throw new Error("SIGNING_STEP_ACTIVATED requires a sign request");
    await signRequestsService.dispatchRuntimeActivatedSigners(payload.sign_request_id, event.tenant_id);
    return;
  }

  if (event.event_type === "EMAIL_DELIVERY_REQUESTED") {
    const payload = event.payload as { template?: string; data?: Record<string, unknown> };
    if (!payload.template || !payload.data) throw new DeliveryError("Invalid email delivery event", false);
    await emailService.deliver(payload.template, payload.data);
    return;
  }

  if (event.event_type === "ERP_DOCUMENT_SYNC_REQUESTED" || event.event_type === "ERP_RECONCILIATION_REQUESTED") {
    if (event.tenant_id === null) throw new DeliveryError(`${event.event_type} requires a tenant`, false);
    const payload = event.payload as { sync_record_id?: number };
    if (!payload.sync_record_id) throw new DeliveryError(`${event.event_type} requires a sync record`, false);
    await integrationSyncService.process(event.tenant_id, payload.sync_record_id, event.event_type === "ERP_RECONCILIATION_REQUESTED");
    return;
  }

  if (event.event_type === "WEBHOOK_TEST_REQUESTED") {
    if (event.tenant_id === null) throw new DeliveryError("Webhook test requires a tenant", false);
    const payload = event.payload as { webhook_id?: number; delivery_id?: string; requested_by?: number };
    if (!payload.webhook_id || !payload.delivery_id) throw new DeliveryError("Invalid webhook test event", false);
    await webhookService.emitToWebhook(
      event.tenant_id,
      payload.webhook_id,
      "webhook.test",
      { requested_by: payload.requested_by ?? null },
      { sourceEventId: payload.delivery_id, emittedAt: event.created_at ?? new Date() },
    );
    return;
  }

  if (event.event_type === "SIGN_STARTED" || event.event_type === "SIGN_REQUEST_CREATED") {
    if (event.tenant_id === null) throw new Error(`${event.event_type} requires a tenant`);
    await webhookService.emit(event.tenant_id, "sign.started", event.payload, webhookContext(event));
    return;
  }

  if (event.event_type === "DOCUMENT_CREATED") {
    if (event.tenant_id === null) throw new Error("DOCUMENT_CREATED requires a tenant");
    await webhookService.emit(event.tenant_id, "document.created", event.payload, webhookContext(event));
    return;
  }

  if (event.event_type === "DOCUMENT_DELETED") {
    if (event.tenant_id === null) throw new Error("DOCUMENT_DELETED requires a tenant");
    await webhookService.emit(event.tenant_id, "document.deleted", event.payload, webhookContext(event));
    return;
  }

  if (event.event_type === "DOCUMENT_REJECTED") {
    if (event.tenant_id === null) throw new Error("DOCUMENT_REJECTED requires a tenant");
    await webhookService.emit(event.tenant_id, "document.rejected", event.payload, webhookContext(event));
    return;
  }

  if (event.event_type === "SIGNATURE_SUBMITTED") {
    if (event.tenant_id === null) throw new Error("SIGNATURE_SUBMITTED requires a tenant");
    await webhookService.emit(event.tenant_id, "sign.signature_submitted", event.payload, webhookContext(event));
    return;
  }

  if (event.event_type === "SIGN_COMPLETED") {
    if (event.tenant_id === null) throw new Error("SIGN_COMPLETED requires a tenant");
    await webhookService.emit(event.tenant_id, "sign.completed", event.payload, webhookContext(event));
    return;
  }

  if (event.event_type === "SIGNER_ACTIVATED") {
    if (event.tenant_id === null) throw new Error("SIGNER_ACTIVATED requires a tenant");
    await webhookService.emit(event.tenant_id, "signer.activated", event.payload, webhookContext(event));
    return;
  }

  if (event.event_type === "SIGN_DECLINED") {
    if (event.tenant_id === null) throw new Error("SIGN_DECLINED requires a tenant");
    await webhookService.emit(event.tenant_id, "sign.declined", event.payload, webhookContext(event));
    return;
  }

  if (event.event_type === "APPROVAL_STARTED") {
    if (event.tenant_id === null) throw new Error("APPROVAL_STARTED requires a tenant");
    await webhookService.emit(event.tenant_id, "approval.started", event.payload, webhookContext(event));
    return;
  }

  if (event.event_type === "APPROVAL_COMPLETED") {
    if (event.tenant_id === null) throw new Error("APPROVAL_COMPLETED requires a tenant");
    await webhookService.emit(event.tenant_id, "approval.completed", event.payload, webhookContext(event));
    return;
  }

  if (event.event_type === "APPROVAL_REJECTED") {
    if (event.tenant_id === null) throw new Error("APPROVAL_REJECTED requires a tenant");
    await webhookService.emit(event.tenant_id, "approval.rejected", event.payload, webhookContext(event));
    return;
  }

  if (event.event_type === "WORKFLOW_STEP_ACTIVATED" || event.event_type === "APPROVAL_STEP_ACTIVATED") {
    if (event.tenant_id === null) throw new Error(`${event.event_type} requires a tenant`);
    await webhookService.emit(event.tenant_id, "workflow.step_activated", event.payload, webhookContext(event));
    return;
  }

  if (event.event_type === "WORKFLOW_COMPLETED" || event.event_type === "APPROVAL_WORKFLOW_COMPLETED") {
    if (event.tenant_id === null) throw new Error(`${event.event_type} requires a tenant`);
    await webhookService.emit(event.tenant_id, "workflow.completed", event.payload, webhookContext(event));
    return;
  }

  throw new Error(`Unsupported outbox event type: ${event.event_type}`);
}

export async function processOutboxBatch(limit = 20): Promise<number> {
  // Recovery can race with a slow delivery. Only the current claim may
  // publish an outcome. External deliveries still require idempotency.
  await prisma.outbox_events.updateMany({
    where: { status: "processing", locked_at: { lt: new Date(Date.now() - STALE_LOCK_MS) } },
    data: { status: "pending", locked_at: null },
  });

  let processed = 0;
  for (let index = 0; index < limit; index += 1) {
    const pausedEventTypes = [
      ...(env.DOCX_TEMPLATE_ENABLED === "true" ? [] : ["DOCUMENT_GENERATION_REQUESTED", "DOCUMENT_GENERATION_CLEANUP_REQUESTED"]),
      ...(env.ERP_INTEGRATION_ENABLED === "true" ? [] : ["ERP_DOCUMENT_SYNC_REQUESTED", "ERP_ATTACHMENT_UPLOAD_REQUESTED", "ERP_RECONCILIATION_REQUESTED", "REFERENCE_DATA_SYNC_REQUESTED"]),
    ];
    const event = await prisma.outbox_events.findFirst({
      where: { status: "pending", available_at: { lte: new Date() }, ...(pausedEventTypes.length ? { event_type: { notIn: pausedEventTypes } } : {}) },
      orderBy: { created_at: "asc" },
    });
    if (!event) break;

    const lockedAt = new Date();
    const claim = await prisma.outbox_events.updateMany({
      where: {
        id: event.id, status: "pending", attempt_count: event.attempt_count,
        available_at: { lte: lockedAt },
      },
      data: { status: "processing", locked_at: lockedAt },
    });
    if (claim.count !== 1) continue;

    const owned = {
      id: event.id, status: "processing", locked_at: lockedAt, attempt_count: event.attempt_count,
    };
    try {
      await dispatchOutboxEvent(event);
    } catch (error) {
      const attemptCount = event.attempt_count + 1;
      const permanent = error instanceof DeliveryError && !error.retryable;
      await prisma.outbox_events.updateMany({
        where: owned,
        data: {
          status: permanent || attemptCount >= MAX_ATTEMPTS ? "failed" : "pending",
          attempt_count: attemptCount,
          available_at: retryAt(attemptCount),
          locked_at: null,
          last_error: error instanceof DeliveryError
            ? error.message
            : event.event_type.startsWith("workflow.") && error instanceof Error
              ? error.message.slice(0, 500)
            : event.event_type === "SIGNED_ARTIFACT_REQUESTED"
              ? "Signed artifact generation failed"
              : "Outbox dispatch failed",
        },
      });
      continue;
    }

    // A database failure here is not a failed delivery. Leave recovery to
    // the lease mechanism instead of immediately scheduling another send.
    const completed = await prisma.outbox_events.updateMany({
      where: owned,
      data: { status: "processed", processed_at: new Date(), locked_at: null, last_error: null },
    });
    processed += completed.count;
  }
  return processed;
}

export async function runOutboxWorker(): Promise<void> {
  const pollInterval = Math.max(250, Number(process.env.OUTBOX_POLL_INTERVAL_MS || 2000));
  let stopping = false;
  let nextValidityScanAt = 0;
  let nextIntegrationSweepAt = 0;
  let nextGenerationSweepAt = 0;
  const stop = () => { stopping = true; };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);

  while (!stopping) {
    if (Date.now() >= nextValidityScanAt) {
      await documentValidityReminderService.enqueueDueReminders();
      nextValidityScanAt = Date.now() + 6 * 60 * 60 * 1000;
    }
    if (Date.now() >= nextIntegrationSweepAt) {
      await integrationSyncService.enqueueDueReconciliation();
      nextIntegrationSweepAt = Date.now() + 5 * 60 * 1000;
    }
    if (Date.now() >= nextGenerationSweepAt && env.DOCX_TEMPLATE_ENABLED === "true") {
      await documentGenerationCleanupService.enqueueDueReconciliation();
      nextGenerationSweepAt = Date.now() + 5 * 60 * 1000;
    }
    const processed = await processOutboxBatch();
    if (processed === 0) await new Promise((resolve) => setTimeout(resolve, pollInterval));
  }
}

if (require.main === module) {
  runOutboxWorker()
    .catch((error) => {
      console.error("Outbox worker stopped unexpectedly", error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
