import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { approvalsController } from '../src/modules/approvals/approvals.controller';
import { approvalsService } from '../src/modules/approvals/approvals.service';
import { authGuard } from '../src/modules/auth/auth.middleware';

test('self-scoped approval routes remain authenticated without broad RBAC middleware', () => {
  const routes = fs.readFileSync(
    path.join(process.cwd(), 'src/modules/approvals/approvals.routes.ts'),
    'utf8',
  );

  assert.match(routes, /router\.use\(authGuard\)/);
  for (const route of [
    "'/:id'",
    "'/:id/approve'",
    "'/:id/reject'",
    "'/:id/request-info'",
  ]) {
    const escapedRoute = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(routes, new RegExp(`router\\.(?:get|post)\\(\\s*${escapedRoute},\\s*asyncHandler`));
  }
});

test('missing bearer token is rejected before an approval handler can run', async () => {
  let nextError: unknown;
  await authGuard(
    { headers: {} } as Request,
    {} as Response,
    ((error?: unknown) => {
      nextError = error;
    }) as NextFunction,
  );

  const error = nextError as { code?: string; statusCode?: number };
  assert.equal(error.code, 'TOKEN_REQUIRED');
  assert.equal(error.statusCode, 401);
});

test('approve ignores client identity and assignee fields and uses authenticated context', async () => {
  const originalApprove = approvalsService.approve;
  let received: unknown[] | undefined;
  (approvalsService as unknown as { approve: (...args: unknown[]) => Promise<unknown> }).approve =
    async (...args: unknown[]) => {
      received = args;
      return { status: 'approved' };
    };

  try {
    const req = {
      params: { id: '51' },
      auth: { userId: 7, tenantId: 2, role: 'User' },
      body: {
        comment: 'Approved',
        userId: 999,
        tenantId: 999,
        assignee_user_id: 999,
        approver_user_id: 999,
      },
      ip: '127.0.0.1',
      get(header: string) {
        return header.toLowerCase() === 'user-agent' ? 'approval-contract-test' : undefined;
      },
    } as unknown as Request;
    const res = {
      json(payload: unknown) {
        return payload;
      },
    } as Response;

    await approvalsController.approve(req, res);

    assert.deepEqual(received, [
      51,
      7,
      2,
      'Approved',
      undefined,
      undefined,
      '127.0.0.1',
      'approval-contract-test',
    ]);
  } finally {
    (approvalsService as unknown as { approve: typeof originalApprove }).approve = originalApprove;
  }
});
