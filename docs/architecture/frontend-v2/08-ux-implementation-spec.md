# 08 — Detailed UX implementation playbook (target concepts, not approved UI)
Current design system remains mandatory. This document defines proposed screen behavior and evidence required for redesign approval. No new routes/backend capabilities implied.

## Shared screen anatomy
Desktop: existing global shell, page title, one action, contextual status, main content, optional inspector. Mobile: same hierarchy, action visible, tabs/drawers for secondary content; no forced three columns. Table: search, filters, loading/empty/error/data, sort/pagination only when supported; row click and action menu distinct, no hidden destructive action. Detail: title/state, summary, main content, history/attachments, context actions. Editor: entity/draft/version, save status, preview/test, publish/activate, validation anchored to field. Use actual role/permission and server status; no invented counts.

## UX-WS-01 Home
Actor employee/manager. Entry / after auth. Prioritize actual assigned work, create action, recent records, app catalog (future capability). No duplicate dashboard navigation. Loading skeleton; empty inbox -> helpful empty text; error -> retry; no permission -> hide unavailable action. Clicking task opens its existing detail. Metric cards not mandatory. Measure time to first task and misnavigation.

## UX-WS-02 Create request
Actor authorized requester. Current /requests/create and /sign-requests/create coexist; target single discoverable create entry, retain deep links. Select type, available creation method based on server, form or PDF, input, preview/check, submit and status confirmation. Do not offer Upload PDF for FORM_ONLY. Do not silently lose selected type when switching to upload; separate approved feature to implement type handoff. Empty catalog distinguishes unavailable from not configured; retry network errors. Save draft if supported. Pending action disabled. New UI copy uses business language after owner approval.
Technical: existing GET available-document-types, POST form-instances, redirect drafts/id; later upload path mapping requires API/UX contract review. Tests: allowed type, no type, error/retry, failed mutation, pending, form/PDF, mobile, back/dirty.

## UX-WS-03 Draft editor
Header type + draft status; section navigation; labeled fields, required/optional, line items, references/attachments; sticky action where appropriate. Inline validation, server error mapping, stale reference indication. Show dirty/saving/saved/conflict separately. Preview/official generation only with saved canonical data. Review resolved workflow/assignees; SELECT_BEFORE_SUBMIT only, LOCKED read-only. Back preserves draft or confirms unsaved loss. No automatic publish/sign.
Technical: pinned release, current form runtime, lock_version, generated artifact, existing submit path. Tests: repeating rows, computed, currency/date locale, invalid field, attachments, stale conflict, generation failed/retry, user permission.

## UX-WS-04 Task inbox and approval
Current /my-tasks, /approvals, /approvals/[id]. Inbox groups work by actionable task type/state, not separate technical entities. Search/filter, empty/error/loading; task row title/requester/status/current action; detail summary, source evidence, comments/history, approve/reject (authorized only), confirmation if required, pending lock, success server refetch. On stale 409 refresh task and explain action already processed. On 403 no mutation. Keep old links. Test both tenants, different roles, active/skipped/terminal tasks, concurrency, keyboard.

## UX-WS-05 Record and document detail
Current /documents, /documents/[id]/flow, /sign-requests/[id], /archive, /audit/[documentId]. List: scoped records, current stage, owner, last update, filter; one record detail navigation. Detail: overview, document/PDF, activity, attachments, allowed actions. Distinguish business record from signed artifact; no editing immutable signed version. Archive read-only where required. Do not introduce a new generalized Business Record DB in UX-only change. Test ACL and historical revision, download, empty and pagination.

## UX-WS-06 Sign
Internal: existing task detail -> primary sign -> explicit method -> required fields -> verify result -> server-confirmed completion. USB Agent not available: clear install/start guidance, retry/cancel; do not change signing method implicitly. External: invitation -> OTP verification -> allowed document/fields -> sign/reject -> confirmation/expired/revoked handling. Token never shown in diagnostics. PDF editor: zoom/page/rotation, selected field/assignee, keyboard alternative, save; preserve geometry. Tests real hardware later; mocked success not proof of certificate or legal compliance.

## UX-ST-01 Studio catalog and configuration
Current /document-types and configure route. Role-gated list -> type context -> draft release, display current published version and readiness. Proposed nav Overview/Form/Workflow/Template/Integration/Test/Versions; no orphan standalone Form route. One primary action contextual (save/validate/publish), no publish if prerequisites fail. Explain unavailable integration/feature flags, not silently enabled. Review exact dependency manifest and validation results, confirm publish, show authoritative new version. Active runs use pinned old version.
Technical: existing version and release APIs; target Application entity requires separate ADR. Tests: missing template, invalid form, mismatched plan, publish unauthorized, conflict, version history, mobile.

## UX-ST-02 Form Builder
Three areas desktop: existing field palette, canvas, inspector. Mobile: ordered tabs, selected field remains visible and actionable. Field add/search, select, edit, duplicate, delete/undo, reorder with keyboard; only supported field types. General settings first, technical stable key/validation advanced; preserve stable ID and existing schema. Repeating table editor shows columns, label/type/limit, reorder; computed fields show dependencies and compiler errors. Preview as user using actual schema, no false success. Save status and dirty state always visible. Tests map to cookbook C0-C8.

## UX-ST-03 Workflow Builder
Existing three-step wizard. Step 1 metadata; Step 2 ordered block canvas, step palette, properties; Step 3 review and activate. Parallel blocks and completion policy explained in plain language. Select step, edit explicit type/assignment, add/reorder; validate eligible count; pre-submit condition from release context only. Preview resolved path; no runtime branch editing or free graph. Mobile uses sequential panels. Activation must be explicit and authorized. Tests map to cookbook D0-D7.

## UX-ST-04 Template / integration / release
Template: inspect allowed DOCX, map placeholders, validate bindings, preview output and error; source security inspection stays server-side. Integration: authorized admin chooses existing connection/mapping and test sandbox; no raw secret input to AI; show sync status/error/retry/reconcile, respect unknown commit. Keep ERP disabled for public SaaS until SEC gates. Release: dependency readiness -> test -> authorized publish -> history, no direct edit published artifacts.
 
## UX-AD-01 Organization and permissions
Current organization/users/departments/positions/roles/external-orgs. Group settings by business domain; list/search/detail, active/inactive, parent relationships and role assignments. Permission-sensitive mutation confirmation, show affected role and server result. Never equate menu visibility with security. Test least privilege, 403, invalid department hierarchy, user deactivation and tenant separation.

## UX-AD-02 Connections/system/billing/audit
Current webhooks/settings/system/settings/tenant/settings/billing. Group by purpose, advanced settings progressive disclosure. Explain secret status without exposing value, connection test result, rotation/expiry only after scoped token design implemented, SMTP test, settings save/error. Preserve licensing/tenant policy. Audit view scoped and redacted. Test access, errors and masked values.

## Approval checklist per screen
Screen ID; persona; current URL + capture; problem/evidence; new layout; primary/secondary actions; happy/error/empty/pending/permission states; mobile/keyboard; API/DTO/role map; test IDs; approved design decision; before/after screenshots; status. For acceptance record task time/errors and user feedback from real UAT, not estimates.
