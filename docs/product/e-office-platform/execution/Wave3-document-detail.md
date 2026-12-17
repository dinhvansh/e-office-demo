# Wave 3 follow-up · Document detail and revision history

Baseline 67949d51b35aadcb09cb5550e41a6fca30129021. Branch feat/document-detail-revisions. The production run for the baseline is separate from this PR.

| Area | Change | Check |
| --- | --- | --- |
| Document flow | Retain PDF viewer and action permissions, expose allowed downloads directly. Show server progress and current revision metadata. | Original approval-only PDF, no download when denied, mobile toolbar and keyboard focus |
| Panel | Keep discussion and attachments inline and mounted across history switches. Collapse only on desktop. | Draft retained, focused controls after collapse, archived evidence read only |
| History | GET /documents/:id/revision-history via a feature adapter and tenant/user/document scoped query once flow resolves. No archive lookup. | Error and retry, selected vs current revision, switch documents and retain existing workflow history |

Local Chrome with mocked responses, eight viewport widths. Five tests passed in document-approval-only-flow, documents-visibility-scope.contract and sign-request-pdf-viewer.contract. Frontend typecheck and lint passed. Screenshots in docs/ux/evidence/w3-document-detail. CI on the PR records the exact candidate and build. No change to backend, signing, outbox, storage, schema or access rules. No live mutations or hardware testing. Revert the merge to roll back.
