# Wave 3 follow-up · Library and sender status

Baseline 16c901d423f05e5657561f8d495197fbe399122b. Branch feat/library-and-request-status. Scope covers the existing /documents and /sign-requests routes.

| Area | Change | Verification |
| --- | --- | --- |
| Sender summary | Add summary.rejected to GET /sign-requests/my-requests using the same tenant, owner and archive exclusions as the rejected list. Retain artifact_failed. | Mocked Prisma query test and browser status filters |
| Export | Existing POST /sign-requests/:id/retry-artifact, available only with RETRY_ARTIFACT. Show the aggregate warning from two failures and reset filters when opening the failed list. | Two failures, one allowed retry, one remaining, refresh and return to all |
| Library | Move current_only list and per-document download into feature API and hook. Preserve scoped cache key, source revision selection, PDF upload, lifecycle checks and server download policy. | Eight widths, keyboard, open type selector, search and reset, revoked download and catalog handoff |

No changes to schemas, storage, signing, workflow state, outbox, authorization or deployment. Roll back by reverting the merge. Local frontend lint and typecheck, backend typecheck and signRequestListFilter.test.ts passed. 25 Chrome tests used mocked APIs on local Next.js (document-library, home-upload-layout, request-picker, lifecycle-actions, sign-request-cancel-interaction, sign-request-list-layout). Screenshots under docs/ux/evidence/w3-library-status. GitHub checks on the PR track exact candidate SHA and builds. No production data, live export worker or hardware token exercised locally.

## Direct row navigation

Baseline 2cd4602eade94232316b0481da80e1256955749e. Both lists open their existing detail routes from the row via click, Enter or Space. Exclude controls, portalled menus and text selection. No changes to task inbox, API, tenant scope, storage, mutations or authorization. Local Chrome with mocked APIs passed ten tests across document-library, lifecycle-actions, sign-request-approval-progress, sign-request-cancel-interaction and sign-request-list-layout. Destination tests verify navigation only. Typecheck and focused lint passed. Eight viewport widths, captures under docs/ux/evidence/w3-row-navigation. Candidate SHA and CI recorded on the PR. No deployment.
