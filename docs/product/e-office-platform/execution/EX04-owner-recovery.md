# EX04 · M1.03 · AT16 · Lost last owner

IN_REVIEW. Base 829bf17, security/ex04-owner-recovery. Draft policy for independent security and operator review. Internal service only. No web, CLI, MCP, signup or admin route. Unconfigured by default. No changes to operational roles, credentials, documents, signing, workflow, storage or outbox. Recovery is only for a previously initialized active tenant with no active owner. Account access loss while an active binding exists must go through identity verification and account recovery. Never deactivate an owner to manufacture eligibility.

Impact: nullable JSON metadata on the existing ownership ledger, no backfill. PostgreSQL needs a short exclusive metadata lock, no row rewrite expected. Quiesce legacy writers and restore a sanitized copy to rehearse before rollout. Roll back by removing recovery configuration and reverting application code, retaining the column and history.

## Proposed approval contract

Two separate custodians must verify the incident, tenant ownership evidence and the successor identity through an independently authenticated process. Require step-up, a unique incident reference, recorded key custody and an operator review after execution. Distinct keys are enforced in code. They cannot by themselves prove two distinct people. This service does not implement the external identity checks. Never install private keys on the API or accept public keys from the request. Until independent acceptance leave the four variables unset.

Pin OWNER_RECOVERY_TENANT_ID to one decimal tenant ID, OWNER_RECOVERY_AUDIENCE to a deployment-specific identifier, and OWNER_RECOVERY_MAKER_KEY and OWNER_RECOVERY_CHECKER_KEY to distinct Ed25519 public keys encoded as canonical base64 SPKI DER. Each signer independently checks the same UTF-8 JSON array without whitespace in this exact order.

~~~text
["eoffice.owner.recover.v1",audience,tenant,successor,lastEvent,owners,ticket,reason,issued,expires]
~~~

The service takes exactly these named fields except the fixed prefix, plus maker and checker signatures as unpadded base64url. Use integer epoch seconds, maximum lifetime 900 seconds, sorted current owner IDs, last tenant event ID, and either lost_binding for an empty set or inactive_owners for exclusively inactive bindings. No initial appointment, no foreign or demo recipient, no replacement of an active owner. The tenant and affected users are locked before the final database time check. Every successful recovery invalidates earlier approvals through the ledger sequence. On database restore rotate keys and deployment audience before enabling recovery to invalidate pre-restore messages. Store the signed approval packet in the external case record. The ledger stores its digest, both key fingerprints and decision fields, without credentials or signature material. An inactive former owner loses its binding in the same transaction. A later activation cannot restore it. A denial must be recorded by the future operator adapter using a safe incident identifier and error code only.

## Verification and remaining gates

Node 24, disposable PostgreSQL 16 eoffice_test / owner_ci. prisma validate, migrate deploy and generate, tsc -p tsconfig.tests.json --lib ES2022,DOM, then node --test for ownerRecovery.postgres.integration and tenantOwner.postgres.integration. Local 16/16 including synthetic ledger failure and rollback, concurrency, replay, malformed scope, same signing key, active owner, cross-tenant, inactive successor, expiry and reactivation. Synthetic data only. No production migration, key enrollment, UI, operator adapter, activation, independent approval or deployment.
