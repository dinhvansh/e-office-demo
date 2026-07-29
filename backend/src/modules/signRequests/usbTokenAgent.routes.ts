import { Router } from "express";
import { asyncHandler } from "../../core/utils/asyncHandler";
import { usbTokenAgentController } from "./usbTokenAgent.controller";

export const usbTokenAgentRouter = Router();
usbTokenAgentRouter.post("/:sessionId/activate", asyncHandler(usbTokenAgentController.activate));
usbTokenAgentRouter.post("/:sessionId/activate-background", asyncHandler(usbTokenAgentController.activateBackground));
usbTokenAgentRouter.get("/:sessionId/manifest", asyncHandler(usbTokenAgentController.manifest));
usbTokenAgentRouter.get("/:sessionId/source", asyncHandler(usbTokenAgentController.source));
usbTokenAgentRouter.post("/:sessionId/result", asyncHandler(usbTokenAgentController.result));
usbTokenAgentRouter.post("/:sessionId/fail", asyncHandler(usbTokenAgentController.fail));
