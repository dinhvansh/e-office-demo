# Screen behavior contract (draft)
Baseline 313ba856b3fcbbba65eebaf2bf14346515845054. All records here are UI specification candidates, not deployed screens or proof of authorization. Existing routes and special signing/public shell remain unchanged until approved implementation. Use current Design System and frontend/AGENTS; proposed layout requires owner approval.

## Required behavior for every applicable screen
- Loading: keep context visible, accessible skeleton/status; no duplicate writes. Empty: distinguish no data, no permitted data and unconfigured dependency without exposing restricted counts. Error: safe message, retry only safe operations, correlation ID when available. Denied: no content or action, no existence disclosure; permission hint is not authority. Pending: disable duplicate mutation. Stale: reload/resolve using server version, never overwrite silently. Success: show server-confirmed state and refresh affected cache.
- Desktop: shared page header/one primary action, list/detail/editor pattern; mobile: sequential tabs/drawer and no horizontal viewport overflow; keyboard/focus, labels and errors near controls. 390x844, 768x1024, 1366x768, 1920x1080.
- Every mutation must define actual API/DTO, server policy, state, audit, idempotency and rollback before coding. No invented API response. Source/target routes and permissions are reviewed separately from visual design.

## Target capability screens (42)
Target screen IDs are not URL decisions. Consolidate within app context; avoid route proliferation. Several target screens can map to an existing route or a tab/panel. Prototype only demonstrates a representative subset; each needs approved desktop/mobile visual and actual API/state contracts.

### P-01 — Application catalog
- Zone / persona: Workspace / Employee.
- Primary journey and UI anatomy: Search allowed published apps, favorite, start.
- Security: Launch entitlement and app/env scope.
- Acceptance: No draft/retired app; favorite never grants access.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-02 — Unified request intake
- Zone / persona: Workspace / Requester.
- Primary journey and UI anatomy: Type selection, method selection, data, route preview, submit.
- Security: Type policy + allowed method; preserve old links.
- Acceptance: Selected type handoff, form-only and retry.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-03 — My records and saved views
- Zone / persona: Workspace / Requester.
- Primary journey and UI anatomy: List/Kanban, filters/group, saved views, export.
- Security: Row/field before counts; export separate.
- Acceptance: No unauthorized card, group total or export.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-04 — Unified inbox
- Zone / persona: Workspace / Assigned actor.
- Primary journey and UI anatomy: Task priority/filter, inspect detail, act, refresh.
- Security: Active task/actor and allowed operation.
- Acceptance: Concurrency, skipped and delegated states.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-05 — Business record detail
- Zone / persona: Workspace / Participant.
- Primary journey and UI anatomy: Overview, fields, timeline, attachments, contextual actions.
- Security: App/env/record/field scope, lifecycle.
- Acceptance: Hidden field absent from every representation.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-06 — Application overview
- Zone / persona: Studio / App owner.
- Primary journey and UI anatomy: App context, environment, readiness, configure and test.
- Security: App owner no implicit record access.
- Acceptance: Wrong env and unauthorized configure denied.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-07 — Data entity designer
- Zone / persona: Studio / Builder.
- Primary journey and UI anatomy: Entity list, typed fields, relations, stable keys, validation.
- Security: Metadata vs live records separate.
- Acceptance: Invalid relation, duplicate key, retired key.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-08 — Form designer
- Zone / persona: Studio / Builder.
- Primary journey and UI anatomy: Palette, canvas rows/slots, inspector, formula and rules.
- Security: Draft-only and compiler authority.
- Acceptance: Reorder/undo, schema compatibility, visibility.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-09 — Workflow designer
- Zone / persona: Studio / Builder.
- Primary journey and UI anatomy: Ordered blocks, step types, participants, completion policies, plan preview.
- Security: V2 constraints, no free graph until ADR.
- Acceptance: Policy threshold and immutable runtime.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-10 — Document template studio
- Zone / persona: Studio / Builder.
- Primary journey and UI anatomy: Upload/scaffold/bind, preview, signature anchors.
- Security: Template ACL, secure converter.
- Acceptance: Missing placeholder and bad anchor.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-11 — Online editor / collaboration
- Zone / persona: Studio / Authorized editor.
- Primary journey and UI anatomy: Open draft, comments/track changes, save/version compare.
- Security: View/edit separate, external expiry; signed immutable.
- Acceptance: Conflicting/revoked save denied.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-12 — Integration mapping
- Zone / persona: Studio / Integration builder.
- Primary journey and UI anatomy: Choose approved connection, map, validate sandbox.
- Security: Secret bind separate, no arbitrary endpoints.
- Acceptance: Foreign credential and invalid mapping denied.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-13 — View and report designer
- Zone / persona: Studio / Report designer.
- Primary journey and UI anatomy: Columns, allowed filters, groups, aggregate, layout preview.
- Security: Source field and row scope before aggregate.
- Acceptance: Forbidden sort/filter/export denied.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-14 — Preview & simulation
- Zone / persona: Studio / Reviewer.
- Primary journey and UI anatomy: Synthetic actor/input, compiled schema, planned route and diagnostics.
- Security: No real impersonation, no side effect.
- Acceptance: No business record/outbox write.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-15 — Version/release review
- Zone / persona: Studio / Publisher.
- Primary journey and UI anatomy: Dependency diff, validate, review exact digest, publish.
- Security: Maker/checker, explicit PROD grant.
- Acceptance: Stale review rejected; old runs preserved.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-16 — AI Builder
- Zone / persona: Studio / Builder.
- Primary journey and UI anatomy: Brief, clarification, generated draft diff, apply accepted operations.
- Security: Scoped model context; compiler; no auto-publish.
- Acceptance: Injection, stale proposal, forbidden role grant.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-17 — Role and membership editor
- Zone / persona: Admin / Security admin.
- Primary journey and UI anatomy: Scope/expiry, capability matrix, review impact, activate.
- Security: Grant ceiling, protected role, maker/checker.
- Acceptance: No self-escalation or foreign scope.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-18 — Row/field policy
- Zone / persona: Admin / Data security admin.
- Primary journey and UI anatomy: Entity/role matrix, conditions, masks, export, simulate.
- Security: Default deny, explicit deny wins.
- Acceptance: Hidden JSON/PDF/report/AI field denied.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-19 — Effective access explorer
- Zone / persona: Admin / Security admin.
- Primary journey and UI anatomy: Subject/resource/action, policy version, safe trace.
- Security: Authorized simulation only; restricted diagnostics.
- Acceptance: No actual impersonation or resource enumeration.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-20 — Service accounts / token lifecycle
- Zone / persona: Admin / Security admin.
- Primary journey and UI anatomy: Purpose/scopes, expiry, issue once, rotate/revoke.
- Security: Separate principal, no user impersonation.
- Acceptance: Concurrent revoke, wrong audience and tenant.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-21 — Secret and connection policy
- Zone / persona: Admin / Secret custodian.
- Primary journey and UI anatomy: Masked bindings, rotate/revoke, destination policy.
- Security: No plaintext retrieval; role separation.
- Acceptance: Arbitrary env/URL/foreign binding blocked.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-22 — Audit and access review
- Zone / persona: Admin / Auditor.
- Primary journey and UI anatomy: Filters, evidence, expiring grants, review/revoke.
- Security: Scoped audit/export, redacted diagnostics.
- Acceptance: No secrets in log; revoke effective.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-23 — Legal entities and authority
- Zone / persona: Admin / Org/security admin.
- Primary journey and UI anatomy: Entity tree, memberships, effective dates, approval limits.
- Security: Explicit legal entity scope, no inherited access.
- Acceptance: Different entity and amount limit denied.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-24 — API / SDK portal
- Zone / persona: Developer / Developer.
- Primary journey and UI anatomy: Operation catalog, examples, scope and error contracts.
- Security: Docs safe; only allowlisted operations.
- Acceptance: Contract drift check and no secret examples.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-25 — CLI/MCP access management
- Zone / persona: Developer / Security admin.
- Primary journey and UI anatomy: Client registration, scopes, channel, revoke and audit.
- Security: OAuth/scoped token; read-first, default deny.
- Acceptance: Revoked tool call denied after discovery.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-26 — Tenant onboarding & branding
- Zone / persona: Admin / Tenant owner.
- Primary journey and UI anatomy: Tenant setup, role invites, verified domain and assets.
- Security: Provisioning vs tenant config separate.
- Acceptance: No duplicate tenant/foreign membership.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-27 — Usage and support
- Zone / persona: Admin / Billing admin/operator.
- Primary journey and UI anatomy: Metering, quota, service health, support requests.
- Security: No content by billing/ops role.
- Acceptance: Tenant-only usage and ticket-bound support.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-28 — Contract catalog/detail
- Zone / persona: Contracts / Legal/contract owner.
- Primary journey and UI anatomy: Template create, parties, negotiation, signature and history.
- Security: Contract/party/field ACL; artifact immutable.
- Acceptance: External party limited to assigned version.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-29 — Obligation / renewal
- Zone / persona: Contracts / Contract owner.
- Primary journey and UI anatomy: Owner, due date, evidence, status, amendment and reminders.
- Security: Scoped obligation; no signed overwrite.
- Acceptance: Duplicate reminder and unauthorized update.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-30 — Verification / provider evidence
- Zone / persona: Contracts / Reviewer/integration operator.
- Primary journey and UI anatomy: Artifact hash/trust results, partner receipt/status.
- Security: Verify authorized artifact; provider/legal gate.
- Acceptance: Unknown trust stays unknown; receipt validation.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-31 — Task/project workspace
- Zone / persona: Office / Project member.
- Primary journey and UI anatomy: Membership, assignments, boards, status and updates.
- Security: Project/record/field scope.
- Acceptance: Foreign task/card absent.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-32 — Calendar/meeting/booking
- Zone / persona: Office / Employee.
- Primary journey and UI anatomy: Availability, create booking, invite, cancel.
- Security: Room policy and calendar privacy.
- Acceptance: Concurrent booking conflict; private event masked.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-33 — Knowledge and news
- Zone / persona: Office / Publisher/employee.
- Primary journey and UI anatomy: Article draft, audience, publish, search, acknowledge.
- Security: Section/article audience; editor vs publisher.
- Acceptance: Revoked article not retrieved or shown.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-34 — Attendance
- Zone / persona: Office / Employee/HR.
- Primary journey and UI anatomy: Check-in/out, correction, review, approved export.
- Security: Own/team scope, correction and payroll separate.
- Acceptance: Duplicate check-in, unauthorized export.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-35 — Correspondence registry
- Zone / persona: Office / Registry clerk.
- Primary journey and UI anatomy: Incoming/outgoing register, route, dispatch and receipt.
- Security: Classification and dispatch authority.
- Acceptance: Number race and unauthorized dispatch.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-36 — OCR and recommendation review
- Zone / persona: AI / Reviewer.
- Primary journey and UI anatomy: Evidence/provenance, confidence, corrections, advisory suggestions.
- Security: Source/field ACL; human decision.
- Acceptance: Hidden data and automatic approval blocked.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-37 — Knowledge assistant
- Zone / persona: AI / Employee.
- Primary journey and UI anatomy: Authorized search, cited answer, feedback.
- Security: ACL before retrieval/output, revocation.
- Acceptance: Cross-tenant/revoked source denied.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-38 — IOC and dashboards
- Zone / persona: Analytics / Analyst.
- Primary journey and UI anatomy: Data source/mart, freshness, scoped KPI/alerts.
- Security: Source/mart/report row/field scope.
- Acceptance: Aggregate leak and stale source alert.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-39 — Risk and controls
- Zone / persona: Governance / Risk assessor.
- Primary journey and UI anatomy: Risk register, controls, tests, findings, action evidence.
- Security: Assessor/reviewer separation.
- Acceptance: Self-approval and foreign evidence denied.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-40 — Loan case
- Zone / persona: Vertical / Authorized reviewer.
- Primary journey and UI anatomy: Case intake, verification, approval and lender handoff.
- Security: Separate regulated-domain PRD and approval.
- Acceptance: No unapproved disbursement; privacy review.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-41 — eKYC and certification case
- Zone / persona: Identity / Identity reviewer.
- Primary journey and UI anatomy: Consent, provider status, evidence, retention.
- Security: Eligible provider; purpose and scope.
- Acceptance: No consent/wrong tenant denied.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.

### P-42 — Advanced trigger / subflow
- Zone / persona: Studio / Builder.
- Primary journey and UI anatomy: Trigger schedule, event, timer and branch preview.
- Security: Runtime ADR, bounded service identity, no arbitrary execution.
- Acceptance: Duplicate event/restart/cancel.
- Status: proposed, not approved/implemented. Common states and accessibility contract above apply.
