# Wave 3 · Internal signer workspace

Baseline bf0fc8f. The internal signer opens a width-fitted PDF next to one action panel. Below it are discussion, attachments and signer status. At tablet widths the actions remain available below the PDF. The phone footer reserves space outside the document. Field selection requests the correct PDF page and opens the target after its overlay mounts. Signing, rejection, USB Token, polling, media transport, permissions and final confirmation retain their existing handlers.

Chrome against local Next.js with mocked API data and a two-page PDF. Tested 360, 390, 430, 768, 1024, 1366, 1648 and 1920 pixel widths, navigation between fields on two pages, staged signing, confirmation, rejection form dismissal, and the completed-signer redirect. Desktop and mobile captures in docs/ux/evidence/w3-signer-workspace. No production signing, physical token test or deploy.

The regression suite also found a native dropdown in the webhook log filter. A separate commit adopts the shared Select and verifies selecting and clearing it without writes. Updated source assertions for the existing normalized preview, unchanged-source early return, appearance checkboxes and current confirmation wording. Fifteen local cases passed. Revert the two commits independently if needed.
