import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { ApiError } from "../src/core/errors/api-error";
import { prisma } from "../src/config/prisma";
import { documentTypesRepository } from "../src/modules/documentTypes/documentTypes.repository";
import { documentTypesService } from "../src/modules/documentTypes/documentTypes.service";
import { documentWorkflowOrchestratorService } from "../src/modules/documents/documentWorkflowOrchestrator.service";
import { signRequestsRepository } from "../src/modules/signRequests/signRequests.repository";

const originals = {
  findTypes: documentTypesRepository.findByTenant,
  userFindUnique: prisma.users.findUnique,
  settingsFindMany: prisma.tenant_settings.findMany,
  transaction: prisma.$transaction,
  resolveWorkflowSnapshot: (documentWorkflowOrchestratorService as any).resolveWorkflowSnapshot,
  seedWorkflowSigners: (documentWorkflowOrchestratorService as any).seedWorkflowSigners,
  seedManualSigners: (documentWorkflowOrchestratorService as any).seedManualSigners,
  signRequestFindById: signRequestsRepository.findById,
  documentTypeFindFirst: prisma.document_types.findFirst,
  workflowFindFirst: prisma.workflows.findFirst,
  usersFindMany: prisma.users.findMany,
};

function replace(target: object, key: string, value: unknown) {
  (target as Record<string, unknown>)[key] = value;
}

afterEach(() => {
  replace(documentTypesRepository, "findByTenant", originals.findTypes);
  replace(prisma.users, "findUnique", originals.userFindUnique);
  replace(prisma.tenant_settings, "findMany", originals.settingsFindMany);
  replace(prisma, "$transaction", originals.transaction);
  replace(documentWorkflowOrchestratorService, "resolveWorkflowSnapshot", originals.resolveWorkflowSnapshot);
  replace(documentWorkflowOrchestratorService, "seedWorkflowSigners", originals.seedWorkflowSigners);
  replace(documentWorkflowOrchestratorService, "seedManualSigners", originals.seedManualSigners);
  replace(signRequestsRepository, "findById", originals.signRequestFindById);
  replace(prisma.document_types, "findFirst", originals.documentTypeFindFirst);
  replace(prisma.workflows, "findFirst", originals.workflowFindFirst);
  replace(prisma.users, "findMany", originals.usersFindMany);
});

async function expectDomainCode(operation: Promise<unknown>, code: string) {
  await assert.rejects(operation, (error: unknown) => error instanceof ApiError && error.code === code);
}

test("sign-request document-type lookup only returns active types with an assigned active workflow", async () => {
  replace(documentTypesRepository, "findByTenant", async () => [
    { id: 1, is_active: true, default_workflow: { is_active: true, steps: [{ step_type: "APPROVAL" }] } },
    { id: 2, is_active: true, default_workflow: null },
    { id: 3, is_active: false, default_workflow: { is_active: true, steps: [{ step_type: "USB_TOKEN_SIGN" }] } },
    { id: 4, is_active: true, default_workflow: { is_active: false, steps: [{ step_type: "APPROVAL" }] } },
    { id: 5, is_active: true, default_workflow: { is_active: true, steps: [] } },
  ]);
  replace(prisma.users, "findUnique", async () => ({ id: 9, tenant_id: 7, user_roles: [] }));
  replace(prisma.tenant_settings, "findMany", async () => []);

  const result = await documentTypesService.getDocumentTypes(7, undefined, 9, "sign_request");
  assert.deepEqual(result.map((item) => item.id), [1]);
});

test("document upload lookup excludes types assigned to an active workflow", async () => {
  replace(documentTypesRepository, "findByTenant", async () => [
    { id: 1, is_active: true, default_workflow: { is_active: true, steps: [{ step_type: "APPROVAL" }] } },
    { id: 2, is_active: true, default_workflow: null },
    { id: 3, is_active: true, default_workflow: { is_active: false, steps: [{ step_type: "APPROVAL" }] } },
    { id: 4, is_active: false, default_workflow: null },
  ]);
  replace(prisma.users, "findUnique", async () => ({ id: 9, tenant_id: 7, user_roles: [] }));
  replace(prisma.tenant_settings, "findMany", async () => []);

  const result = await documentTypesService.getDocumentTypes(7, undefined, 9, "document_upload");
  assert.deepEqual(result.map((item) => item.id), [2, 3]);
});

function installDraftTransaction(signerCount: number) {
  const tx = {
    sign_requests: { create: async () => ({ id: 101 }) },
    documents: { update: async () => ({}) },
    signers: { count: async () => signerCount },
  };
  replace(prisma, "$transaction", async (operation: unknown) =>
    (operation as (client: typeof tx) => Promise<unknown>)(tx)
  );
  replace(documentWorkflowOrchestratorService, "seedWorkflowSigners", async () => 0);
  replace(documentWorkflowOrchestratorService, "seedManualSigners", async () => undefined);
}

test("draft package requires a Runtime V2 workflow", async () => {
  installDraftTransaction(0);
  replace(documentWorkflowOrchestratorService, "resolveWorkflowSnapshot", async () => null);

  await expectDomainCode(documentWorkflowOrchestratorService.prepareDraftPackage({
    documentId: 20,
    tenantId: 7,
    ownerId: 9,
    documentFileName: "missing-workflow.pdf",
  }), "WORKFLOW_REQUIRED");
});

test("approval-only workflow does not require a signer", async () => {
  installDraftTransaction(0);
  replace(documentWorkflowOrchestratorService, "resolveWorkflowSnapshot", async () => ({
    id: 50,
    steps: [{ step_type: "APPROVAL" }],
  }));

  await documentWorkflowOrchestratorService.prepareDraftPackage({
    documentId: 20,
    tenantId: 7,
    ownerId: 9,
    documentFileName: "approval.pdf",
  });
});

test("signing workflow derives and enforces the signer requirement", async () => {
  const workflow = { id: 50, steps: [{ step_type: "INTERNAL_ELECTRONIC_SIGN" }] };
  installDraftTransaction(0);
  replace(documentWorkflowOrchestratorService, "resolveWorkflowSnapshot", async () => workflow);
  await expectDomainCode(documentWorkflowOrchestratorService.prepareDraftPackage({
    documentId: 21,
    tenantId: 7,
    ownerId: 9,
    documentFileName: "sign.pdf",
  }), "SIGNER_REQUIRED");

  installDraftTransaction(1);
  await documentWorkflowOrchestratorService.prepareDraftPackage({
    documentId: 21,
    tenantId: 7,
    ownerId: 9,
    documentFileName: "sign.pdf",
  });
});

test("send validation derives signer checks from workflow step types", async () => {
  const baseRequest = {
    id: 101,
    document_id: 22,
    document: { document_type_id: 3 },
  };
  replace(prisma.document_types, "findFirst", async () => ({ id: 3 }));
  replace(prisma.workflows, "findFirst", async () => ({
    id: 50,
    steps: [{ step_type: "INTERNAL_ELECTRONIC_SIGN" }],
  }));

  replace(signRequestsRepository, "findById", async () => ({
    ...baseRequest,
    signers: [{ role: "signer", is_internal: false, user_id: null, email: "outside@example.test", name: "Outside Signer" }],
  }));
  await documentWorkflowOrchestratorService.validateDraftRequirements(101, 7);

  replace(signRequestsRepository, "findById", async () => ({
    ...baseRequest,
    signers: [{ role: "signer", is_internal: true, user_id: 44, email: "inside@example.test", name: "Inside Signer" }],
  }));
  replace(prisma.users, "findMany", async () => []);
  await expectDomainCode(
    documentWorkflowOrchestratorService.validateDraftRequirements(101, 7),
    "SIGNER_REQUIRED",
  );

  replace(prisma.users, "findMany", async () => [{ id: 44 }]);
  await documentWorkflowOrchestratorService.validateDraftRequirements(101, 7);
});
