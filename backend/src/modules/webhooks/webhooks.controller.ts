import { Request, Response } from "express";
import { env } from "../../config/env";
import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { ok } from "../../core/utils/response";
import { apiTokensService } from "./apiTokens.service";
import { WEBHOOK_EVENTS, isWebhookEvent } from "./webhookEvents";
import { assertSafeWebhookUrl } from "./webhookUrlSafety";
import { webhooksRepository } from "./webhooks.repository";

const eventsSchema = z.array(z.string().trim()).min(1, "At least one event is required")
  .transform((events) => [...new Set(events)])
  .refine((events) => events.every(isWebhookEvent), "Unsupported webhook event");
const secretSchema = z.string().trim().min(16, "Webhook secret must contain at least 16 characters").max(256);
const webhookNameSchema = z.string().trim().min(2, "Webhook name must contain at least 2 characters").max(100);
const createWebhookSchema = z.object({
  name: webhookNameSchema.optional(),
  url: z.string().url(),
  events: eventsSchema,
  secret: secretSchema.optional(),
  active: z.boolean().optional().default(true),
});

const updateWebhookSchema = z.object({
  name: webhookNameSchema.optional(),
  url: z.string().url().optional(),
  events: eventsSchema.optional(),
  secret: secretSchema.nullable().optional(),
  active: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, "At least one field is required");

const idSchema = z.coerce.number().int().positive();
const limitSchema = z.coerce.number().int().positive().max(500).optional();
const apiTokenIdSchema = z.string().uuid();
const createApiTokenSchema = z.object({
  name: z.string().trim().min(3, "Token name must be at least 3 characters").max(100, "Token name is too long"),
});

const parseOrBadRequest = <T>(result: z.ZodSafeParseResult<T>, message: string): T => {
  if (!result.success) {
    throw ApiError.badRequest(message, "VALIDATION_ERROR", result.error.flatten());
  }
  return result.data;
};

const validateDestination = async (url: string): Promise<void> => {
  try {
    await assertSafeWebhookUrl(url);
  } catch (error) {
    throw ApiError.badRequest(
      error instanceof Error ? error.message : "Unsafe webhook URL",
      "WEBHOOK_URL_UNSAFE",
    );
  }
};

export const toPublicWebhook = <T extends { secret: string | null; last_error?: string | null }>(webhook: T) => {
  const { secret, ...safe } = webhook;
  return { ...safe, last_error: webhook.last_error ? "Webhook delivery failed" : null, has_secret: Boolean(secret) };
};

export class WebhooksController {
  listApiTokens = async (req: Request, res: Response): Promise<void> => {
    const tokens = await apiTokensService.listForTenant(req.auth!.tenantId);
    res.json(ok(tokens));
  };

  createApiToken = async (req: Request, res: Response): Promise<void> => {
    const schema = env.SCOPED_API_TOKEN_AUDIENCE
      ? createApiTokenSchema.extend({ scope: z.literal("tenant.profile.read") }).strict()
      : createApiTokenSchema.strict();
    const body = parseOrBadRequest(schema.safeParse(req.body), "Invalid API token payload");
    const token = await apiTokensService.createForTenant(req.auth!.tenantId, req.auth!.userId, body.name);
    res.status(201).json(ok(token));
  };

  revokeApiToken = async (req: Request, res: Response): Promise<void> => {
    const tokenId = parseOrBadRequest(apiTokenIdSchema.safeParse(req.params.tokenId), "Invalid API token id");
    const token = await apiTokensService.revokeForTenant(req.auth!.tenantId, tokenId, req.auth!.userId);

    if (!token) {
      throw ApiError.notFound("API token not found", "API_TOKEN_NOT_FOUND");
    }

    res.json(ok(token));
  };

  list = async (req: Request, res: Response): Promise<void> => {
    const webhooks = await webhooksRepository.findByTenantId(req.auth!.tenantId);
    res.json(ok(webhooks.map(toPublicWebhook)));
  };

  listEvents = async (_req: Request, res: Response): Promise<void> => {
    res.json(ok(WEBHOOK_EVENTS));
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const body = parseOrBadRequest(createWebhookSchema.safeParse(req.body), "Invalid webhook payload");
    await validateDestination(body.url);
    const fallbackName = new URL(body.url).hostname.slice(0, 100);
    const webhook = await webhooksRepository.create({
      tenant_id: req.auth!.tenantId,
      name: body.name ?? fallbackName,
      url: body.url,
      events: body.events,
      secret: body.secret,
      active: body.active,
    });
    res.status(201).json(ok(toPublicWebhook(webhook)));
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    const id = parseOrBadRequest(idSchema.safeParse(req.params.id), "Invalid webhook id");
    const webhook = await webhooksRepository.findById(id, req.auth!.tenantId);
    
    if (!webhook) {
      throw ApiError.notFound("Webhook not found", "WEBHOOK_NOT_FOUND");
    }

    res.json(ok(toPublicWebhook(webhook)));
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const id = parseOrBadRequest(idSchema.safeParse(req.params.id), "Invalid webhook id");
    const body = parseOrBadRequest(updateWebhookSchema.safeParse(req.body), "Invalid webhook payload");

    const existing = await webhooksRepository.findById(id, req.auth!.tenantId);
    if (!existing) {
      throw ApiError.notFound("Webhook not found", "WEBHOOK_NOT_FOUND");
    }
    if (body.url) await validateDestination(body.url);

    const webhook = await webhooksRepository.update(id, req.auth!.tenantId, body);
    res.json(ok(toPublicWebhook(webhook)));
  };

  delete = async (req: Request, res: Response): Promise<void> => {
    const id = parseOrBadRequest(idSchema.safeParse(req.params.id), "Invalid webhook id");

    const existing = await webhooksRepository.findById(id, req.auth!.tenantId);
    if (!existing) {
      throw ApiError.notFound("Webhook not found", "WEBHOOK_NOT_FOUND");
    }

    await webhooksRepository.delete(id, req.auth!.tenantId);
    res.json(ok({ deleted: true }));
  };

  getLogs = async (req: Request, res: Response): Promise<void> => {
    const id = parseOrBadRequest(idSchema.safeParse(req.params.id), "Invalid webhook id");
    const limit = parseOrBadRequest(limitSchema.safeParse(req.query.limit), "Invalid logs limit") ?? 100;

    const webhook = await webhooksRepository.findById(id, req.auth!.tenantId);
    if (!webhook) {
      throw ApiError.notFound("Webhook not found", "WEBHOOK_NOT_FOUND");
    }

    const logs = await webhooksRepository.findLogsByWebhookId(id, req.auth!.tenantId, limit);
    res.json(ok(logs));
  };

  test = async (req: Request, res: Response): Promise<void> => {
    const id = parseOrBadRequest(idSchema.safeParse(req.params.id), "Invalid webhook id");
    const webhook = await webhooksRepository.findById(id, req.auth!.tenantId);
    if (!webhook) throw ApiError.notFound("Webhook not found", "WEBHOOK_NOT_FOUND");
    if (!webhook.active) throw ApiError.conflict("Webhook is inactive", "WEBHOOK_INACTIVE");
    const deliveryId = `test:${crypto.randomUUID()}`;
    await prisma.outbox_events.create({
      data: {
        tenant_id: req.auth!.tenantId,
        aggregate_type: "webhook",
        aggregate_id: String(id),
        event_type: "WEBHOOK_TEST_REQUESTED",
        payload: { webhook_id: id, delivery_id: deliveryId, requested_by: req.auth!.userId },
        deduplication_key: `webhook-test:${deliveryId}`,
      },
    });
    res.status(202).json(ok({ queued: true, delivery_id: deliveryId }));
  };
}
