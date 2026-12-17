# Wave 3D · Admin workspace

Baseline be4c4e71077a17924e77354ad53f8d8f58962699 on main. Branch feat/wave3d-admin. The scope is the ten existing administration entry points. Review and deployment records belong to the PR and Actions runs.

## Changes and checks

| Routes | Previous behavior | Acceptance check |
| --- | --- | --- |
| /organization, /positions, /users | Wide directories and page-owned user and position requests | Narrow lists, department actions, search and pagination, read-only views, position status change and contact edits without resending credentials or unchanged roles. See [directory notes](../../../../frontend/features/organization/README.md). |
| /roles, /document-types | Browsing required scanning the whole list | Filter roles by name or description, types by code/name/description and status. Keep document access and form configuration separate. |
| /workflows | Duplicate title, overlapping filters, fixed minimum table width and native delete confirmation | One header, whole-row preview with independent links and menu, confirmation with the workflow name. A single status selector reflects the underlying active flag. Secondary document types are searchable. Parallel stages appear as branches. The wizard retains the three creation choices and draft safeguards. The inactive placeholders and incorrect creator attribution have been removed. |
| /external-orgs | Search could hide the pagination controls | Explicit current-page search and persistent page controls. Categories wrap. Server pagination and tenant boundaries are unchanged. |
| /settings/tenant, /settings/system | Unverified capacity and security claims, defaults writable after a failed load | Display actual document and active-user counts, keep missing values distinct from zero. Successful null configuration permits first setup. Failed reads require retry. Only settings:update can save or send a test. |
| /webhooks | Wide hook, token and log tables, controls offered regardless of write permissions | Fit rows to panel width, preserve masked URLs and log selection, separate create, update/test and delete/revoke actions. |

## Evidence and release boundary

Run frontend typecheck and lint, then Playwright with admin-organization-v2, admin-workspace-v2, webhook-log-filter, workflow-list-flow, workflow-configuration-model, workflow-layout-mode, workflow-parallel-blocks and workflow-studio-reorder. Browser fixtures intercept API calls. The admin matrix covers 360×800, 390×844, 430×932, 768×1024, 1024×768, 1366×768, 1648×928 and 1920×1080. [Selected screenshots](../../../ux/evidence/w3-admin) use fictitious data.

Wave 3A–C evidence covers the prototype, workspace, record views, workflow, document versions and archive through PR #58. PRs #64–75 cover the home, upload, signing, inbox, library, details and archive follow-ups. The intervening Wave 4 work has separate acceptance. This PR closes the scoped admin UI implementation after checks and merge. User acceptance remains separate. Exercise real DOCX/PDF output, USB Token and signature trust on the intended environment. ERP stays disabled by default. No SMTP, external delivery or live administrative write is required for these tests.

The legacy pending-account approve/reject endpoints are absent from the current users router. Their business policy and backend implementation remain open. No new privileged route, schema change, workflow runtime, outbox change or migration. Roll back by reverting the merge and deploying the previous frontend.
