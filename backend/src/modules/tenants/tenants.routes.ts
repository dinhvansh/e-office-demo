import rateLimit from "express-rate-limit";
import { Router } from "express";
import { asyncHandler } from "../../core/utils/asyncHandler";
import { strictLimiter } from "../../middleware/rate-limiter";
import { authGuard, tenantProfileGuard } from "../auth/auth.middleware";
import { requirePermission } from "../../middleware/permission";
import { TenantsController } from "./tenants.controller";

const controller = new TenantsController();

export const tenantsRouter = Router();

// Protected routes (require authentication)
tenantsRouter.get("/me", tenantProfileGuard, asyncHandler(controller.me));
tenantsRouter.get("/me/stats", authGuard, asyncHandler(controller.stats));
tenantsRouter.put("/me", authGuard, requirePermission("settings", "update"), asyncHandler(controller.updateMe));

const transferLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => [req.auth!.tenantId, req.auth!.userId].join(":"),
  message: { success: false, error: { code: "TOO_MANY_REQUESTS", message: "Try again later" } },
});
tenantsRouter.post("/me/owner-transfer", authGuard, transferLimiter, asyncHandler(controller.transferOwner));

// Public route for SaaS onboarding
tenantsRouter.post("/create-with-admin", strictLimiter, asyncHandler(controller.createWithAdmin));
