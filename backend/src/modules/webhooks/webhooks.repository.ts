import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";

const safeCode = (code?: string | null) => !code ? null :
  /^(?:HTTP_[1-5][0-9]{2}|RESPONSE_TOO_LARGE|ERR_INVALID_IP_ADDRESS|NETWORK_ERROR|WEBHOOK_URL_(?:INVALID|PROTOCOL_BLOCKED|CREDENTIALS_BLOCKED|NETWORK_BLOCKED))$/.test(code)
    ? code : "NETWORK_ERROR";

export interface CreateWebhookDto {
  tenant_id: number;
  name: string;
  url: string;
  events: string[];
  secret?: string;
  active?: boolean;
}

export interface UpdateWebhookDto {
  name?: string;
  url?: string;
  events?: string[];
  secret?: string | null;
  active?: boolean;
}

export type WebhookDeliveryOutcome = "SUCCEEDED" | "PERMANENT_FAILURE" | "RETRYABLE_FAILURE" | "SKIPPED";

export type CreateWebhookLogDto = {
  tenantId: number;
  webhookId: number;
  deliveryId: string;
  attemptNo: number;
  event: string;
  outcome: WebhookDeliveryOutcome;
  statusCode?: number;
  durationMs?: number;
  errorCode?: string;
};

class WebhooksRepository {
  async create(data: CreateWebhookDto) {
    return prisma.webhooks.create({
      data: {
        tenant_id: data.tenant_id,
        name: data.name,
        url: data.url,
        events: data.events,
        secret: data.secret,
        active: data.active ?? true,
      },
    });
  }

  async findByTenantId(tenantId: number) {
    return prisma.webhooks.findMany({
      where: { tenant_id: tenantId, deleted_at: null },
      orderBy: { created_at: "desc" },
    });
  }

  async findById(id: number, tenantId: number) {
    return prisma.webhooks.findFirst({ where: { id, tenant_id: tenantId, deleted_at: null } });
  }

  async update(id: number, tenantId: number, data: UpdateWebhookDto) {
    const updated = await prisma.webhooks.updateMany({
      where: { id, tenant_id: tenantId, deleted_at: null },
      data: { ...data, updated_at: new Date() },
    });
    if (updated.count !== 1) throw ApiError.notFound("Webhook not found", "WEBHOOK_NOT_FOUND");
    return prisma.webhooks.findFirstOrThrow({ where: { id, tenant_id: tenantId, deleted_at: null } });
  }

  async delete(id: number, tenantId: number) {
    const deleted = await prisma.webhooks.updateMany({
      where: { id, tenant_id: tenantId, deleted_at: null },
      data: { active: false, deleted_at: new Date() },
    });
    if (deleted.count !== 1) throw ApiError.notFound("Webhook not found", "WEBHOOK_NOT_FOUND");
  }

  async findActiveByTenantId(tenantId: number) {
    return prisma.webhooks.findMany({ where: { tenant_id: tenantId, active: true, deleted_at: null } });
  }

  async findActiveById(id: number, tenantId: number) {
    return prisma.webhooks.findFirst({ where: { id, tenant_id: tenantId, active: true, deleted_at: null } });
  }

  async findTerminalDelivery(webhookId: number, tenantId: number, deliveryId: string) {
    return prisma.webhook_logs.findFirst({
      where: { webhook_id: webhookId, tenant_id: tenantId, delivery_id: deliveryId, outcome: { in: ["SUCCEEDED", "PERMANENT_FAILURE", "SKIPPED"] } },
      orderBy: { attempt_no: "desc" },
    });
  }

  async nextAttemptNo(webhookId: number, tenantId: number, deliveryId: string) {
    const latest = await prisma.webhook_logs.findFirst({
      where: { webhook_id: webhookId, tenant_id: tenantId, delivery_id: deliveryId },
      select: { attempt_no: true },
      orderBy: { attempt_no: "desc" },
    });
    return (latest?.attempt_no ?? 0) + 1;
  }

  async createLog(data: CreateWebhookLogDto) {
    return prisma.webhook_logs.create({
      data: {
        tenant_id: data.tenantId,
        webhook_id: data.webhookId,
        delivery_id: data.deliveryId,
        attempt_no: data.attemptNo,
        event: data.event,
        payload: { redacted: true },
        request_url: "[redacted]",
        outcome: data.outcome,
        status_code: data.statusCode,
        duration_ms: data.durationMs,
        response: null,
        error_code: safeCode(data.errorCode),
        error: null,
      },
    });
  }

  async recordSuccess(webhookId: number, tenantId: number, at: Date) {
    await prisma.webhooks.updateMany({
      where: { id: webhookId, tenant_id: tenantId, deleted_at: null },
      data: { consecutive_failures: 0, last_success_at: at, last_error: null },
    });
  }

  async recordFailure(webhookId: number, tenantId: number, at: Date) {
    await prisma.webhooks.updateMany({
      where: { id: webhookId, tenant_id: tenantId, deleted_at: null },
      data: { consecutive_failures: { increment: 1 }, last_failure_at: at, last_error: "Webhook delivery failed" },
    });
  }

  async findLogsByWebhookId(webhookId: number, tenantId: number, limit = 100) {
    // Legacy rows may contain endpoint credentials, business data and free-form errors.
    const rows = await prisma.webhook_logs.findMany({
      select: {
        id: true, webhook_id: true, delivery_id: true, attempt_no: true, event: true,
        outcome: true, status_code: true, duration_ms: true, error_code: true, sent_at: true,
      },
      where: { webhook_id: webhookId, tenant_id: tenantId },
      orderBy: { sent_at: "desc" },
      take: limit,
    });
    return rows.map(row => ({
      ...row, error_code: safeCode(row.error_code), error: null,
      payload: { redacted: true }, response: "[Đã ẩn nội dung phản hồi]", request_url: "[redacted]",
    }));
  }
}

export const webhooksRepository = new WebhooksRepository();
