# Wave 3A.1 — Legacy journeys in the offline prototype

The baseline review used 39 legacy routes at 39f3ee9. Two redirects (signing entry and departments) and hidden billing are not independent feature gaps. The following checks sample the other 36 routes. Keep the existing 78-screen directory and use in-page controls for the additional steps.

| Area | Entry points | What to check |
| --- | --- | --- |
| Personal workspace | #home, #profile, #notifications, #inbox | Open activity and recent documents, edit images or draw a signature, mark notifications read and filter tasks. |
| Approvals | #approvals, #approval | Attach a file without deciding, reject with a reason and reopen the processed item. |
| Authoring | #create, #draft, #types | Compare form and file entry, turn forms off, simulate conversion failure, retry and review the draft. |
| Library | #documents, #track, #archive, #evidence | Add a PDF by name, inspect versions, grant and revoke access, archive and restore the selected item, inspect example activity. |
| Signing | #newsign, #positionsign, #signlist, #signdetail, #esign, #invite | Review participants, assign fields, undo and redo, try the guest code and retry final PDF generation on PL-0091. |
| Studio | #typeconfig, #flows, #wizard | Check duplicate columns, compare draft versions, copy a flow, set assignments and validate a parallel block threshold. |
| Administration | #users, #roles, #org, #positions, #partners, #tenant | Review an account, transfer a member, manage role membership, choose a document before granting access and inspect tenant usage. |
| Integration | #system, #webhooks, #apihelp | Switch mail providers, change watermark by phase, inspect a test delivery and revoke a sample token. |
| Public pages | #login, #forgot, #reset, #privacy, #terms | Use dummy inputs only. Review form feedback and read the policy text. |

## Acceptance boundary

- Scope is the standalone HTML, its documentation and Chromium tests. No application code, migrations, deployment settings or dependencies change. Reload resets the examples.
- The sample has two signers and three placement pages. It does not parse documents, produce a signed file, authenticate, deliver messages or use hardware. Image previews are local. Never enter real secrets.
- Parallel block configuration is a design preview. The conditional simulator still uses one decision group. It does not execute a parallel workflow. Access previews and status examples do not enforce server permissions.
- Before runtime sign-off, test real authorization per tenant, concurrent updates, uploaded file conversion, certificates, OTP delivery, integrations and end-to-end persistence. This review does not certify complete behavioral equivalence.
- Run `npx playwright test --config=playwright.prototype-review.config.ts --workers=1`, `npm run lint` and `npm run typecheck` in frontend. For a visual check, open the HTML directly and review the above pages at mobile and desktop widths.
