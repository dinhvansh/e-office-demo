# EX04 · M1.05 · AT34 · Restricted API tokens

IN_REVIEW. Draft from 829bf17, security/ex04-token-scope. Impact: authentication, existing token issuance and tenant profile read. No schema, role, workflow, storage, signing or outbox change. A configured audience opts the whole API fleet into scoped-only issuance and authentication. All legacy machine credentials fail closed in this mode. The default leaves legacy credentials unchanged. No CLI/MCP exposure. A dedicated guard permits exactly the existing tenant profile read. No machine administration, signing, document access, profile mutation or token management. Active tenant and creator are still required. This is not a standalone service account.

## Draft contract and rollout

SCOPED_API_TOKEN_AUDIENCE is an optional deployment identifier. When set, POST /api/v1/webhooks/api-tokens requires the existing webhooks:create permission, a user session, name and explicit scope tenant.profile.read. Tokens expire in one hour and can only call GET /api/v1/tenants/me. The tenant prefix selects one settings row. The digest, audience, lifetime, revocation, scope, tenant and live creator are checked before use. A non-hex digest marker prevents legacy authentication during mixed-version rollback. General settings responses exclude api_tokens even with the feature off. Clients should use the dedicated metadata route. Unexpected issuance fields are now rejected in both modes.

Before activation revoke legacy tokens on every tenant, update clients including the management UI, set distinct audiences and coordinate all writers. Removing the setting disables scoped credentials but permits any unrevoked legacy entries again. Do not restore those entries from backups. Disable issuance and reconcile the inventory before rollback. No automated migration. Legacy lookup still scans settings in compatibility mode. Token audit, service identities, client updates and independent review remain open.

## Evidence

PostgreSQL 16, Node 24, Express loopback, synthetic credentials. Compile tests and run apiTokens.postgres.integration and settingsEmailSecrets. Cases include issuance with session, missing scope, injected tenant, isolation, expiry, revocation race, audience mismatch, scope denial, rollback and metadata redaction. No deployment or real external token issued.
