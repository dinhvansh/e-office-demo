import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { prisma } from '../src/config/prisma';
import { workflowsRepository } from '../src/modules/workflows/workflows.repository';
import { workflowsService } from '../src/modules/workflows/workflows.service';

const originalFindById = workflowsRepository.findById;
const originalTransaction = prisma.$transaction;

afterEach(() => {
  workflowsRepository.findById = originalFindById;
  (prisma as unknown as { $transaction: unknown }).$transaction = originalTransaction;
});

function currentWorkflow(documentTypeId: number | null, defaultWorkflowId: number | null = 5) {
  return {
    id: 5,
    tenant_id: 7,
    name: 'Workflow policy',
    description: null,
    document_type_id: documentTypeId,
    is_active: false,
    approval_mode: 'sequential',
    steps: [],
    document_type: documentTypeId ? {
      id: documentTypeId,
      tenant_id: 7,
      default_workflow_id: defaultWorkflowId,
      allow_workflow_override: false,
    } : null,
  } as never;
}

test('workflow update atomically moves the default document-type policy', async () => {
  workflowsRepository.findById = async () => currentWorkflow(10);
  const documentTypeUpdates: Array<{ where: Record<string, unknown>; data: Record<string, unknown> }> = [];
  let workflowUpdate: Record<string, unknown> | undefined;
  const tx = {
    document_types: {
      findFirst: async ({ where }: { where: { id: number; tenant_id: number } }) => where.id === 20 && where.tenant_id === 7
        ? { id: 20, tenant_id: 7, default_workflow_id: 99, allow_workflow_override: false }
        : null,
      updateMany: async (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        documentTypeUpdates.push(args);
        return { count: 1 };
      },
    },
    workflows: {
      updateMany: async ({ data }: { data: Record<string, unknown> }) => {
        workflowUpdate = data;
        return { count: 1 };
      },
      findFirstOrThrow: async () => ({ id: 5, document_type_id: 20 }),
    },
  };
  (prisma as unknown as { $transaction: (callback: (client: typeof tx) => Promise<unknown>) => Promise<unknown> }).$transaction = (callback) => callback(tx);

  await workflowsService.updateWorkflow(5, { document_type_id: 20, allow_workflow_override: true }, 7);

  assert.equal(workflowUpdate?.document_type_id, 20);
  assert.deepEqual(documentTypeUpdates, [
    {
      where: { id: 10, tenant_id: 7, default_workflow_id: 5 },
      data: { default_workflow_id: null, allow_workflow_override: false },
    },
    {
      where: { id: 20, tenant_id: 7 },
      data: { default_workflow_id: 5, allow_workflow_override: true },
    },
  ]);
});

test('workflow update does not clear another workflow default from the previous type', async () => {
  workflowsRepository.findById = async () => currentWorkflow(10, 99);
  let guardedClear: Record<string, unknown> | undefined;
  const tx = {
    document_types: {
      findFirst: async () => null,
      updateMany: async ({ where }: { where: Record<string, unknown> }) => {
        guardedClear = where;
        return { count: 0 };
      },
    },
    workflows: {
      updateMany: async () => ({ count: 1 }),
      findFirstOrThrow: async () => ({ id: 5, document_type_id: null }),
    },
  };
  (prisma as unknown as { $transaction: (callback: (client: typeof tx) => Promise<unknown>) => Promise<unknown> }).$transaction = (callback) => callback(tx);

  await workflowsService.updateWorkflow(5, { document_type_id: null, allow_workflow_override: false }, 7);

  assert.deepEqual(guardedClear, { id: 10, tenant_id: 7, default_workflow_id: 5 });
});

test('workflow policy rejects a document type outside the tenant', async () => {
  workflowsRepository.findById = async () => currentWorkflow(null);
  let workflowUpdated = false;
  const tx = {
    document_types: {
      findFirst: async () => null,
      updateMany: async () => ({ count: 0 }),
    },
    workflows: {
      updateMany: async () => {
        workflowUpdated = true;
        return { count: 1 };
      },
      findFirstOrThrow: async () => ({ id: 5 }),
    },
  };
  (prisma as unknown as { $transaction: (callback: (client: typeof tx) => Promise<unknown>) => Promise<unknown> }).$transaction = (callback) => callback(tx);

  await assert.rejects(
    workflowsService.updateWorkflow(5, { document_type_id: 20, allow_workflow_override: true }, 7),
    (error: unknown) => (error as { code?: string }).code === 'DOCUMENT_TYPE_NOT_FOUND',
  );
  assert.equal(workflowUpdated, false);
});
