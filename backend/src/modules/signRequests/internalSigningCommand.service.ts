import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { ApiError } from "../../core/errors/api-error";
import { signingProgressService } from "./signingProgress.service";
import { findNextWaitingSigningOrder } from "./signingOrder.policy";
import { workflowStateService } from "../workflows/workflowState.service";
import { signerSigningMethod } from "./signingMethod.policy";
import type { SignatureAppearanceConfig } from "./signatureAppearance";
import { workflowRuntimeService } from "../workflows/workflowRuntime.service";

interface PersistInternalSignatureInput {
  signRequestId: number;
  tenantId: number;
  userId: number;
  signer: { id: number; email?: string | null; signing_order: number | null; signing_method?: string | null; workflow_task_id?: number | null };
  signRequest: { document_id: number; workflow_type: string };
  completionConfig: { completionMode: "all" | "any_one" | "min_n"; minRequired: number } | null;
  signatureData: string | Record<string, string>;
  finalSignatureData: string;
  signatureType: string;
  ipAddress: string;
  userAgent: string;
  appearance: SignatureAppearanceConfig;
}

class InternalSigningCommandService {
  async persistSignature(input: PersistInternalSignatureInput) {
    const { signRequestId, tenantId, userId, signer, signRequest, completionConfig, signatureData, finalSignatureData, signatureType, ipAddress, userAgent, appearance } = input;
    await prisma.$transaction(async (tx) => {
      const runtimeBound = Boolean(signer.workflow_task_id);
      if (signer.workflow_task_id) {
        await workflowRuntimeService.requireActiveTaskWithLock(tx, signer.workflow_task_id, tenantId, "INTERNAL_ELECTRONIC_SIGN");
      }
      if (signerSigningMethod(input.signer.signing_method) !== "electronic") {
        throw ApiError.conflict("This workflow task requires USB Token signing", "SIGNING_METHOD_MISMATCH");
      }
      if (typeof signatureData === "object") {
        const entries = Object.entries(signatureData).filter(([fieldId]) => /^\d+$/.test(fieldId));
        if (entries.length !== Object.keys(signatureData).length || entries.some(([, value]) => !value.trim())) {
          throw ApiError.badRequest("Signature field values are invalid", "SIGNATURE_FIELDS_INVALID");
        }
        const fields = await tx.sign_request_fields.findMany({
          where: { sign_request_id: signRequestId, assigned_signer_id: signer.id, type: "signature", id: { in: entries.map(([fieldId]) => Number(fieldId)) } },
          select: { id: true },
        });
        const allowed = new Set(fields.map(field => field.id));
        if (fields.length !== entries.length) {
          throw ApiError.badRequest("Signature field is not assigned to this signer", "SIGNATURE_FIELD_ASSIGNMENT_INVALID");
        }
        await tx.sign_request_field_values.createMany({
          data: entries.map(([fieldId, value]) => ({ field_id: Number(fieldId), signer_id: signer.id, value })),
          skipDuplicates: false,
        });
        if (allowed.size !== entries.length) {
          throw ApiError.badRequest("Signature field is not assigned to this signer", "SIGNATURE_FIELD_ASSIGNMENT_INVALID");
        }
      }
      const signed = await tx.signers.updateMany({
        where: {
          id: signer.id, sign_request_id: signRequestId, status: "pending", is_internal: true,
          sign_request: { tenant_id: tenantId, document_id: signRequest.document_id, ...(runtimeBound ? {} : { workflow_tasks: { none: {} } }) },
          workflow_task_id: signer.workflow_task_id ?? null,
          ...(runtimeBound ? {
            workflow_task: {
              tenant_id: tenantId, sign_request_id: signRequestId, status: "ACTIVE",
              participant: { user_id: userId, user: { tenant_id: tenantId, status: "active" } },
            },
          } : {
            OR: [{ user_id: userId }, ...(signer.email ? [{ user_id: null, email: signer.email }] : [])],
          }),
        },
        data: { status: "signed", signing_method: "electronic", signed_at: new Date(), signature_data: finalSignatureData, signature_type: signatureType, ip_address: ipAddress, user_agent: userAgent, ...(typeof signatureData === "object" ? { position_data: signatureData as Prisma.InputJsonValue } : {}) },
      });
      if (signed.count !== 1) throw ApiError.conflict("Signer is no longer active", "CONCURRENT_MODIFICATION");

      await tx.sign_request_fields.updateMany({
        where: {
          sign_request_id: signRequestId,
          assigned_signer_id: signer.id,
          type: "signature",
        },
        data: { appearance_config: appearance as Prisma.InputJsonValue },
      });

      let transactionSigners = await tx.signers.findMany({ where: { sign_request_id: signRequestId } });
      if (!runtimeBound && signer.signing_order) {
        const currentOrder = transactionSigners.filter((item) => item.signing_order === signer.signing_order);
        const completedCount = currentOrder.filter((item) => signingProgressService.isSignerStatusComplete(item.status)).length;
        const stepComplete = completionConfig?.completionMode === "any_one" ? completedCount >= 1 : completionConfig?.completionMode === "min_n" ? completedCount >= completionConfig.minRequired : currentOrder.every((item) => signingProgressService.isSignerStatusComplete(item.status));
        if (stepComplete && (completionConfig?.completionMode === "any_one" || completionConfig?.completionMode === "min_n")) {
          await tx.signers.updateMany({ where: { sign_request_id: signRequestId, signing_order: signer.signing_order, status: { notIn: ["signed", "completed", "rejected"] } }, data: { status: "completed" } });
          transactionSigners = await tx.signers.findMany({ where: { sign_request_id: signRequestId } });
        }
        if (stepComplete && signRequest.workflow_type === "sequential") {
          const nextOrder = findNextWaitingSigningOrder(transactionSigners);
          if (nextOrder !== null) {
            const activated = await tx.signers.updateMany({ where: { sign_request_id: signRequestId, signing_order: nextOrder, status: "waiting_signing" }, data: { status: "pending" } });
            if (activated.count > 0) await tx.outbox_events.create({ data: { tenant_id: tenantId, aggregate_type: "sign_request", aggregate_id: String(signRequestId), event_type: "SIGNER_ACTIVATED", payload: { sign_request_id: signRequestId, signing_order: nextOrder }, deduplication_key: `signer-activated:${signRequestId}:${nextOrder}` } });
          }
        }
      }
      const allSignedInTransaction = (await tx.signers.findMany({ where: { sign_request_id: signRequestId } })).every((item) => signingProgressService.isSignerStatusComplete(item.status));
      const target = allSignedInTransaction && !runtimeBound ? "generating_artifact" : "in_progress";
      // The active task is locked above. A subsequent signer advances that task,
      // while the document and request can already be in the signing phase.
      const continuing = target === "in_progress" && await tx.sign_requests.findFirst({
        where: {
          id: signRequestId, tenant_id: tenantId, document_id: signRequest.document_id, status: "in_progress",
          document: { tenant_id: tenantId, status: "in_progress" },
        },
        select: { id: true },
      });
      if (!continuing) {
        await workflowStateService.transitionSigningPair(tx, {
          tenantId, documentId: signRequest.document_id, signRequestId,
          documentStatus: target, signRequestStatus: target,
        });
      }
      await tx.audit_logs.create({ data: { document_id: signRequest.document_id, event: "sign.internal_signed", user_id: userId, ip: ipAddress, ua: userAgent } });
      await tx.outbox_events.create({ data: { tenant_id: tenantId, aggregate_type: "sign_request", aggregate_id: String(signRequestId), event_type: "SIGNATURE_SUBMITTED", payload: { sign_request_id: signRequestId, signer_id: signer.id, is_internal: true }, deduplication_key: `signature-submitted:${signRequestId}:${signer.id}` } });
      if (allSignedInTransaction && !runtimeBound) await tx.outbox_events.create({ data: { tenant_id: tenantId, aggregate_type: "sign_request", aggregate_id: String(signRequestId), event_type: "SIGNED_ARTIFACT_REQUESTED", payload: { sign_request_id: signRequestId, document_id: signRequest.document_id }, deduplication_key: `signed-artifact:${signRequestId}` } });
      if (signer.workflow_task_id) await workflowRuntimeService.completeTaskInTransaction(tx, signer.workflow_task_id, tenantId, `signer:${signer.id}`);
    });
  }
}

export const internalSigningCommandService = new InternalSigningCommandService();
