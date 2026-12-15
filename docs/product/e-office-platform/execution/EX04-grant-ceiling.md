# EX04 · M1.03 · AT15 delegation draft

Baseline 1c2949a. The internal service covers tenant-wide custom role creation, permission replacement and role membership replacement. No public endpoint, assignment UI, adapter or legacy policy switch. Existing controllers remain on the current policy until review and coordinated cutover. Never infer grant authority from use, admin labels, ownership or a caller-supplied scope.

## Decision and transaction

A trusted adapter must supply a verified tenant and actor. The editor needs current roles.create, roles.update or users.manage_roles as appropriate, plus unexpired delegation for each permission added or removed. Delegation conveys no use rights. No self-assignment, indirect self-edit, cross-tenant target, protected binding change, unclassified role assignment or unregistered permission. Reject unsupported fields and narrower scopes. Existing unchanged permissions are preserved. No implicit wildcard or system-role management.

Serialize on the active tenant, lock principal and relevant rows, check expiry against database time after lock acquisition. Record allow and before/after IDs with the write. Policy denials commit only a denial event before returning a generic forbidden error. Invalid input and absent/inactive tenant are rejected before event creation. IDs refer to roles for membership and permissions otherwise. No free-text payloads or credentials. No impact on signing, tasks, outbox, storage or document permissions outside isolated tests.

## Migration and rollback

Two empty additive tables, no inferred delegations, no data backfill. Composite user/tenant FK and existing catalog FK require brief parent locks. Verify on a sanitized copy with realistic volume and measure lock wait before rollout. Check for orphaned tenant references and unexpected delegations. Keep the adapter offline on rollback and preserve history. No deployment or production rehearsal. PostgreSQL test uses disposable eoffice_test schema grant_ci, Node 24 and RUN_POSTGRES_INTEGRATION=1. Run prisma migrate deploy, tsc -p tsconfig.tests.json --lib ES2022,DOM and node --test .test-dist/tests/grantCeiling.postgres.integration.test.js.

## Remaining gates

Independent approval for schema, protected role policy, delegation issuance and revocation, approval of privileged grants, scoped permissions, denial rate limits, audit retention and recovery. Cut over all writers together including create-user, individual removal, role metadata and existing controllers. Require HTTP negatives and UAT before exposure. This draft alone does not enforce AT15 on existing routes.

The authorization job now provisions synthetic approvers before seeding workflows. Missing demo tenant or approvers previously logged errors with a successful exit. The seed now fails the job. Local regression used a fresh database schema, successful demo seeds and all 28 authorization matrix checks. This exercises existing HTTP policy only.
