import { WorkflowCompletionMode } from '@prisma/client';

export const workflowCompletionModes = [
  WorkflowCompletionMode.ALL,
  WorkflowCompletionMode.ANY,
  WorkflowCompletionMode.MINIMUM_N,
] as const;

export type CompletionCandidate = {
  status: string;
  counts_toward_policy?: boolean;
};

export type CompletionPolicy = {
  completionMode: WorkflowCompletionMode;
  minimumRequired?: number | null;
  eligibleCount: number;
};

export function requiredCompletionCount(policy: CompletionPolicy): number {
  if (!Number.isInteger(policy.eligibleCount) || policy.eligibleCount < 1) {
    throw new Error('Policy requires at least one eligible candidate');
  }
  if (policy.completionMode === WorkflowCompletionMode.ALL) return policy.eligibleCount;
  if (policy.completionMode === WorkflowCompletionMode.ANY) return 1;
  const minimum = policy.minimumRequired;
  if (!Number.isInteger(minimum) || minimum === null || minimum === undefined || minimum < 1 || minimum > policy.eligibleCount) {
    throw new Error('MINIMUM_N must be between 1 and the eligible candidate count');
  }
  return minimum;
}

export function evaluateCompletionPolicy(policy: CompletionPolicy, candidates: CompletionCandidate[]) {
  const eligible = candidates.filter((candidate) => candidate.counts_toward_policy !== false);
  if (eligible.length !== policy.eligibleCount) {
    throw new Error('Policy eligible count does not match its immutable snapshot');
  }
  const requiredCount = requiredCompletionCount(policy);
  const completedCount = eligible.filter((candidate) => candidate.status === 'COMPLETED').length;
  const actionableCount = eligible.filter((candidate) => candidate.status === 'PENDING' || candidate.status === 'ACTIVE').length;
  return {
    requiredCount,
    completedCount,
    actionableCount,
    satisfied: completedCount >= requiredCount,
    impossible: completedCount + actionableCount < requiredCount,
  };
}

export function validateCompletionPolicy(
  completionMode: WorkflowCompletionMode,
  minimumRequired: number | null | undefined,
  eligibleCount: number,
): void {
  requiredCompletionCount({ completionMode, minimumRequired, eligibleCount });
  if (completionMode !== WorkflowCompletionMode.MINIMUM_N && minimumRequired != null) {
    throw new Error('minimum_required is only valid for MINIMUM_N');
  }
}

export function classifyWorkflowExecution(blockStepCounts: number[]): 'sequential' | 'parallel' | 'hybrid' {
  if (blockStepCounts.length === 1 && (blockStepCounts[0] ?? 0) > 1) return 'parallel';
  if (blockStepCounts.some((count) => count > 1)) return 'hybrid';
  return 'sequential';
}
