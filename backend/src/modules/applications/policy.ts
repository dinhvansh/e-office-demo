import { ApiError } from "../../core/errors/api-error";

export const roles = ["OWNER", "BUILDER", "REVIEWER", "PUBLISHER", "STEWARD", "USER"] as const;
export type AppRole = typeof roles[number];
export const environments = ["DEV", "TEST", "PROD"] as const;
const permissions = {
  edit: ["OWNER", "BUILDER"], manage: ["OWNER"], review: ["REVIEWER"], publish: ["PUBLISHER"],
  inspect: ["OWNER", "BUILDER", "REVIEWER", "PUBLISHER"], records: ["USER", "STEWARD"],
  steward: ["STEWARD"],
} satisfies Record<string, AppRole[]>;

export function requireAction(role: string, action: keyof typeof permissions) {
  if (!(permissions[action] as readonly string[]).includes(role)) {
    throw ApiError.forbidden("Application role does not permit this action", "APP_ACCESS_DENIED");
  }
}

type Review = {
  hash: string; lock_version: number; author_id: number; reviewer_id: number | null;
  reviewed_hash: string | null; reviewed_version: number | null;
};
export function verifyCandidate(draft: Review, request: { hash: string; lock_version: number },
  actor: number, currentHash: string, publish: boolean) {
  if (request.lock_version !== draft.lock_version || request.hash !== draft.hash || currentHash !== draft.hash) {
    throw ApiError.conflict("Reload the changed application draft", "APP_STALE_DRAFT");
  }
  if (actor === draft.author_id || (publish && (actor === draft.reviewer_id || draft.reviewer_id === draft.author_id))) {
    throw ApiError.forbidden("A different person is required", "APP_SEPARATION_REQUIRED");
  }
  if (publish && (!draft.reviewer_id || draft.reviewed_hash !== draft.hash || draft.reviewed_version !== draft.lock_version)) {
    throw ApiError.conflict("The current draft needs review", "APP_REVIEW_REQUIRED");
  }
}
