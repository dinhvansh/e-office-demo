# Wave 3A · EX07 · M2.01, M2.02, M2.10

Base 39f3ee9, feat/w3a-workspace-home. Scope limited to the authenticated home and shared navigation. Keep the header portal, module colors, desktop rail, existing role filters and links. Promote current tasks and personal notifications over analytics. Use direct mobile destinations and move feedback away from list rows. Exclude studio, editor and signing geometry changes.

Use the authenticated my-tasks endpoint for personal actions and notifications for the current account. Reuse the server's next_action, never infer a grant from counts. Keep create actions conditional on capability and permission. No mutation, new authority, API, migration, storage, workflow, outbox, ERP, signing or deployment change. Keep synthetic fixtures out of product code.

Check the authenticated baseline, seven viewport widths, mobile overflow and focus return, limited accounts, loading, empty, error/retry and task destinations. Run lint, typecheck, browser regressions and CI. Record sandbox and mocked evidence separately. Revert this UI change to restore the previous layout.

## Verification

Authenticated Chromium on Next.js, Express, PostgreSQL 16 and Redis 7 with synthetic demo records. Baseline 1366 and 390. Checked 360, 390, 430, 768, 1366, 1648 and 1920 after the change. No outer or main horizontal overflow. Verified five pending approvals, sample notifications, direct navigation, More menu keyboard return and feedback dialog dismissal. Test fixtures supplied the required workflow_instance_id missing from the legacy seed script. The optional demo-access route is disabled. No external signing, upload or ERP calls.

Nine focused Playwright checks passed, including a limited user, mock sign/OTP routing and retry, four navigation profiles, unauthenticated redirect and the sidebar contract. Typecheck and lint passed. The application still uses its existing analytics and existing sidebar groups. Global search, calendar, AI, advanced routing and production acceptance remain separate work.
