# Wave 3B · EX07 · M2.06 and M2.07

Base 89d1a03, feat/w3b-my-records. EX02, EX04 and EX06 precede this slice.

## Impact and scope

- A requester with documents:create and Dynamic Forms enabled can resume their own form instances. No delegation or new cross-owner grant. Participants retain the document flow route under the existing document read and resource checks.
- GET /form-instances/mine accepts page (one-based), view (all, drafts, processing, materialized or closed) and q (type name, type code or instance number). Ten rows per page. GET /form-instances/mine/:id adds generation evidence and lifecycle dates. Both routes derive tenant and actor from the session. No editable payload, references, file paths, field values, system context or attachment metadata in either projection.
- The owner editor and existing document flow remain authoritative for fields, attachments and workflow actions. No writes from the timeline. Preserve the initial edit version and unsaved input on conflict. Changing to the latest version requires explicit confirmation.
- No database migration, event, outbox, storage, signing or integration changes. Verify negative owner/tenant cases, paging, state changes, stale edit, read-only detail, responsive views, existing catalog and remote checks.

## Verification

- Service TypeScript compiled with the CI libraries and query validation passed. Local Docker was unresponsive. The PostgreSQL case is conditional on RUN_POSTGRES_INTEGRATION and is included in the Authorization Matrix CI job.
- Frontend lint and typecheck passed. Five new Chromium cases passed with intercepted requests, including stale input preservation, keyboard switching, seven widths, terminal records, denied flow and mobile materialization. The local combined run passed 21 of 22 with a navigation timeout during development compilation. Both PDF handoffs passed on the focused rerun. The dedicated picker CI configuration includes all five new cases.
- See docs/ux/evidence/w3b-records-{390,1366}.png and w3b-record-detail.png. The timeline shows lifecycle events and the ten latest generation requests. The attached PR identifies the exact head and server-side gates. No hardware, external messages or production data used.
