# EX04 · M1.02 / M1.05 · Legacy token revocation

Status IN_REVIEW. Base 1c2949a9bed4060752f227b31136748e2b7ae96c on main, clean checkout before fix/ex04-token-revocation. Wave 2 scope requested by the product owner. Independent security review and acceptance pending.

## E0–E3 · Scope and impact

Follow AGENTS.md, Authorization V2 CUR-07, AT01/02/04/35 and the EX04 dependency on EX01. The webhooks controller derives the tenant and actor from the authenticated request. Keep webhooks read/create/delete permissions, creator identity, endpoints and response shapes unchanged. No new grants, schema migration, UI, signature, workflow, storage, outbound or outbox change.

In apiTokens.service.ts, create the unique tenant setting if needed, then serialize mutations on its row inside a PostgreSQL transaction. Compute the new JSON from the locked value. A revoked entry keeps its original timestamp and ignores delayed usage updates. A missing creator in the selected tenant cannot issue a credential. An inconsistent tenant entry is excluded from authentication and listing. Invalid array shape or unrecognized entries abort writes instead of discarding data.

In auth.middleware.ts, record usage only after checking current account and tenant status. A rejected metadata update produces a generic warning. Existing updated_by is operational metadata, not an immutable audit log. Authentication already accepted before revocation is not retroactively cancelled.

## E4 · Verification

Node 24, isolated PostgreSQL 16, Redis 7 and loopback HTTP, synthetic accounts only. Run from backend with the standard test environment and disposable database.

- npm run build and npx tsc -p tsconfig.tests.json --lib ES2022,DOM passed.
- RUN_POSTGRES_INTEGRATION=1 with node --test --test-concurrency=1 on the compiled apiTokens, auth-status, auth.refresh-session, auth.service-status, auth.controller, dynamicFormFeature, dynamicFormCapabilities and outbox.worker suites passed 46/46. Six token tests passed five additional runs. The HTTP test uses Express with the actual guard on a test-only route.
- npm run test:auth-matrix on the built application passed 28/28. CI runs the new file explicitly in the PostgreSQL job. See PR checks for exact commit evidence.

## E5–E8 · Open gates

Security reviewer to check locking under concurrent traffic, legacy metadata and revocation semantics. The existing per-tenant JSON representation and global authentication lookup remain. No scoped service identities, token expiry policy or new audit store in this change. Separate decisions and testing required before exposure. No staging, release or deployment. Reverting the PR needs no migration but restores the prior concurrency risk. Keep external access gated and reconcile revoked credentials before any rollback.
