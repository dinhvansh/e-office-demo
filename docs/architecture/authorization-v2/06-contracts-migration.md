# 06 — Proposed API, persistence and migration
No schema or API change in this PR. Names below are logical candidates, not existing tables/endpoints.
 
## Logical model
| Entity | Required attributes/constraints |
|---|---|
| principal / membership | principal kind/id, tenant, status; verified tenant relation |
| roles / capabilities | stable catalog ID, tenant/protected flag, version |
| role_binding | tenant, principal/group, role, scope kind/id, environment, expiry, grantor, revision |
| policy_version / policy_rule | tenant, resource type/scope, action, allow/deny, typed conditions, field projection, version/status |
| resource_grant | tenant, resource type/id, subject type/id, action, expiry, effect, issuer |
| service_account / credential | tenant, owner, scopes, resource restrictions, hash, expiry/revoke, last used |
| external_grant | invitation hash, tenant, record/version, allowed action, expiry/revoke and verification state |
| access_audit | tenant, actor/credential/channel, action, resource safe ref, policy version, outcome, reason, correlation, timestamp |
 
Composite tenant keys/foreign keys where possible; unique role/capability binding constraints; no unchecked polymorphic foreign reference. Validate subject/resource scope before writes. Explicit DENY vs absent grant distinct; never backfill false flags into new deny blindly. Append-only audit intent, retention policy, avoid secrets/PII. Evaluate RLS for new dynamic data with restricted DB role and transaction-local context; do not assume Prisma pooling-safe until tests.
 
## Candidate API operations (new version/compatibility ADR needed)
GET access/catalog; GET access/roles; POST access/roles/drafts; PUT access/roles/{id}/draft; POST access/roles/{id}/validate; POST access/roles/{id}/activate; POST access/bindings; DELETE access/bindings/{id}; POST access/evaluate; GET access/effective/self; POST access/policies/{id}/simulate; POST access/policies/{id}/activate; POST access/service-accounts; POST access/tokens; POST access/tokens/{id}/revoke; GET access/audit.
Every operation documents authenticated actor, required capability and scope, input/output schema, pagination, error contract, feature flag, audit, idempotency/version. Simulation never mutates and does not expose unauthorized content. No endpoint accepting arbitrary subject to perform real actions. Existing routes retained during migration.
 
## Migration stages
1. Inventory method/path/controller/service/worker, catalog key and actual guard; compare source and legacy RBAC docs; find unregistered actions and route bypasses. Baseline exact-SHA tests.
2. Map existing roles, legacy document type rules, ACL snapshot semantics and current super_admin behavior. Classify intended differences and user impact. Do not silently reinterpret roles or confidentiality levels.
3. Add policy vocabulary and shadow evaluator (no authority change); compare legacy and target decisions on isolated synthetic datasets; secure diff telemetry; classify discrepancies, especially target allows legacy denies. Unknown never auto-allow.
4. Additive schema migration, backfill and verify tenant relations, duplicate bindings, expiration, protected roles. Dry run, backup/restore, no destructive migration. Existing active workflow snapshots remain immutable.
5. Enable per resource/action behind default-off feature flags after negative tests, approval and UAT. Recheck active task/role changes, list and detail parity, revocation.
6. Migrate legacy tokens to scoped service accounts; no unbounded fallback; revoke/rotate with explicit compatibility deadline. Remote MCP/CLI after gate.
7. Remove legacy policy path only after coverage, operational evidence, rollback rehearsal. For rollback use approved compatible policy/version and fail closed; never restore broad grants just to recover availability.
 
## Concurrency and evidence
Role/policy activation and grant/revoke use revision/transaction. Mutations compare current security-relevant policy and state before commit. Audit privileged changes with previous/new policy IDs and approver; no raw credentials. Query authorization before pagination/count, not filter after fetching. Bulk/worker/storage authorization tests required.
