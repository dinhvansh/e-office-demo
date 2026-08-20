import assert from 'node:assert/strict';
import test from 'node:test';
import { WorkflowCompletionMode } from '@prisma/client';
import {
  classifyWorkflowExecution,
  evaluateCompletionPolicy,
  validateCompletionPolicy,
} from '../src/modules/workflows/workflowCompletionPolicy';

const candidate = (status: string, counts = true) => ({ status, counts_toward_policy: counts });

test('ALL, ANY and MINIMUM_N evaluate only the immutable eligible set', () => {
  const values = [candidate('COMPLETED'), candidate('ACTIVE'), candidate('SKIPPED', false)];
  assert.equal(evaluateCompletionPolicy({ completionMode: WorkflowCompletionMode.ALL, eligibleCount: 2 }, values).satisfied, false);
  assert.equal(evaluateCompletionPolicy({ completionMode: WorkflowCompletionMode.ANY, eligibleCount: 2 }, values).satisfied, true);
  assert.equal(evaluateCompletionPolicy({ completionMode: WorkflowCompletionMode.MINIMUM_N, minimumRequired: 2, eligibleCount: 2 }, values).satisfied, false);
});

test('policy reports when its threshold is no longer reachable', () => {
  const result = evaluateCompletionPolicy(
    { completionMode: WorkflowCompletionMode.MINIMUM_N, minimumRequired: 2, eligibleCount: 3 },
    [candidate('COMPLETED'), candidate('FAILED'), candidate('SKIPPED')],
  );
  assert.equal(result.satisfied, false);
  assert.equal(result.impossible, true);
});

test('MINIMUM_N validates its threshold and other policies reject a threshold', () => {
  assert.throws(() => validateCompletionPolicy(WorkflowCompletionMode.MINIMUM_N, 0, 2));
  assert.throws(() => validateCompletionPolicy(WorkflowCompletionMode.MINIMUM_N, 3, 2));
  assert.throws(() => validateCompletionPolicy(WorkflowCompletionMode.ANY, 1, 2));
  assert.doesNotThrow(() => validateCompletionPolicy(WorkflowCompletionMode.MINIMUM_N, 2, 2));
});

test('workflow execution shape is derived from ordered blocks', () => {
  assert.equal(classifyWorkflowExecution([1, 1]), 'sequential');
  assert.equal(classifyWorkflowExecution([3]), 'parallel');
  assert.equal(classifyWorkflowExecution([1, 2]), 'hybrid');
});
