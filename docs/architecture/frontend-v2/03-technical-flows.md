# 03 — Technical flows and security boundaries
## Create form request (current behavior preserved in pilot)
```mermaid
sequenceDiagram
 actor User
 participant UI as Request picker
 participant Hook as useCreateRequest
 participant API as Authenticated API
 participant Core as Backend
 User->>UI: Open /requests/create
 UI->>Hook: load capabilities
 Hook->>API: GET available-document-types if enabled
 API->>Core: Authenticate, authorize, scope tenant
 Core-->>UI: Allowed published types
 User->>UI: Choose form
 UI->>Hook: createDraft(typeId)
 Hook->>API: POST /form-instances
 API->>Core: Validate release/type and actor
 Core-->>Hook: instance id
 Hook-->>UI: Navigate /requests/drafts/:id
```
Disabled capability and empty state keep existing PDF fallback. Network error has retry. Pending mutation disables form creation controls. Pilot does not fix the existing lack of a selected-type handoff on PDF fallback; evaluate separately with business acceptance. UI labels unchanged.

## Draft / release
Draft loads pinned release and canonical schema, input/attachments via existing APIs. Server evaluates/compiles schema, computed values and conditions. Save uses existing concurrency policy. Generation request uses stable generation key and outbox; worker produces verified PDF. Materialize creates source revision 0 and draft sign package; Core submit activates runtime. No UI command may create signed revision 1 or bypass server state.
Publish: validate readiness -> compile release/dependencies -> human confirmation -> server atomic publish -> query invalidation. Previously published versions and active instances remain immutable. Rollback is a new approved release or supported existing mechanism, never in-place mutation of pinned records.

## Workflow and signing
Ordered blocks, parallel steps, ALL/ANY/MINIMUM_N. Snapshot participant and policy at submit. Server checks active tenant/task/actor/type and locks instance; retry idempotency belongs to backend. Conditional plan is pre-submit only. Preserve status projection; UI never selects a branch at runtime.
Internal sign uses existing task eligibility, method and PDF revision. USB Agent stays local; do not send PIN/private key to backend or AI. External invitation and OTP are distinct trust boundaries. Access log redaction and cookie security changes are separate security tickets.
Outbox is durable PostgreSQL work, not Redis queue. UI should display pending/error/retry from server; do not claim final success before artifact verification.

## Security backlog (separate PRs; static review findings, not confirmed exploit)
| ID | Priority | Evidence | Fix / acceptance |
|---|---|---|---|
| SEC-001 | P0 before SaaS connector enable | integrationAdmin.service and integrationSync.service accept env references and configurable URLs | tenant-scoped allowlisted secret IDs and destinations; private network policy, negative cross-tenant/secret tests |
| SEC-002 | P0 before broad API access | apiTokens.service stores JSON array and authGuard maps token to creator | scoped expiring service-account tokens, atomic revocation, race tests |
| SEC-003 | P1 | auth-provider persists access token, production cookie secure default false | memory/BFF decision, secure production enforcement, CSRF strategy and refresh tests |
| SEC-004 | P1 | tenant helper/composite FKs cover core paths, exhaustive coverage not verified | tenant-scoped repositories, negative API/worker/storage tests, evaluate RLS with transaction-local context |
| SEC-005 | P1 | public token URL + Morgan combined | redact app/proxy logs and referrer; verify log fixtures |
| SEC-006 | P1 | DOCX security checks, converter in backend image | untrusted file sandbox, no network, quotas, malware scan policy |
| SEC-007 | P1 | compose defaults bind all interfaces; provisioning internal key | verify actual VPS firewall, private routes, secret rotation |
| SEC-008 | P1 | outbox stale lock and no demonstrated heartbeat at all paths | leases/fencing/idempotency, long job concurrency test |
| SEC-009 | P1 | production image copies all scripts and build deps | explicit runtime script allowlist, packaging smoke gate |
| SEC-010 | P1 | CI selected tests, manual deploy path | mandatory checks for exact SHA, SAST/SCA/secret/image scans, backup restore |

No production API probing or exploitation performed. Restrict connector features until the relevant security gate is accepted. Do not make feature UI imply compliance/certification.

## Future AI boundary
Prompt/document is untrusted data -> tenant-scoped AI gateway -> structured draft metadata -> deterministic existing compiler -> permissions/connector policy -> test -> authorized human publish. AI never gets raw credentials, shell, arbitrary SQL, direct workflow transitions or signer privileges. Limit payload, redact PII by policy, log model/version/cost/decision without raw sensitive prompts by default. No multi-agent requirement for MVP.
