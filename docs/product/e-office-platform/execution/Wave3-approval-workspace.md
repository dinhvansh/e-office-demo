# Wave 3 · Approval workspace

Branch feat/approval-workspace-v2, baseline 904186de8419a7b038c4ebe806203f3bb1b64c86. Apply the approved signer layout to /approvals/[id]. The previous side tabs separated decisions from discussion. The new sidebar keeps both visible with attachments and workflow below. On narrow screens the decision precedes the PDF, and the full title is repeated because the shell truncates it. Keep the sidebar mounted when collapsed to retain drafts. The timeline suppresses only the link back to the same approval.

| Layer | Before | After | Verification |
| --- | --- | --- | --- |
| Route | Dashboard detail | Same route and header, responsive cards | Eight viewport widths, menu and keyboard dismissal |
| API | Inline detail, flow and decision transport | features/approvals/api and model | Same GET endpoints, approval-scoped comments, approve and reject payloads |
| State | Local fetch and submission flags | Scoped query and mutation hook with inbox invalidation | Confirmation, cancellation, retry, read-only processed record |
| PDF | Resize listener could miss async mount | Reattach when the viewer becomes available | Desktop to mobile canvas width |

Nine local Chrome cases passed with a generated PDF and mocked APIs, including signer and sender regressions. Evidence under docs/ux/evidence/w3-approval-workspace. CI build and workflow results are recorded on the PR. No new decision type, backend, schema, authorization, deployment or physical signing changes. Authenticated production testing was not run. Revert the workspace commit to roll back.
