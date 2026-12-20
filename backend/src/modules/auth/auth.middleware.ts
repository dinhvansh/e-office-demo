import { NextFunction, Request, Response } from "express";
import { ApiError } from "../../core/errors/api-error";
import { allowPrincipal } from "../../middleware/sharedQuotas";
import { authRepository } from "./auth.repository";
import { authService } from "./auth.service";
import { getAuthStatusError } from "./auth-status.policy";
import { apiTokensService } from "../webhooks/apiTokens.service";

const guard = (allowTenantProfile: boolean) => async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  try {
    // Only accept bearer token from Authorization header to avoid token leakage in URLs/logs
    let token: string | undefined;

    const header = req.headers.authorization;
    if (header && header.startsWith("Bearer ")) {
      token = header.replace("Bearer ", "").trim();
    }

    if (!token || token === "null" || token === "undefined") {
      throw ApiError.unauthorized("Missing token", "TOKEN_REQUIRED");
    }

    let apiTokenId: string | undefined;
    let user = null;
    let tenantId: number | null = null;
    let role: string | null | undefined = null;

    try {
      const payload = authService.verifyAccessToken(token);
      user = await authRepository.findById(payload.sub);
      tenantId = payload.tenantId;
      role = payload.role ?? null;
    } catch {
      const apiToken = await apiTokensService.authenticate(token);
      if (apiToken?.scope && (!allowTenantProfile || req.method !== "GET" || apiToken.scope !== "tenant.profile.read")) {
        throw ApiError.forbidden("API token scope denied", "TOKEN_SCOPE_DENIED");
      }
      if (apiToken) {
        user = await authRepository.findById(apiToken.created_by_user_id);
        tenantId = apiToken.tenant_id;
        role = user?.role ?? null;
        apiTokenId = apiToken.id;
      }
    }

    if (!user || user.tenant_id !== tenantId) {
      throw ApiError.unauthorized("Invalid token context", "INVALID_TOKEN_CONTEXT");
    }
    // Roles are mutable tenant data. Never authorize a request from a stale
    // JWT role claim after the account has been demoted.
    role = user.role ?? null;
    const statusError = getAuthStatusError(user.status, user.tenant?.status);
    if (statusError) {
      throw ApiError.forbidden(statusError.message, statusError.code);
    }
    if (!await allowPrincipal(req, _res, user.tenant_id, user.id, apiTokenId)) return;
    if (apiTokenId) {
      // Usage metadata is best effort. Do not log token material or DB errors.
      void apiTokensService.touchLastUsed(user.tenant_id, apiTokenId).catch(() => {
        console.warn("API token usage metadata update failed");
      });
    }
    req.auth = {
      credential: apiTokenId ? "api_token" : "session",
      userId: user.id,
      tenantId: user.tenant_id,
      role,
    };
    req.user = user;
    req.tenant = user.tenant ?? undefined;
    next();
  } catch (error) {
    next(error);
  }
};

export const authGuard = guard(false);
export const tenantProfileGuard = guard(true);
