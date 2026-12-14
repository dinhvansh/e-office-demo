# 02 — UX blueprint and screen inventory (proposed, not approved)
## Product navigation
Workspace = everyday work; Studio = design and version applications; Admin = organization, security and infrastructure. Entry based on existing permissions; hiding a menu is not authorization. Existing paths remain reachable and old deep links continue to work. Do not launch a second workflow designer. New Application abstraction needs its own backend ADR; interim Studio uses Document Type + draft Release as context.

### Workspace
```text
[Logo / Workspace] [Search] [Notifications] [Account]
 Home | Tasks | My records | Applications | Documents
 ----------------------------------------------------
 [Create request]  [Needs action] [In progress]
 My tasks: title / requester / due / status / action
 Recent records: title / current step / updated
```
Primary task should be obvious. Dashboard prioritizes actionable work over technical counts. Hide release IDs, compiler hashes and technical jargon from employee view except diagnostics available to authorized users.

### Studio
```text
[Back to apps]  Payment Request  [Draft] [Preview] [Publish]
 Overview | Form | Workflow | Template | Integration | Test | Versions
 [Library]      [Canvas/selected artifact]      [Properties]
                  [Validation / dependency readiness]
```
Keep application context visible, draft/published distinct, preview before publishing, errors linked to exact field. Mobile editor uses tabs/ordered sections not three compressed columns.

### Admin
```text
[Organization] [Access] [Connections] [Security] [System]
 Search + selected settings section
 List/detail; role-gated actions and audit context
```

## Existing screen map and desired behavior
| Existing route | Target workspace/screen | Primary action | Important states / constraints |
|---|---|---|---|
| /login | Auth | Sign in | invalid/disabled/tenant inactive, loading; no new auth semantics |
| /forgot-password, /reset-password | Auth recovery | Request/reset | generic response, expiry, invalid token |
| / | Workspace home | Create request or open task | scoped counts, empty/loading/retry |
| /my-tasks | Unified inbox | Open active task | filters approve/sign, assigned actor, no skipped-task actions |
| /approvals | Inbox approval view | Open item | preserve deep links and query filters |
| /approvals/[id] | Task detail | Approve/reject | confirmation, pending, stale task 409, permission 403 |
| /requests/create | Create hub | Choose business type | feature off, no releases, retry, form or allowed upload |
| /requests/drafts/[formInstanceId] | Draft editor | Save / generate / submit | lock conflict, dirty state, required fields, reference freshness, attachments |
| /documents | Records/document list | Open record | ACL, filter, pagination, archive |
| /documents/[id]/flow | Record timeline | Inspect progress | snapshot, active step, audit context |
| /sign-requests | Signing list | Open request | scope and status; keep existing link |
| /sign-requests/create | Upload and route | Create signing request | valid PDF, recipients, task plan |
| /sign-requests/[id] | Record/sign detail | Contextual next action | draft/rejected/completed/void |
| /sign-requests/[id]/editor | Signature field editor | Save fields | coordinate/rotation, permissions, required fields |
| /sign-requests/[id]/internal-sign | Signing task | Sign | active task, method, PDF revision, USB agent |
| /sign-requests/[id]/sign | Existing signing entry | Continue | preserve navigation/eligibility |
| /sign/[token] | External signing | Verify then sign | expired/revoked/OTP failure; never log token |
| /audit/[documentId] | Record audit | Review | permission-gated evidence |
| /archive | Archive | Search/retrieve | read-only constraints and retention |
| /notifications | Notifications | Open related work | read/unread, invalid link |
| /profile | Account | Save profile | validation, session state |
| /document-types | Studio applications/types | Configure | feature flags, permissions, active status |
| /document-types/[id]/configure | Application config | Save draft / preview / publish | readiness, immutable releases, dependency checks |
| /workflows | Studio workflow catalog | Create/edit | active/draft, legacy deep links |
| /workflows/[id]/configure | Workflow Studio | Save / activate | ordered blocks, ALL/ANY/MINIMUM_N, assignments |
| /organization | Admin organization | Manage organization | role-filtered data, department hierarchy |
| /departments, /positions, /users | Admin directory | Manage | active status, constraints, permissions |
| /roles | Admin access | Manage role | deny-by-default, no privilege escalation |
| /external-orgs | Admin partners | Manage | validate identity, active status |
| /webhooks | Admin integrations | Configure / rotate | scoped keys, delivery history, secret safety |
| /settings/system | Admin system | Save configuration | SMTP test, watermark, errors |
| /settings/tenant | Admin workspace | Save settings | tenant isolation |
| /settings/billing | Admin billing | View plan | preserve licensing contract |
| /docs/webhooks-api-token | Developer help | Read | accurate scoped token behavior |
| /privacy, /terms | Public legal | Read | preserve legal text |

## Journey acceptance
Employee: home -> create -> select allowed type -> fill -> save -> preview -> review route -> submit -> track. Do not force exactly four screens if domain requires signature field placement or attachments.
Approver: task -> detail -> inspect data/PDF/history -> approve/reject -> confirmed server status; never present action on inactive task.
Signer: task -> one primary sign action -> existing configured signing method -> verify result -> return to task list. PIN stays local; external OTP and USB flows remain separate.
Builder: choose app/type -> draft release -> form -> workflow/conditions -> template if required -> integration if permitted -> test -> publish -> confirm version. Unmet dependencies block publish.
Admin: organization/access/connectors/security, progressive disclosure of advanced settings, confirmation and audit for mutations.

## Validation before UI rollout
Capture current authenticated screens at desktop/mobile with synthetic accounts. Measure completion, misnavigation, errors, time-on-task and subjective friction in 5 representative scenarios; compare proposed prototype and implemented UI. Collect baseline, do not invent metrics. Visual choices in this draft require owner approval; current Design System V1 remains in force. Existing color/radius/font/terminology preserved during structural extraction.
