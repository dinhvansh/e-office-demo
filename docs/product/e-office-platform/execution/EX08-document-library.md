# EX08 · M3.01 · Document upload and library

## Impact and acceptance

- Keep POST /documents behind documents:create. Preserve type selection, visibility, revision, CC and attachment fields. Expose the PDF form on phones and reject empty or incompatible files before encoding.
- GET /documents uses documents:read and tenant-scoped resolution before pagination. Return can_download from the same decision on visible rows and on the document flow. No schema, seed, storage, signing or deployment changes.
- GET /documents/:id/{download,download-signed,dossier/download,attachments/:attachmentId/download} requires module read, effective view and effective download on each request. Inline view remains a read operation. This controls explicit downloads, not copying bytes already delivered for viewing.
- Verify HTTP responses with a tenant-scoped policy, an actual uploaded file and a foreign principal. Exercise library controls and keyboard navigation at phone, tablet and desktop widths with a mocked transport. Numbering and archive changes remain separate.
