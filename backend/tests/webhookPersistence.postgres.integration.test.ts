import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/config/prisma";
import { webhooksRepository } from "../src/modules/webhooks/webhooks.repository";

const enabled = process.env.RUN_POSTGRES_INTEGRATION === "1";

test("webhook delivery persistence is tenant-scoped, deduplicated and soft-deleted", { skip: !enabled }, async () => {
  const prefix = `webhook-it-${process.pid}-${Date.now()}`;
  const tenantA = await prisma.tenants.create({ data: { name: `${prefix}-a`, domain: `${prefix}-a.test`, status: "active" } });
  const tenantB = await prisma.tenants.create({ data: { name: `${prefix}-b`, domain: `${prefix}-b.test`, status: "active" } });
  const webhook = await prisma.webhooks.create({ data: {
    tenant_id: tenantA.id, name: "Webhook integration", url: "https://example.com/eoffice", events: ["sign.completed"],
    secret: "integration-secret-at-least-16", active: true,
  } });
  try {
    await webhooksRepository.createLog({
      tenantId: tenantA.id, webhookId: webhook.id, deliveryId: "delivery-1", attemptNo: 1,
      event: "sign.completed", payload: { document_id: 1 }, requestUrl: webhook.url,
      outcome: "RETRYABLE_FAILURE", statusCode: 503, durationMs: 20, errorCode: "HTTP_503", error: "temporary",
    });
    await assert.rejects(
      webhooksRepository.createLog({
        tenantId: tenantA.id, webhookId: webhook.id, deliveryId: "delivery-1", attemptNo: 1,
        event: "sign.completed", payload: {}, requestUrl: webhook.url, outcome: "SUCCEEDED",
      }),
      (error: unknown) => (error as { code?: string }).code === "P2002",
    );
    assert.equal((await webhooksRepository.findLogsByWebhookId(webhook.id, tenantB.id)).length, 0);
    assert.equal((await webhooksRepository.findLogsByWebhookId(webhook.id, tenantA.id)).length, 1);
    await webhooksRepository.delete(webhook.id, tenantA.id);
    assert.equal(await webhooksRepository.findById(webhook.id, tenantA.id), null);
    assert.equal((await prisma.webhook_logs.count({ where: { webhook_id: webhook.id } })), 1);
    const deleted = await prisma.webhooks.findUniqueOrThrow({ where: { id: webhook.id } });
    assert.equal(deleted.name, "Webhook integration");
    assert.equal(deleted.active, false);
    assert.ok(deleted.deleted_at);
  } finally {
    await prisma.webhook_logs.deleteMany({ where: { webhook_id: webhook.id } });
    await prisma.webhooks.deleteMany({ where: { id: webhook.id } });
    await prisma.tenants.deleteMany({ where: { id: { in: [tenantA.id, tenantB.id] } } });
    await prisma.$disconnect();
  }
});
