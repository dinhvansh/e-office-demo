# 05 — Permission administration UX (proposed, approval required)
Keep normal Workspace simple. Only authorized admin sees Admin > Access. Existing Design System remains source of truth; new screens require approved prototype and actual browser evidence.
 
| Screen ID | Screen | Main interactions | Security states |
|---|---|---|---|
| AUTH-UI-01 | Access overview | role/group/user counts, pending review, expiring grants | counts scoped, loading/empty/error; no content previews |
| AUTH-UI-02 | Users & memberships | select user, current memberships and status, assign/revoke | disabled user, pending invitation, wrong tenant, role ceiling |
| AUTH-UI-03 | Role list & editor | template/clone, grouped capability checklist, search, scope assignment | protected role read-only, unsaved draft, escalation denied |
| AUTH-UI-04 | Data access | select app/entity, record scopes and field matrix (read/write/export/mask) | explicit deny, sensitive fields default deny, conflicts explained |
| AUTH-UI-05 | Document type policy | visibility, subjects, actions, conditions, expiry | preserve legacy policy not edited, signed-state constraints |
| AUTH-UI-06 | Workflow task policy | assignee rule, role, step type, self-approval/limits | simulate only; no direct task impersonation |
| AUTH-UI-07 | Effective access explorer | select authorized subject/resource/action, simulate policy, explain safe reasons | no arbitrary record enumeration, diagnostics restricted |
| AUTH-UI-08 | Access review | expiring grants, least privilege, approve/revoke | maker/checker, audit, last-owner guard |
| AUTH-UI-09 | Service accounts/tokens | create scoped account, issue once, expiry, rotate/revoke | show secret once through controlled path, never log or read back |
| AUTH-UI-10 | External share/invitations | select record, recipient, permitted actions and expiry | revoke, expired, no tenant directory access |
| AUTH-UI-11 | Policy versions | draft diff, validate, simulate, review, activate/rollback | exact version reviewed, conflict, no silent live overwrite |
| AUTH-UI-12 | Audit/incident | filter actor/channel/operation/decision, authorized export | redacted, tenant-scoped, protected evidence |
 
## Critical UX journeys
Role creation: choose template -> capabilities -> scope -> conflict/grant ceiling preview -> save draft -> reviewer if privileged -> activate -> effective access check. Never use checked box as proof of authorization.
User assignment: identify tenant user -> choose role -> scope and expiry -> preview impact -> confirm -> audit and refresh/revoke cached access.
Field policy: select entity -> classify fields -> per-role read/write/export/mask -> preview with synthetic user context -> validate -> review/activate -> verify existing record. No impersonated live session.
Effective access: select actor + resource + action -> server evaluates current/draft policy without side effect -> explain capability, scope, explicit deny, state and obligations. Only authorized administrator sees full decision trace; ordinary user gets safe error.
Token: choose service account -> narrow scopes/resources -> expiry -> review -> issue once -> store safely -> revoke/rotate and verify last use. No copy of token in URL/log or screenshot.
 
Every screen: loading, empty, error/retry, denied, pending, stale version, success, keyboard/focus, desktop/tablet/mobile. Confirm destructive changes and show impact; no optimistic security grant. Before/after screenshots and UAT, not mock-only acceptance.
