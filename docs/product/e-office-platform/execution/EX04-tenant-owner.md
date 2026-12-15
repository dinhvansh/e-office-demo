# EX04 / M1.03 / AT16 · Explicit Tenant Owner

Draft based on 1c2949a. The product decision is a separately designated Tenant Owner, with at least one active owner in each initialized tenant. Security review, API/schema acceptance and recovery rehearsal remain open.

## Contract and impact

The protected role lives in tenant_owners, keyed by tenant and user with a composite FK. A label in roles, admin, super_admin or a use permission conveys no ownership. Ownership itself grants no document, signing, workflow or admin permissions. No change to task eligibility, storage, outbox or UI. Generic account writes use allowlisted fields. Account deactivation, admin password replacement and deletion require prior removal of ownership. Personal password change remains separate. Generic role replacement cannot assign or revoke ownership.

POST /api/v1/tenants/create-with-admin requires owner_email matching admin_email for the first account. This is a breaking request change. Update clients before integration. The field explicitly nominates the first owner and does not prove control of an email address. Internal provisioning uses its owner_email. Both paths initialize ownership in the creation transaction. Existing bootstrap replay never elevates an additional owner to admin. No new endpoint for granting ownership.

Internal changeOwner requires a current active owner, active same-tenant recipients and a tenant row lock. Assign the successor before removing a previous owner. Concurrent resignations serialize. Repeating an already satisfied assignment produces no duplicate event. Bootstrap, assign and remove record tenant, actor (null for bootstrap), target, action and time in the transaction. Denial logging, recovery authorization, bulk operations and UI are separate pending work. No owner self-service route is enabled.

## Migration and rollback

Apply additive migrations in order only after approval. New empty tables with keys referencing existing unique indexes require short FK locks, no users table rewrite. Before activation, inventory tenants without an active owner using the read-only query below. No implicit backfill of old tenants or demo seeds. Require reviewed tenant/user pairs and initialize each in a transaction using initializeOwner alone. Never use the full tenant bootstrap for a backfill. Repeat the inventory until empty. An existing history without an active owner requires controlled recovery. Direct SQL and older binaries do not enforce the service invariant. Quiesce those writers during rollout. Rehearse on a sanitized copy, time locks and verify row counts before rollout.

~~~sql
SELECT t.id FROM tenants t WHERE NOT EXISTS (
  SELECT 1 FROM tenant_owners o JOIN users u
  ON u.id = o.user_id AND u.tenant_id = o.tenant_id
  WHERE o.tenant_id = t.id AND u.status = 'active'
);
~~~

Rollback requires pausing account and owner writes, preserving both tables and reviewing the inventory before restarting compatible writers. No destructive rollback. Production-scale rehearsal and independent review have not run.

## Verification

Node 24, PostgreSQL 16 disposable eoffice_test database, owner_ci schema. Run prisma migrate deploy, tsc -p tsconfig.tests.json --lib ES2022,DOM and node --test .test-dist/tests/tenantOwner.postgres.integration.test.js with NODE_ENV=test and RUN_POSTGRES_INTEGRATION=1. Local 7 ownership scenarios plus parent and 7 profile media tests passed. The HTTP fixture mounts the onboarding controller on loopback. It does not cover the full middleware stack. Cases cover rollback, cross-tenant mismatch, inactive accounts, arbitrary labels, ordinary role replacement, competing resignations, bootstrap replay, journaling and account lifecycle. AT15 delegation and independent release acceptance are outside this PR.

## Follow-up review · 2026-12-15

List, update and delete now always use the authenticated tenant, including super_admin. Account lists and mutation responses omit password_hash. Organizational IDs must belong to the same tenant. Account creation and role assignment now commit together. Inactive tenants cannot mutate ownership. Regression on local Node 24 and PostgreSQL 16 passed 17/17 including parent and profile tests. Authenticated HTTP checks use the actual users router with two synthetic tenants. This changes legacy cross-tenant super_admin behavior and requires security review. Existing inconsistent organizational data needs separate reconciliation before rollout.
