import assert from 'node:assert/strict';
import test from 'node:test';
import { prisma } from '../src/config/prisma';
import { signRequestQueryService } from '../src/modules/signRequests/signRequestQuery.service';
import { signRequestsRepository } from '../src/modules/signRequests/signRequests.repository';

test('active sender filter and summary use the same statuses and owner scope', async t => {
  // Prisma delegates resolve methods via a proxy, without own property descriptors.
  function stub(delegate: object, method: string, handler: (...args: never[]) => unknown) {
    const original = Reflect.get(delegate, method);
    t.after(() => { Reflect.set(delegate, method, original); });
    assert.ok(Reflect.set(delegate, method, handler));
  }
  const counts: Array<{ status?: { in?: string[] }; tenant_id: number }> = [];
  stub(prisma.sign_requests, 'count', async ({ where }: { where: typeof counts[number] }) => {
    counts.push(where);
    return String(where.status) === 'rejected' ? 4 : 0;
  });
  stub(prisma.workflow_tasks, 'count', async () => 0);
  stub(prisma.workflows, 'findMany', async () => []);
  const requests = t.mock.method(signRequestsRepository, 'findMany', async () => []);
  await signRequestQueryService.getMySignRequests(7, 2, 'pending');
  const rejected = await signRequestQueryService.getMySignRequests(7, 2, 'rejected');
  assert.equal(rejected.summary.rejected, 4);
  const rejectedWhere = requests.mock.calls[1].arguments[0].where;
  assert.equal(rejectedWhere.status, 'rejected');
  assert.deepEqual(counts.filter(item => String(item.status) === 'rejected'), [rejectedWhere, rejectedWhere, rejectedWhere]);
  const where = requests.mock.calls[0].arguments[0].where;
  assert.deepEqual(where.status, { in: ['pending_approval', 'pending', 'pending_signature', 'in_progress', 'generating_artifact'] });
  assert.equal(where.tenant_id, 2);
  assert.deepEqual(where.document, { is: { owner_id: 7, status: { not: 'archived' } } });
  const matched = counts.filter(item => item.status?.in);
  assert.equal(matched.length, 3);
  for (const item of matched) {
    assert.equal(item.tenant_id, 2);
    assert.deepEqual(item.status, where.status);
  }
});
