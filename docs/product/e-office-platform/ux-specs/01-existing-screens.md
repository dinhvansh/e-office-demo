# Screen behavior contract (draft)
Baseline 313ba856b3fcbbba65eebaf2bf14346515845054. All records here are UI specification candidates, not deployed screens or proof of authorization. Existing routes and special signing/public shell remain unchanged until approved implementation. Use current Design System and frontend/AGENTS; proposed layout requires owner approval.

## Required behavior for every applicable screen
- Loading: keep context visible, accessible skeleton/status; no duplicate writes. Empty: distinguish no data, no permitted data and unconfigured dependency without exposing restricted counts. Error: safe message, retry only safe operations, correlation ID when available. Denied: no content or action, no existence disclosure; permission hint is not authority. Pending: disable duplicate mutation. Stale: reload/resolve using server version, never overwrite silently. Success: show server-confirmed state and refresh affected cache.
- Desktop: shared page header/one primary action, list/detail/editor pattern; mobile: sequential tabs/drawer and no horizontal viewport overflow; keyboard/focus, labels and errors near controls. 390x844, 768x1024, 1366x768, 1920x1080.
- Every mutation must define actual API/DTO, server policy, state, audit, idempotency and rollback before coding. No invented API response. Source/target routes and permissions are reviewed separately from visual design.

## Existing screen cards (39)

### E-01 — `/login`
- Zone / persona: Auth / Người dùng.
- Layout and interactions: Email, password; sign-in và recovery.
- Exceptional states: Phiên hết hạn, sai credential, disabled tenant, missing API config.
- Authorization and boundary: Auth server, không tin role từ client.
- Acceptance: Login hợp lệ, 401, 403, keyboard, không log password.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-02 — `/forgot-password`
- Zone / persona: Auth / Người dùng.
- Layout and interactions: Email, gửi yêu cầu reset, trở lại đăng nhập.
- Exceptional states: Pending, generic success, rate limit.
- Authorization and boundary: Không tiết lộ email tồn tại.
- Acceptance: Same response for known/unknown email.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-03 — `/reset-password`
- Zone / persona: Auth / Người dùng.
- Layout and interactions: Token-bound form, password/confirm, submit.
- Exceptional states: Token expired/used, policy error, success.
- Authorization and boundary: Token one-time, expiry, no logging.
- Acceptance: Reuse denied; valid reset changes credential.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-04 — `/`
- Zone / persona: Workspace / Nhân viên.
- Layout and interactions: Assigned tasks, recent records, primary create action.
- Exceptional states: Loading, empty inbox, retry.
- Authorization and boundary: Scoped list and counts; no admin aggregates.
- Acceptance: Foreign record/count absent; mobile navigation.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-05 — `/approvals`
- Zone / persona: Workspace / Approver.
- Layout and interactions: Assigned queue, filters, pagination, open active task.
- Exceptional states: No assignment, stale item, retry.
- Authorization and boundary: Self-scoped task relation.
- Acceptance: Skipped tasks not actionable.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-06 — `/approvals/[id]`
- Zone / persona: Workspace / Approver.
- Layout and interactions: Summary, evidence, comment, decision, history.
- Exceptional states: 403, stale 409, pending, result.
- Authorization and boundary: Active task, actor/type/state, evidence ACL.
- Acceptance: Double decision one effect; wrong actor denied.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-07 — `/archive`
- Zone / persona: Workspace / Custodian.
- Layout and interactions: Archived list, filters, detail/download; restore only supported.
- Exceptional states: Empty, retained/held, denied.
- Authorization and boundary: Archive/read/download/restore/purge separate.
- Acceptance: Hold blocks purge; foreign archive denied.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-08 — `/audit/[documentId]`
- Zone / persona: Record/Admin / Auditor.
- Layout and interactions: Timeline, actor/event, approved evidence export.
- Exceptional states: Restricted event, empty, export pending.
- Authorization and boundary: Scoped audit; redact secrets.
- Acceptance: Other tenant denied; sensitive data redacted.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-09 — `/departments`
- Zone / persona: Admin / Org admin.
- Layout and interactions: Tree/list, parent selector, create/edit/disable.
- Exceptional states: Cycle, duplicate code, invalid parent.
- Authorization and boundary: Org scope; not business data clearance.
- Acceptance: Hierarchy cycle and foreign parent rejected.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-10 — `/document-types`
- Zone / persona: Studio / Builder.
- Layout and interactions: Catalog, feature status, open type configuration.
- Exceptional states: Draft/unpublished, feature off, denied.
- Authorization and boundary: Type configuration capability vs record read.
- Acceptance: Unauthorized type config denied.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-11 — `/document-types/[id]/configure`
- Zone / persona: Studio / Builder/publisher.
- Layout and interactions: Release context, Form/Template/Flow/Integration, validate and publish.
- Exceptional states: Dirty, lock conflict, dependency missing, invalid compile.
- Authorization and boundary: Draft/review/publish separate; immutable release.
- Acceptance: Old version unchanged; unauthorized publish denied.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-12 — `/documents`
- Zone / persona: Workspace / Requester/custodian.
- Layout and interactions: List, metadata search, classification, upload, view/download.
- Exceptional states: Empty, upload rejected, denied, archived.
- Authorization and boundary: Record ACL; separate view/download/create.
- Acceptance: Hidden rows/count; upload and file ACL tests.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-13 — `/documents/[id]/flow`
- Zone / persona: Workspace / Participant.
- Layout and interactions: Pinned runtime blocks/tasks, progress and evidence.
- Exceptional states: Legacy snapshot, terminal, no action.
- Authorization and boundary: Scoped record and task history.
- Acceptance: Snapshot matches server; skipped cannot act.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-14 — `/external-orgs`
- Zone / persona: Admin / Org admin.
- Layout and interactions: Partner list, create/edit, active status.
- Exceptional states: Duplicate identity, inactive, denied.
- Authorization and boundary: Scoped partner metadata; no tenant directory sharing.
- Acceptance: Foreign partner mutation rejected.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-15 — `/my-tasks`
- Zone / persona: Workspace / Employee.
- Layout and interactions: Unified active tasks, approval/sign filters, history.
- Exceptional states: No tasks, stale, retry.
- Authorization and boundary: Task-bound access; no broad role workaround.
- Acceptance: Assigned action only, refresh after completion.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-16 — `/notifications`
- Zone / persona: Workspace / Employee.
- Layout and interactions: Own unread/read, deep links, mark read.
- Exceptional states: Empty, expired target, fetch error.
- Authorization and boundary: Own event and target permission recheck.
- Acceptance: Revoked link denied; no other user events.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-17 — `/organization`
- Zone / persona: Admin / Org admin.
- Layout and interactions: Organization hierarchy, members, departments.
- Exceptional states: No access, invalid hierarchy, loading.
- Authorization and boundary: Scope-bound hierarchy, no implicit clearance.
- Acceptance: Different legal entity not visible without grant.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-18 — `/positions`
- Zone / persona: Admin / Org admin.
- Layout and interactions: Position list, hierarchy/configuration, membership reference.
- Exceptional states: Duplicate, in-use, invalid.
- Authorization and boundary: Position not automatic RBAC or confidentiality.
- Acceptance: Update never grants content implicitly.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-19 — `/profile`
- Zone / persona: Account / Employee.
- Layout and interactions: Personal profile, language, password/avatar settings.
- Exceptional states: Validation, upload error, reauth.
- Authorization and boundary: Self only, no role/tenant edit.
- Acceptance: No mass assignment of role.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-20 — `/requests/create`
- Zone / persona: Workspace / Requester.
- Layout and interactions: Allowed published type and form/upload choice.
- Exceptional states: Feature off, empty, network retry, pending.
- Authorization and boundary: Type create + feature + tenant.
- Acceptance: FORM_ONLY no PDF; selected draft payload.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-21 — `/requests/drafts/[formInstanceId]`
- Zone / persona: Workspace / Requester.
- Layout and interactions: Section editor, repeating rows, attachments, save, preview, submit.
- Exceptional states: Dirty, validation, conflict, generation retry.
- Authorization and boundary: Own/authorized draft; field write, canonical server data.
- Acceptance: Lock conflict, exact release, invalid field.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-22 — `/roles`
- Zone / persona: Admin / Security admin.
- Layout and interactions: Role list, grouped permissions, member impact.
- Exceptional states: Protected role, grant ceiling, stale revision.
- Authorization and boundary: Scoped grant authority; no self-escalation.
- Acceptance: Unauthorized grant denied; audit diff.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-23 — `/settings/billing`
- Zone / persona: Admin / Billing admin.
- Layout and interactions: Plan, entitlement, usage and support information.
- Exceptional states: Unavailable plan, quota, error.
- Authorization and boundary: Billing metadata only.
- Acceptance: Billing rights do not grant record access.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-24 — `/settings/system`
- Zone / persona: Admin / System admin.
- Layout and interactions: SMTP/watermark/settings, test and save.
- Exceptional states: Masked secret, validation, test failure.
- Authorization and boundary: System config separate from tenant content.
- Acceptance: No plaintext secret; denied mutation.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-25 — `/settings/tenant`
- Zone / persona: Admin / Tenant owner.
- Layout and interactions: Tenant settings and workspace config.
- Exceptional states: Invalid config, pending, conflict.
- Authorization and boundary: Own tenant, scoped settings capability.
- Acceptance: Foreign tenant update denied.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-26 — `/sign-requests`
- Zone / persona: Workspace / Requester/signer.
- Layout and interactions: Scoped sign request list, status and open detail.
- Exceptional states: Empty, void, expired, retry.
- Authorization and boundary: Sign request ACL and task scope.
- Acceptance: Foreign records absent.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-27 — `/sign-requests/create`
- Zone / persona: Workspace / Requester.
- Layout and interactions: PDF upload, select type and configured recipient/route.
- Exceptional states: Invalid PDF, missing assignment, pending.
- Authorization and boundary: Create policy and allowed recipient scope.
- Acceptance: Reject invalid file, duplicate submit avoided.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-28 — `/sign-requests/[id]`
- Zone / persona: Workspace / Participant.
- Layout and interactions: Summary, PDF, history, contextual next action.
- Exceptional states: Terminal, denied, stale state.
- Authorization and boundary: Record ACL and active task.
- Acceptance: No action when task inactive.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-29 — `/sign-requests/[id]/editor`
- Zone / persona: Signing studio / Preparer.
- Layout and interactions: PDF viewer, page/zoom/rotation, fields and assignee, save.
- Exceptional states: Unsaved, missing required fields, invalid coordinates.
- Authorization and boundary: Prepare/edit distinct from sign; revision bound.
- Acceptance: Geometry at rotated page, foreign field denied.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-30 — `/sign-requests/[id]/internal-sign`
- Zone / persona: Signing / Assigned signer.
- Layout and interactions: Explicit method, required fields, Agent guidance, sign.
- Exceptional states: Agent unavailable, cancel/PIN failure, stale source.
- Authorization and boundary: Active task, actor/field/hash, PIN local.
- Acceptance: Wrong signer/source denied; hardware acceptance.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-31 — `/sign-requests/[id]/sign`
- Zone / persona: Signing / Assigned signer.
- Layout and interactions: Existing sign entry, eligible method and status.
- Exceptional states: Expired task, wrong method, denied.
- Authorization and boundary: Do not infer method or eligibility from UI.
- Acceptance: Preserve deep link and current backend guard.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-32 — `/users`
- Zone / persona: Admin / Org admin.
- Layout and interactions: User list, invite, role membership, disable.
- Exceptional states: Duplicate, inactive, last-owner protection.
- Authorization and boundary: Membership scope and grant ceiling.
- Acceptance: Disable/revoke current access; no self-elevation.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-33 — `/webhooks`
- Zone / persona: Admin / Integration admin.
- Layout and interactions: Endpoint/event list, delivery history, credential status.
- Exceptional states: Failed delivery, revoked token, masked secret.
- Authorization and boundary: Egress/credential separate; scoped retry.
- Acceptance: No unapproved destination; no secret logs.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-34 — `/workflows`
- Zone / persona: Studio / Builder.
- Layout and interactions: Flow catalog, draft/active filter, create/edit.
- Exceptional states: Invalid workflow, in-use, denied.
- Authorization and boundary: Design vs activate separate.
- Acceptance: Published running snapshot unchanged.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-35 — `/workflows/[id]/configure`
- Zone / persona: Studio / Builder/publisher.
- Layout and interactions: Metadata -> ordered canvas -> review/activate.
- Exceptional states: Invalid assignee/policy, dirty, stale.
- Authorization and boundary: Supported V2 only; release context.
- Acceptance: Sequential/parallel payload, keyboard reorder.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-36 — `/docs/webhooks-api-token`
- Zone / persona: Developer / Developer.
- Layout and interactions: Versioned API docs, scopes, examples and errors.
- Exceptional states: Unknown version, missing docs.
- Authorization and boundary: No real credential in examples.
- Acceptance: Documented vs current route contract parity.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-37 — `/privacy`
- Zone / persona: Public / Visitor.
- Layout and interactions: Approved privacy policy and contact.
- Exceptional states: Unavailable content.
- Authorization and boundary: No fabricated legal claims.
- Acceptance: Legal owner approval and readable mobile.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-38 — `/sign/[token]`
- Zone / persona: External / External signer.
- Layout and interactions: Invitation, OTP, scoped PDF/fields, sign/decline.
- Exceptional states: Expired/revoked, invalid OTP, stale task.
- Authorization and boundary: Invitation/action/field/expiry; no token logs.
- Acceptance: Other invitation denied; expiry and revoke.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.

### E-39 — `/terms`
- Zone / persona: Public / Visitor.
- Layout and interactions: Approved terms and version/contact.
- Exceptional states: Unavailable content.
- Authorization and boundary: Legal approval, no implied certification.
- Acceptance: Readable mobile and version evidence.
- Current screenshot / approved redesign / actual UAT: NOT VERIFIED in this session.
