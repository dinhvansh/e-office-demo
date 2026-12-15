import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { NextFunction, Request, Response } from "express";

const requests = new AsyncLocalStorage<string>();
export const currentRequestId = () => requests.getStore();

export const requestContext = (req: Request, res: Response, next: NextFunction): void => {
  const requestId = randomUUID();
  req.context = { requestId, startedAt: Date.now() };
  res.setHeader("X-Request-ID", requestId);
  requests.run(requestId, next);
};

// Only the static Express route pattern is eligible, never baseUrl, originalUrl or headers.
export function accessRecord(req: Request, res: Response): string {
  const route = req.route?.path;
  return JSON.stringify({
    event: "http.request", requestId: req.context?.requestId,
    method: req.method, route: typeof route === "string" ? route : "unmatched",
    status: res.statusCode, durationMs: req.context ? Date.now() - req.context.startedAt : undefined,
  });
}
