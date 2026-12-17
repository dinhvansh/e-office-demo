# Wave 3 · Sender request list

Branch feat/sign-request-list-v2. Baseline a2745356548dcab50478934926c47225c6fdeaa7. Apply the approved task inbox layout to /sign-requests. Status counters replace duplicate filters and represent all requests owned by the sender. Search, step, document type and date filters narrow the list. The pending personal task count opens /my-tasks?view=active.

| Layer | Before | After | Verification |
| --- | --- | --- | --- |
| UI | Separate table and mobile cards | Shared RequestList with current step, all active actors, progress and actions | Eight widths, open date picker and action menu |
| Requests | Inline network and mutation state | Feature model, API and scoped useRequestList hook | Existing payloads and available_actions, cancellation, deletion and archive menus |
| Dialog | Immediate removal, separate cancellation | Explicit confirmation for both and keyboard focus recovery | Dismissal, blank reason, successful refresh and retryable errors |
| Backend | Pending filter omitted pending_signature and generating_artifact | Same five statuses as active count, unchanged owner and tenant constraints | Query test with mocked delegates |

Seven focused Chromium tests against local Next.js with mocked responses and five backend tests passed. TypeScript checked both projects. Evidence under docs/ux/evidence/w3-request-list. Build and review are recorded on the PR. No production test, deploy, schema change or live notifications. Revert both commits to roll back.
