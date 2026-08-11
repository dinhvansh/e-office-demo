import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';

import { prisma } from '../src/config/prisma';
import { documentPermissionResolverService } from '../src/modules/authorization/document-permission-resolver.service';
import { permissionsService } from '../src/modules/documents/permissions.service';

const originals = {
  documentFindFirst: prisma.documents.findFirst,
  departmentFindFirst: prisma.departments.findFirst,
  permissionUpsert: prisma.document_permissions.upsert,
  transaction: prisma.$transaction,
};

function replace(target: object, key: string, value: unknown) {
  (target as Record<string, unknown>)[key] = value;
}

afterEach(() => {
  replace(prisma.documents, 'findFirst', originals.documentFindFirst);
  replace(prisma.departments, 'findFirst', originals.departmentFindFirst);
  replace(prisma.document_permissions, 'upsert', originals.permissionUpsert);
  replace(prisma, '$transaction', originals.transaction);
});

const user = (id: number, departmentId: number) => ({
  id,
  tenant_id: 7,
  email: `user-${id}@example.test`,
  role: 'user',
  department_id: departmentId,
  position_id: null,
  position: null,
  user_roles: [],
});

const document = (ownerId: number | null = 99) => ({
  id: 20,
  tenant_id: 7,
  owner_id: ownerId,
  department_id: null,
  document_type_id: null,
  visibility_scope: 'department',
  confidential_level: 'normal',
  status: 'DRAFT',
  department: null,
  owner: ownerId ? { id: ownerId, manager_id: null, department_id: null } : null,
});

const visibilityPermission = (departmentId: number) => ({
  id: departmentId,
  document_id: 20,
  permission_source: 'visibility',
  subject_type: 'department',
  subject_id: departmentId,
  scope_department_id: 0,
  scope: null,
  permissions_json: ['VIEW', 'DOWNLOAD'],
  status_limit_json: null,
  can_read: true,
  can_edit: false,
  can_approve: false,
  can_share: false,
  can_delete: false,
  granted_by: 1,
  granted_at: new Date(),
});

const noWorkflow = { isParticipant: false, isApprover: false, isSigner: false, isCc: false };

test('department visibility ACL grants access to each selected department only', async () => {
  const selected = await documentPermissionResolverService.resolveDocumentPermission(5, 7, 20, {
    user: user(5, 2) as never,
    document: document() as never,
    typePolicy: null,
    workflowParticipation: noWorkflow,
    aclPolicies: [visibilityPermission(2)] as never,
  });
  const unselected = await documentPermissionResolverService.resolveDocumentPermission(6, 7, 20, {
    user: user(6, 3) as never,
    document: document() as never,
    typePolicy: null,
    workflowParticipation: noWorkflow,
    aclPolicies: [],
  });

  assert.equal(selected.canView, true);
  assert.equal(selected.canDownload, true);
  assert.equal(unselected.canView, false);
  assert.equal(unselected.canDownload, false);
});

test('visibility ACL is view-only and does not deny an owner existing edit/share rights', async () => {
  const result = await documentPermissionResolverService.resolveDocumentPermission(5, 7, 20, {
    user: user(5, 2) as never,
    document: document(5) as never,
    typePolicy: null,
    workflowParticipation: noWorkflow,
    aclPolicies: [visibilityPermission(2)] as never,
  });

  assert.equal(result.canView, true);
  assert.equal(result.canEdit, true);
  assert.equal(result.canShare, true);
});

test('visibility grants are tenant-validated and normalized to view/download only', async () => {
  let upsertArgs: any;
  replace(prisma.documents, 'findFirst', async () => ({ id: 20, status: 'active' }));
  replace(prisma.departments, 'findFirst', async () => ({ id: 2 }));
  replace(prisma.document_permissions, 'upsert', async (args: any) => {
    upsertArgs = args;
    return args.create;
  });

  await permissionsService.grantPermission(20, {
    permission_source: 'visibility',
    subject_type: 'department',
    subject_id: 2,
    can_read: false,
    can_edit: true,
    can_share: true,
  }, 5, 7);

  assert.deepEqual(upsertArgs.create.permissions_json, ['VIEW', 'DOWNLOAD']);
  assert.equal(upsertArgs.create.can_read, true);
  assert.equal(upsertArgs.create.can_edit, false);
  assert.equal(upsertArgs.create.can_share, false);
});

test('removing the last visibility department makes the document private', async () => {
  let updated: any;
  replace(prisma.documents, 'findFirst', async () => ({ id: 20, status: 'active' }));
  replace(prisma, '$transaction', async (operation: any) => operation({
    document_permissions: {
      deleteMany: async () => ({ count: 1 }),
      count: async () => 0,
    },
    documents: {
      update: async (args: any) => {
        updated = args;
        return args.data;
      },
    },
  }));

  await permissionsService.revokePermission(20, 'department', 2, 'visibility', undefined, 7);

  assert.deepEqual(updated.data, { visibility_scope: 'private', department_id: null });
});
