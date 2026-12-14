# 02 — Target authorization architecture
## Model
Hybrid RBAC + resource ACL + attribute-based scope + relationship-based access + state policy. A role is a reusable capability set, not a business hierarchy. A department/position/manager relation is not itself a permission. A workflow assignment is a limited task relationship, not a permanent role.
Policy Decision Point (PDP) evaluates verified context and policy. Enforcement Points (PEP): HTTP route, domain command inside transaction, query/list filters, field projection, file URL issuance/download, worker, report, search, AI tool broker. Central policy vocabulary and decision contract, not necessarily a new microservice.

## Decision order (target)
1. Authenticate principal; verify expiry, issuer/audience where applicable, user/service account status, tenant membership and channel. Derive tenant server-side.
2. Require operation registration, feature flag, tenant entitlement and allowed channel. Token scopes intersect permissions, never expand them.
3. Resolve target resource within authorized tenant; unknown/mismatched resource returns safe not-found/denied response without revealing existence. Validate all parent/child IDs.
4. Check operation capability from active scoped role bindings OR explicitly registered task-bound/external grant. Task grant is narrow and cannot authorize general listing or other actions.
5. Evaluate data scope, record ownership/relations, explicit ACL, classification and environment. Explicit applicable deny overrides allows, including owner/admin in target. No match = deny.
6. Enforce lifecycle state, field read/write mask, assignment, segregation of duties, amount limits, approval/confirmation/MFA if required. These are hard constraints; a role cannot override them.
7. Recheck mutable state and security-critical policy under transaction/lock immediately before mutation; stale task/policy -> safe conflict. Idempotency bound to principal/tenant/operation/resource.
8. Return allow/deny, obligations, projection, policy version and internal reason codes. Enforce before data leaves server. Audit privileged mutations atomically or with durable intent, deny audit separately with rate limits and no sensitive payload.
 
No fail-open fallback on missing policy, unknown action, cache or unavailable decision service. Read availability handling must not leak. Permission union only across applicable positive bindings within scope; explicit deny dominates. Scope inheritance is explicit and bounded; no implicit parent department access.
 
## Inputs and output (target TypeScript contract)
```ts
type Channel = 'web' | 'rest' | 'cli' | 'mcp' | 'ai' | 'worker' | 'external';
type Decision = {
  allowed: boolean;
  policyVersion: string;
  reasonCodes: string[]; // internal only
  readableFields?: string[];
  writableFields?: string[];
  obligations: Array<'confirm' | 'step_up' | 'audit' | 'mask'>;
};
```
Subject context includes verified actor kind/id, tenant, membership, role binding scope, credential/session ID, scopes, channel. Resource context comes from trusted persistence, not request body. Include action, environment, resource hierarchy, state, classification, assignment, version. Never accept client-supplied isAdmin/actorId/allowedFields as authority. 
## Special cases
- Platform operator: infrastructure/tenant provisioning only; no tenant content by default. Tenant admin manages tenant, not automatic HR/Finance/Legal content access.
- Emergency access: separate break-glass capability with ticket/reason, step-up, explicit bounded tenant/resource/time, independent approval where feasible, monitoring and post-review. Cannot bypass signing identity, immutability or tenant boundary.
- Policy cache: key by tenant, principal, resource/policy version and operation; invalidate on membership/role/ACL/status changes. Establish and measure revocation SLA; privileged operations recheck current authority. Never use stale grants on failure.
- Worker: trusted operation-specific service identity; validate persisted tenant and intent; distinguish user-delegated commands (recheck current grants before new side effect) from already committed business events (service executes bounded committed intent, audit initiator). No ambient superuser.
