# 04 — Record, field, document and workflow policy
## Data permission hierarchy
Tenant -> environment -> application -> entity -> record -> field/attachment -> operation. Every layer must permit; record ACL never grants an otherwise forbidden field. Explicit deny wins. New sensitive field defaults deny until classified and assigned. Policy definitions separate read visibility, editability, export, masking, filter/sort/group/aggregate/search usage and AI retrieval. UI hide is not data protection.
 
Example Payment Request (synthetic):
| Actor | Record scope | Read fields | Write/actions |
|---|---|---|---|
| requester | own | allowed request fields, own attachments, status | editable draft fields; submit when valid |
| department lead | explicit department grant | permitted summary only | no edit unless separately granted |
| active manager task | assigned record | amount, purpose, approved evidence | decision/comment only |
| Finance active reviewer | assigned or explicit Finance scope | amount, vendor/accounting detail permitted | designated review fields only, decision |
| CEO active task | assigned when configured route | decision summary and authorized supporting data | approve/reject only |
| builder | app metadata | synthetic sample only by default | schema/form draft, not live amounts |
| auditor | explicit scope | evidence as allowed | read; export separate |
| integration service | specific mapping/operation | minimum required mapped fields | controlled ERP outcome fields only |
 
Salary, bank info, identity, medical and confidential contract fields require classification. Field-level mask applied server-side to JSON, PDF/export, activity diffs, notifications, reports, search snippets, AI context, MCP responses and cached results. Prevent leaks through counts, sorting, filtering, joins, aggregates and validation error messages. For generated PDF containing restricted data, either authorize full artifact or create explicit approved redacted rendition; do not rely on UI masking of PDF.
 
## Record lifecycle
| State (conceptual; map to actual enums) | Policy |
|---|---|
| Draft | owner/authorized editor only; optimistic version check |
| Submitted/in progress | freeze canonical inputs unless existing explicit amend/rework rule; task actions separately scoped |
| Rejected/rework | allowed resubmit/edit via existing business rule; do not change historical evidence |
| Completed/signed | immutable canonical artifact and audit; new revision/amendment through approved process |
| Archived | scoped read/restore as policy; purge separate and retention/hold checked |
 
## Task authorization
Task action requires correct tenant, instance, active task, assignee or accepted delegate, explicit step type, allowed operation, current state/lock, applicable read/evidence access, separation of duties and limits. Prior participation only grants historical access if policy says so; no future/skipped/completed task action. ALL/ANY/MINIMUM_N completion remains Runtime V2. Parallel race tests and idempotency mandatory.
Self-approval denied by proposed default; configurable exceptions need explicit policy and audit, not silent manager/owner bypass. Thresholds use canonical server amount/currency; field updates after submit cannot silently change resolved plan. If access revoked or user disabled, block new action; authorized reassignment/delegation path must be explicit, with audit and no identity substitution. Delegation/escalation advanced runtime needs ADR, not implied current capability.
 
## Signing
Internal electronic, USB and external OTP are distinct. Bind sign authorization to active task, signer, allowed fields, document revision/hash and expiry/session. PIN/private key remain local. Invitation grants only scoped record/operation; revoke/expire and verify OTP before sensitive access according to accepted contract. No AI/service account sign as employee. Certificate trust verification separate from authorization. No admin override of signature identity or immutable artifact.
 
## ACL/attachment/export
Share grants limited to permitted grant ceiling, resource and expiry; revocation checked on access. Download separately from view; short-lived scoped object URL only after authorization, no reusable public URL. Attachment parent relation and action guard on every operation. Export/import/bulk requires per-item/field policy, limits, safe failure and audit. Reports compute from authorized rows/fields before aggregation. Cache and search indexes cannot broaden visibility. Retention/legal hold blocks purge; no hard delete via generic admin UI.
