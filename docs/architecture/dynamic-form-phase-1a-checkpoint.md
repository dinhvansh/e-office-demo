# Dynamic Form Phase 1A checkpoint

Status: `IMPLEMENTED / GATE PASSED`

Baseline reviewed: `main@a3b1e364df34eada03223042c54900128b496417`

## Delivered

- additive tenant-aware Prisma models and forward migration for Document Type configuration/releases, Form definitions/versions, DOCX template identity/versions, Form instances and pre-Document audit;
- one-current-published-release partial unique index;
- database dependency guards for tenant + Document Type ownership and exact Form Instance release pinning;
- published-version immutability guards;
- deterministic canonical JSON/four-zone Form snapshot and SHA-256 hashing;
- optimistic concurrency for release drafts, Form definition drafts and Form Instance autosave;
- serializable aggregate release creation/publish with server-rebuilt dependency manifest/hash;
- immutable audit evidence with actor, aggregate and before/after hashes;
- Form draft creation only from a current published Form-capable release.

## Preserved invariants

- no production Runtime V2, signing, `documents`, `document_versions`, Sign Request or upload route was altered;
- `documents.file_path` remains required;
- Phase 1A creates no Document, Sign Request, Runtime instance or storage object;
- feature remains unreachable from existing UI/API until later phases explicitly expose it.

## Verification

- Prisma format/generate: pass.
- Backend TypeScript build: pass.
- Phase 1A contract/canonical tests: pass.
- Phase 1A PostgreSQL integration test on a baseline schema clone: pass.
- New migration applied cleanly to the cloned current schema.

Full historical migration replay separately exposed a pre-existing baseline issue in
`20260721160000_remove_manager_role`: its `ON COMMIT DROP` temp table is unavailable
to later statements under statement-autocommit replay. The applied/current baseline is
healthy and the Phase 1A migration rehearsal is clean; the applied migration was not edited.

One unrelated existing contract test currently fails against the user's existing frontend
working tree: `document-type policy UI preserves ACL templates it does not edit` expects
`PENDING_APPROVAL`. No Phase 1A file touches that UI and it remains unmodified.

## Next gate

Phase 1B may add Form Schema compiler, Admin APIs and Configuration Studio/Form Builder.
It must not enable Form intake or publish a Form-capable current release without Phase 2
official generation readiness.
