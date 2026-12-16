# EX08 · M3.01 · Document upload and library

## Impact and acceptance

- Keep POST /documents behind documents:create. Preserve type selection, visibility, revision, CC and attachment fields. Expose the PDF form on phones and reject empty or incompatible files before encoding.
- GET /documents uses documents:read and tenant-scoped resolution before pagination. Return can_download from the same decision on visible rows and on the document flow. No schema, seed, storage, signing or deployment changes.
- GET /documents/:id/{download,download-signed,dossier/download,attachments/:attachmentId/download} requires module read, effective view and effective download on each request. Inline view remains a read operation. This controls explicit downloads, not copying bytes already delivered for viewing.
- Verify HTTP responses with a tenant-scoped policy, an actual uploaded file and a foreign principal. Exercise library controls and keyboard navigation at phone, tablet and desktop widths with a mocked transport. Numbering and archive changes remain separate.

## Review

Run 49845276650 passed the live authorization matrix and both browser suites. The first tablet capture required horizontal scrolling to reach row actions. Use cards below 1280 px, one count in the list, and assert that the first download is in view. Clear revision and validity fields after a successful upload. Browser evidence is produced in the request-picker-viewports artifact as request-picker-library-{390,768,1366,1920}.png.

The updated library captures from run 49846560853 are stored in docs/ux/evidence/w3c-library-{390,768,1366,1920}.png. Both library cases passed there. Two other focus checks failed during concurrent navigation, so the shared Next development server now runs one CI browser worker with the same assertions.
