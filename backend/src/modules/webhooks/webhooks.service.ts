import crypto from "node:crypto";
import type { LookupFunction } from "node:net";
import { Agent, request } from "undici";
import { DeliveryError } from "../outbox/deliveryError";
import { resolveSafeWebhookUrl, WebhookUrlSafetyError } from "./webhookUrlSafety";
import { webhooksRepository } from "./webhooks.repository";

const RESPONSE_LIMIT_BYTES = 64 * 1024;
const RESPONSE_LOG_LIMIT = 4_000;
const DELIVERY_TIMEOUT_MS = 10_000;

type DeliveryContext = {
  sourceEventId: string;
  emittedAt: Date | string;
};

type PinnedTarget = { address: string; family: 4 | 6 };

export const createPinnedLookup = (target: PinnedTarget): LookupFunction => (
  _hostname,
  options,
  callback,
) => {
  if (options.all) {
    callback(null, [{ address: target.address, family: target.family }]);
    return;
  }
  callback(null, target.address, target.family);
};

class WebhookAttemptError extends DeliveryError {
  constructor(message: string, retryable: boolean, public readonly code: string) {
    super(message, retryable);
    this.name = "WebhookAttemptError";
  }
}

const errorCode = (error: unknown): string | undefined => {
  if (error instanceof WebhookAttemptError) return error.code;
  if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string") return error.code.slice(0, 100);
  return undefined;
};

const publicError = (error: unknown): string => error instanceof DeliveryError
  ? error.message
  : "Webhook delivery network error";

const readLimitedResponse = async (body: AsyncIterable<Uint8Array>): Promise<string> => {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of body) {
    const buffer = Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > RESPONSE_LIMIT_BYTES) {
      throw new WebhookAttemptError("Webhook response exceeded the size limit", false, "RESPONSE_TOO_LARGE");
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8").slice(0, RESPONSE_LOG_LIMIT);
};

export class WebhookService {
  constructor(
    private readonly httpRequest: typeof request = request,
    private readonly resolveUrl: typeof resolveSafeWebhookUrl = resolveSafeWebhookUrl,
  ) {}

  async emit(tenantId: number, event: string, payload: unknown, context: DeliveryContext): Promise<void> {
    const subscriptions = (await webhooksRepository.findActiveByTenantId(tenantId))
      .filter((webhook) => webhook.events.includes("*") || webhook.events.includes(event));
    const outcomes = await Promise.allSettled(
      subscriptions.map((webhook) => this.deliver(webhook, event, payload, `${context.sourceEventId}:${webhook.id}`, context.emittedAt)),
    );
    const retryable = outcomes.find((outcome) => outcome.status === "rejected"
      && outcome.reason instanceof DeliveryError && outcome.reason.retryable);
    if (retryable?.status === "rejected") throw retryable.reason;
  }

  async emitToWebhook(tenantId: number, webhookId: number, event: string, payload: unknown, context: DeliveryContext): Promise<void> {
    const webhook = await webhooksRepository.findActiveById(webhookId, tenantId);
    if (!webhook) throw new DeliveryError("Webhook is inactive or unavailable", false);
    await this.deliver(webhook, event, payload, context.sourceEventId, context.emittedAt);
  }

  private async deliver(
    webhook: NonNullable<Awaited<ReturnType<typeof webhooksRepository.findActiveById>>>,
    event: string,
    payload: unknown,
    deliveryId: string,
    emittedAt: Date | string,
  ): Promise<void> {
    if (await webhooksRepository.findTerminalDelivery(webhook.id, webhook.tenant_id, deliveryId)) return;

    const attemptNo = await webhooksRepository.nextAttemptNo(webhook.id, webhook.tenant_id, deliveryId);
    const emittedAtIso = new Date(emittedAt).toISOString();
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({ id: deliveryId, event, version: "1", tenant_id: webhook.tenant_id, payload, emitted_at: emittedAtIso });
    const legacySignature = webhook.secret ? crypto.createHmac("sha256", webhook.secret).update(body).digest("hex") : undefined;
    const v1Signature = webhook.secret
      ? crypto.createHmac("sha256", webhook.secret).update(`${timestamp}.${body}`).digest("hex")
      : undefined;
    const started = Date.now();
    let statusCode: number | undefined;
    let response: string | undefined;
    let failure: unknown;
    let dispatcher: Agent | undefined;

    try {
      const target = await this.resolveUrl(webhook.url);
      dispatcher = new Agent({
        connect: {
          // Node 24 may request all addresses for auto-family selection. The
          // pinned resolver must honor that callback shape or net.connect
          // rejects the array expectation with ERR_INVALID_IP_ADDRESS.
          lookup: createPinnedLookup(target),
          autoSelectFamily: false,
        },
      });
      const result = await this.httpRequest(webhook.url, {
        dispatcher,
        method: "POST",
        maxRedirections: 0,
        headersTimeout: DELIVERY_TIMEOUT_MS,
        bodyTimeout: DELIVERY_TIMEOUT_MS,
        body,
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "E-Office-Webhook/1.0",
          "X-EOffice-Delivery": deliveryId,
          "X-EOffice-Event": event,
          "X-EOffice-Timestamp": timestamp,
          ...(v1Signature ? { "X-EOffice-Signature": `v1=${v1Signature}` } : {}),
          "X-Esign-Event": event,
          ...(legacySignature ? { "X-Esign-Signature": legacySignature } : {}),
        },
      });
      statusCode = result.statusCode;
      response = await readLimitedResponse(result.body);
      if (statusCode < 200 || statusCode >= 300) {
        const retryable = statusCode === 408 || statusCode === 425 || statusCode === 429 || statusCode >= 500;
        throw new WebhookAttemptError(
          retryable ? "Webhook destination is temporarily unavailable" : "Webhook destination rejected the delivery",
          retryable,
          `HTTP_${statusCode}`,
        );
      }
    } catch (error) {
      failure = error;
    } finally {
      await dispatcher?.close().catch(() => undefined);
    }

    const durationMs = Date.now() - started;
    if (!failure) {
      await webhooksRepository.createLog({
        tenantId: webhook.tenant_id, webhookId: webhook.id, deliveryId, attemptNo, event, payload,
        requestUrl: webhook.url, outcome: "SUCCEEDED", statusCode, durationMs, response,
      });
      await webhooksRepository.recordSuccess(webhook.id, webhook.tenant_id, new Date());
      return;
    }

    const code = errorCode(failure);
    const responseTooLarge = code === "UND_ERR_RES_EXCEEDED";
    const normalized = failure instanceof DeliveryError
      ? failure
      : failure instanceof WebhookUrlSafetyError
        ? new WebhookAttemptError(failure.message, false, failure.code)
      : new WebhookAttemptError(
        responseTooLarge ? "Webhook response exceeded the size limit" : "Webhook delivery network error",
        !responseTooLarge,
        responseTooLarge ? "RESPONSE_TOO_LARGE" : (code || "NETWORK_ERROR"),
      );
    const outcome = normalized.retryable ? "RETRYABLE_FAILURE" : "PERMANENT_FAILURE";
    await webhooksRepository.createLog({
      tenantId: webhook.tenant_id, webhookId: webhook.id, deliveryId, attemptNo, event, payload,
      requestUrl: webhook.url, outcome, statusCode, durationMs, response,
      errorCode: errorCode(normalized), error: publicError(normalized),
    });
    await webhooksRepository.recordFailure(webhook.id, webhook.tenant_id, new Date(), publicError(normalized));
    if (normalized.retryable) throw normalized;
  }
}

export const webhookService = new WebhookService();
