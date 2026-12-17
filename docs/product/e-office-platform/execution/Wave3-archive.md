# M3.03 · Archive workspace follow-up

Baseline 95ef051062c29af44ff2a40789eddbbd7d339821. Branch feat/archive-workspace-v2. Existing archive web interface only. This change does not certify retention policy or legal holds.

| Area | Before and after | Verification |
| --- | --- | --- |
| /archive | At 390px the main content used 453px. Use library rows, linked titles, reason, previous state, filing time and request reference. | Eight widths, filter menu, keyboard, no horizontal overflow, no duplicate View |
| Query | GET /archive/documents with encoded search. Scope cache by tenant and user, filter the returned set by previous state and show ten per page. | Denied view makes no archive requests. Exercise list error, retry and empty search. |
| Restore | POST /archive/documents/:id/restore. Completed documents stay completed. Other documents return to cancelled. Use response for feedback. | Both outcomes, abort, focus recovery and last row on page |
| Permanent deletion | DELETE /archive/documents/:id/permanent, existing super admin and permission requirements. | Mocked denial and manual retry, no automatic write retries, restricted roles, confirmation with record identity |

Feature API and hook own transport and invalidation. The server remains authoritative for tenant, access, transaction, audit and storage. No changes to workflow, schema, signing, outbox or deployment. Local Chrome with mock API responses, archive, localization and document detail regression checks. Frontend typecheck and lint. Evidence in docs/ux/evidence/w3-archive and commit-specific CI on the PR. No real restore or deletion. Revert the merge to roll back.
