# AT16 · Tenant Owner handover

Draft impact and contract. POST /api/v1/tenants/me/owner-transfer accepts only successor_user_id (positive integer) and current_password (string) from a signed-in active owner. Disabled by default via TENANT_OWNER_TRANSFER_ENABLED. No public demo, API token, CLI or MCP. Both members must be active in the authenticated tenant. The successor must be a different member without ownership. No role or use permission changes. Existing tenant lock, ordered user locks and two owner events in one transaction. A retry after success is denied because the sender relinquished ownership. The endpoint does not provide recovery for a lost account.

No UI, schema, storage, workflow, signing or outbox change. Disable the flag to stop new transfers. Preserve committed history and ownership. Review eligibility, rate limits (10 requests per actor per 15 minutes per API process), recovery and denial audit before activation.

## Verification

Base 829bf17. Disposable PostgreSQL 16 owner_ci after migrations, TypeScript test compilation and node --test for tenantOwner.postgres.integration and profileMedia.service passed 18/18. The loopback Express router verified the off switch, API token rejection, incorrect password, non-owner super_admin, injected tenant, self, inactive and foreign targets, a concurrent pair with exactly one winner, unchanged recipient role, event order, replay and throttling. Route inventory and platform register checks passed. No live tenant, production traffic or deployment.
