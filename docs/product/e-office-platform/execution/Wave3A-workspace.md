# Wave 3A · EX07 · M2.01, M2.02, M2.10

Base 39f3ee9, feat/w3a-workspace-home. Scope limited to the authenticated home and shared navigation. Keep the header portal, module colors, desktop rail, existing role filters and links. Promote current tasks and personal notifications over analytics. Use direct mobile destinations and move feedback away from list rows. Exclude studio, editor and signing geometry changes.

Use the authenticated my-tasks endpoint for personal actions and notifications for the current account. Reuse the server's next_action, never infer a grant from counts. Keep create actions conditional on capability and permission. No mutation, new authority, API, migration, storage, workflow, outbox, ERP, signing or deployment change. Keep synthetic fixtures out of product code.

Check the authenticated baseline, seven viewport widths, mobile overflow and focus return, limited accounts, loading, empty, error/retry and task destinations. Run lint, typecheck, browser regressions and CI. Record sandbox and mocked evidence separately. Revert this UI change to restore the previous layout.

## Verification

Authenticated Chromium on Next.js, Express, PostgreSQL 16 and Redis 7 with synthetic demo records. Baseline 1366 and 390. Checked 360, 390, 430, 768, 1366, 1648 and 1920 after the change. No outer or main horizontal overflow. Verified five pending approvals, sample notifications, direct navigation, More menu keyboard return and feedback dialog dismissal. Test fixtures supplied the required workflow_instance_id missing from the legacy seed script. The optional demo-access route is disabled. No external signing, upload or ERP calls.

Nine focused Playwright checks passed, including a limited user, mock sign/OTP routing and retry, four navigation profiles, unauthenticated redirect and the sidebar contract. Typecheck and lint passed. The application still uses its existing analytics and existing sidebar groups. Global search, calendar, AI, advanced routing and production acceptance remain separate work.

## M2.01 / M2.10 · Floating mobile navigation

Owner requested a glass-style floating bottom menu on the authenticated mobile shell. Base 99cc462. Keep permission filtering, desktop navigation, routes and all business contracts unchanged. Reserve space for the dock and device insets. Use opaque fallback for increased contrast, reduced transparency or missing backdrop filter support. Revert the layout, mobile component, CSS module and corresponding regression together.

Next.js with mock API responses on Chromium, including touch, Escape, focus return, expanded menu, final scroll position and desktop hiding. Widths 320, 360, 390, 430, 768, 1366, 1648 and 1920, including 390 × 640. Ten focused browser and contract tests, lint and typecheck passed. Native iOS Safari and hardware insets remain unverified.

## EX07 · M2.01 / M2.02 / M2.10 · Dashboard fidelity

Baseline 991a7e6. Compact shared navigation, home search over the existing filtered menu, authenticated task preview and monthly calendar. The only extra read is the existing document flow for a personal task with documents:read, keyed by tenant, principal and document. The API remains authoritative for resource access. No changes to templates, runtime, database, storage, transactions, outbox or deployment. Check denied reads, keyboard navigation, seven viewport widths and the floating dock. Rollback by reverting this UI slice.

Authenticated Chromium with synthetic PostgreSQL 16 and Redis 7 on loopback passed 360×800, 390×844, 430×932, 768×1024, 1366×768, 1648×928 and 1920×1080 with zero horizontal overflow. Checked progress on tab change, keyboard, menu, feedback, navigation and focus return. See docs/ux/evidence/w3a-dashboard-{390,1366}.png. Mocked API mobile checks also passed 320×568 and 390×640. Lint and typecheck passed. Focused Playwright 11/11 passed including restricted navigation and a denied document read. One earlier cold development compilation exceeded the unmodified 5s navigation assertion. Rerun after compilation passed.

The directory searches permitted screens only. Calendar is month navigation only. First eligible task of the active tab supplies progress. No invented meetings, AI, module destinations, priority or extra shortcuts. The synthetic tenant has four shortcuts and no notifications. Existing analytics remain below the workspace. Exact candidate and CI are recorded in the linked PR and Actions runs.

## EX07 · M2.01 / M2.10 · Personal account menu

Baseline fc77f48. Header, profile tabs and EX06 offline review only. The signed-in user manages their own profile via existing /users/profile routes and POST /users/change-password with the current and new passwords. No user or tenant IDs accepted by the UI for this action. Existing server validation, demo limitations, session semantics, logging and authorization remain unchanged. No API, database, workflow, artifact, transaction, outbox or deployment changes. Offline preview does not collect passwords. Revert this slice for rollback.

Chromium with local Express, PostgreSQL 16 and Redis 7, synthetic account. Checked menu bounds at 320, 360, 390, 430, 640, 641, 768, 850, 851, 1024, 1100, 1366, 1648 and 1920. Verified deep links between profile tabs, avatar upload, typed signature save, VI/EN, incorrect current password, successful update and sign-in again with the new password. See docs/ux/evidence/w3a-account-{390,1366}.png. No USB Token signing exercised. Lint and typecheck passed. Playwright i18n and workspace 8/8, offline review 18/18 including popup toggle, keyboard dismissal, narrow brand and personal preferences. Exact head and remote checks in the associated PR.
