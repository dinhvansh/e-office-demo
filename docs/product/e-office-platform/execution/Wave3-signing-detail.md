# Wave 3 · Signing request detail

Baseline 12df8134f84565c42ece7824fa7d42f682180052. The request detail page shows status, deadline, runtime progress, the current task and its actors alongside the document. Five tabs fit the mobile layout. Workflow steps show all parallel participants and their comments. History reflects recorded actions for the current run only.

Existing permissions, document selection, PDF rendering, API calls and signing handlers remain unchanged. Revert this UI commit as a unit to roll back.

Six local Playwright cases passed, including layout at seven widths from 360 to 1920, keyboard navigation, discussion access, parallel comments, PDF display and signed artifact safeguards. Chrome used local Next.js with mocked responses and a generated PDF. Typecheck and lint passed. Captures are under docs/ux/evidence/w3-signing-detail. No live signing, USB Token test or deployment.

Desktop follow-up on e76b76b. At the two-column breakpoint (80rem), discussion appears under the active steps next to the PDF. Narrow layouts retain the five tabs. The six local cases passed, including keeping a draft when resizing in either direction. No change to comment permissions or transport.
