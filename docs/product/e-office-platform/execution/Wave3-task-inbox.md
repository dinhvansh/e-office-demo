# Wave 3 · My tasks

Branch feat/task-inbox-v2, baseline 879fc3a74e93e23ed66b15520572b1997a5f6f2d. Align /my-tasks with the approved sender, signer and approver workspaces. DashboardHeaderPortal supports an optional short mobile title while retaining the full accessible name. Existing routes keep their titles.

| Layer | Before | After | Verification |
| --- | --- | --- | --- |
| List | Separate table and mobile cards | One responsive TaskList with document number, step or signing order, owner, creation date, status and action | Eight widths from 360 to 1920, desktop and mobile screenshots |
| Controls | Separate filter card and verbose status text | Combined filters and list, compact mobile statistics and shared status tags | Keyboard tabs, selection, Escape, focus and open menu bounds |
| Data | useTaskInbox and inbox.api | Unchanged filters, paging, tenant and user scope, five-second polling and server-authoritative actions | Back navigation, skipped and completed tasks, missing target and actionable routes |
| Deadlines | Not displayed | Show due date when supplied for an actionable task | Approval fixture with due date, signing fixture without one |

Six local Chromium cases against Next.js with mocked API data passed, including recovery to an empty list. Evidence under docs/ux/evidence/w3-task-inbox. No backend, authorization, schema or deployment changes. Production UAT not run. CI build and review results recorded on PR. Revert this commit as a unit to roll back.
