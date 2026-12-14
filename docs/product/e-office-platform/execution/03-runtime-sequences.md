# 03 — Technical runtime execution flows
Conceptual sequences derived from current architecture and target design, not new implementation. Verify actual endpoints and ordering against source and existing domain contracts before coding; no invented state transition. Current Runtime V2 is ordered blocks, parallel steps within block, completion policies and four step types. No general in-flight branching or generic process subject until ADR.

## R01 — Application design and publish (current document type release; future application adapter)
```mermaid
sequenceDiagram
 participant B as Builder
 participant UI as Studio
 participant API as Backend Policy
 participant C as Compiler
 participant DB as PostgreSQL
 participant P as Authorized Publisher
 B->>UI: Edit draft
 UI->>API: Save expected version and metadata
 API->>DB: Check tenant scope and draft version
 API->>C: Validate schema and dependencies
 C-->>API: Issues or validated digest
 API-->>UI: Draft result and readiness
 P->>API: Review exact candidate and publish
 API->>DB: Recheck scope version and dependency locks
 API->>DB: Atomic immutable release and active pointer
 API-->>UI: Server-confirmed release
```
Reject stale review, invalid schema and unavailable dependency. Existing release operations remain canonical; future maker/checker behavior requires approved policy. No live records in builder preview by default.

## R02 — Requester draft, validation, generation and submit
Read allowed published type via GET /api/v1/form-instances/available-document-types -> POST /api/v1/form-instances with type ID -> GET scoped draft -> PUT data with expected_lock_version -> POST validate -> generation PREVIEW/OFFICIAL as configured (202 + status/artifact) -> materialize and submit through existing documented domain sequence. Do not equate materialize with submit if actual service separates them. Verify exact current service/transition and flags before implementation.
```mermaid
flowchart TD
 A[Allowed published type] --> B[Create pinned draft]
 B --> C[Enter and save canonical inputs]
 C --> D{Server validation}
 D -->|Invalid| C
 D -->|Valid| E[Preview resolved workflow and artifact if required]
 E --> F{Authorized submit and current version}
 F -->|Stale or denied| X[Reload or deny safely]
 F -->|Valid| G[Commit record and supported process intent]
 G --> H[Runtime V2]
```
Every step scoped to tenant, type/instance policy and actor. No arbitrary tenant or state supplied by client. Preview never substitutes official signed artifact. Synthetic GP amount threshold is only an example.

## R03 — Runtime task handling
```mermaid
flowchart TD
 A[Active ordered block] --> B[Eligible steps and participants]
 B --> C[Actor opens assigned task]
 C --> D{Current actor type state and scope valid?}
 D -->|No| X[Deny or stale conflict]
 D -->|Yes| E[Execute supported action]
 E --> F[Transaction and task lock]
 F --> G{Participant and block policy met?}
 G -->|No| B
 G -->|Yes| H[Complete and skip remaining per policy]
 H --> I{Next block?}
 I -->|Yes| A
 I -->|No| J[Terminal result and outbox]
```
Conceptual positive path; reject/cancel, failures and exact completion semantics follow existing runtime and handler contracts. Never complete a task only because UI reports success. Recheck eligibility after role revoke and race. Existing historical snapshots immutable.

## R04 — USB / internal / external signature
Assigned active task -> explicit signature method from backend -> authorized source artifact and field projection -> USB session (where required) bound to signer/field/source revision/hash/expiry -> local Agent certificate/PIN/private key operation -> backend validates returned signature and artifact/session -> commit signed revision and runtime completion only after authoritative verification. Internal/external have their separate existing flows; external invitation OTP scoped/expiring, no generic tenant identity. Failure/cancel/revocation/stale source -> no successful completion; retry via accepted existing protocol. Final LT policy and trust evidence independent of UI authorization. Real hardware acceptance required.

## R05 — Integration worker
Business transaction writes outbox intent -> worker claims with bounded lease/fence -> verifies committed tenant/context and approved binding -> executes external operation outside DB transaction -> commits outcome -> retry only if safe -> UNKNOWN_COMMIT requires lookup/reconciliation before any create replay. Secret resolution only server-side approved tenant binding, no arbitrary environment key. ERP flag remains disabled until scoped secrets/egress gates. No write to production ERP from test.

## R06 — AI Builder
Verified user/tenant/env + allowed metadata and budget -> model gateway -> structured proposed operations -> deterministic schema/reference/policy/compiler validation -> diff and human review -> apply to draft with version check -> normal review/publish path R01. Unsupported operation or malicious content rejected; no auto-publish, task approval, sign or unrestricted SQL/shell. AI Assistant separate read/advice path with ACL before retrieval/provider/output.

## R07 — API / CLI / MCP
Authenticate -> registered operation and channel allowlist -> scoped credential intersect Core permissions -> resource/field/state guard -> same domain operation -> bounded projection and audit. MCP listing not permission to call; revoke checked per call. Start read-only, no direct database. Remote OAuth/transport acceptance and draft write consent/idempotency separate gates.

## R08 — authorization decision and data query
Server identity -> tenant/env -> operation capability -> scope/ACL/explicit deny -> lifecycle/assignment/field -> allowed projection -> audit. Query predicates before count/pagination/search/report/export. Recheck mutable policy/state within critical transaction. Deny unknown, unavailable or forbidden paths. No admin bypass for signing or tenant data. See Authorization V2 for proposed migration from current policy.

For every actual implementation slice add exact sequence diagram including source method/controller/service, error states, transaction/lock/outbox, event and actor, API schemas, test IDs and rollback. No network inside business DB transaction.
