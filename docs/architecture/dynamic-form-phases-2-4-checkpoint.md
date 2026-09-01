# Dynamic Form Phases 2–5 implementation checkpoint

Date: 2026-08-27. Baseline: `main@a3b1e364df34eada03223042c54900128b496417`.

This checkpoint records implemented and verified behavior. It is not a production-activation declaration: feature flags remain disabled by default, Payment Request business configuration is not seeded, and no production Epicor endpoint or credential is configured.

## Implemented scope

### Phase 2 — DOCX/PDF generation and materialization

- Hardened DOCX intake validates ZIP structure, size/entry/compression limits, traversal, macro/OLE/external relationships and malformed XML before parsing placeholders.
- Form-first template binding, deterministic preview/official generation keys, isolated LibreOffice conversion, PDF read-back and MIME/magic/size/page-count/SHA-256 verification are implemented.
- Template-first can generate a tenant-scoped Form Schema draft from a DRAFT DOCX version. Scalar placeholders default to `TEXT`; structural markers become review-blocked `ARRAY`/`BOOLEAN`; system placeholders do not become User fields. Every generated field is `NEEDS_REVIEW`, the compiler blocks it until Admin confirmation, and the command is idempotent without auto-publish.
- Admin Template preview accepts sample `user_input` against an explicitly pinned Release, reuses the real Form evaluator/reference resolver, verifies source DOCX hash, converts through the isolated LibreOffice profile, watermarks and verifies the PDF, and creates no Form Instance, Document or outbox event.
- Preview artifacts are distinct from official artifacts and cannot be materialized. Failed deterministic runs can be retried explicitly through a durable outbox event.
- Generation artifacts use attempt-scoped storage keys. Durable cleanup validates the tenant/run prefix, removes terminal or expired Preview artifacts, refreshes an expired deterministic Preview safely, requeues stale leases and reconciles an OFFICIAL `READY` run whose Form Instance state did not advance. Official `READY` artifacts are never selected for TTL cleanup.
- Attachment staging verifies file content and scan state. Materialization and revision preserve explicit `COPY`, `REFERENCE_IMMUTABLE` and `REQUIRE_REUPLOAD` lineage.
- Numbering, ACL snapshot and draft-package preparation expose transaction-aware primitives while existing upload wrappers remain backward-compatible.
- Materialization creates the source PDF as version `0` and prepares a draft sign package only. It does not activate Runtime V2 and does not create `document_versions` version `1`; the first successful signature retains ownership of version `1`.
- Draft cancellation and correction revision creation preserve old Form, Document and Workflow history rather than mutating a materialized snapshot.

### Phase 3 — release-scoped Form Workflow Plan Condition

- The release pins a versioned Form Workflow Plan based on an existing Workflow of the same tenant and Document Type.
- The compiler supports typed Condition ASTs, nested `AND`/`OR`, compatible field/constant operands, repeating-row predicates, deterministic dependency hashes and two resolved branches (`IF_YES`/`IF_NO`). Nested Condition under `IF_NO` represents ELSE-IF.
- Condition evaluation reads the locked canonical Form snapshot before Runtime submission and resolves a linear list of existing Workflow blocks. Runtime V2 receives no Condition, gateway, branch or token state.
- Resolved branches reuse existing Step/Block/Parallel semantics and `ALL`, `ANY`, `MINIMUM_N` completion policies.
- `LOCKED` and `SELECT_BEFORE_SUBMIT` assignment policies are compiled into Step metadata. Only the Form owner can confirm selectable assignments; submit revalidates tenant, resolved Step, assignment type/count and completeness.
- Condition Studio is available in Document Type Configuration Studio and in the existing Workflow Studio when a release context is supplied. Compile/test is side-effect free and shows the resolved route.
- Existing Core submit remains the only command that activates Runtime, and Workflows without a Form Workflow Plan retain existing behavior.

### Release and Form lifecycle

- Release Studio supports creation mode, compiled Form Schema, bound DOCX Template, same-Document-Type active base Workflow, aggregate validation, atomic publish and clone.
- Cloning a Published/Retired release creates editable draft copies of the Form, Template, Form Workflow Plan and ERP Mapping versions. Published dependencies remain immutable.
- Canonical Form data is split into `user_input`, `computed`, `references` and `system_context`, recalculated server-side, canonicalized and protected by optimistic `lock_version`.
- Canonical `user_input` is projected through the compiled field catalog. Unknown keys and browser-supplied `COMPUTED`, `SYSTEM` or read-only values are excluded before hashing.
- A draft can preview and explicitly migrate to the current Published release with optimistic locking and idempotency. Migration reports added/dropped/required fields, blocks orphaned attachment bindings, recalculates the canonical snapshot, repins all release dependencies and supersedes stale Preview artifacts without deciding whether migration is mandatory.
- Admin Form Builder exposes stored dependency evidence and a side-effect-free User Form preview backed by the real compiler/runtime evaluator. Preview never creates a Form Instance, artifact, Workflow or outbox event.
- User runtime supports create/save/resume, validation/computation, attachments, preview, official generation, materialization, cancellation and revision creation.

### Phases 4–5 — ERP foundation and configurable Epicor golden path

- Versioned integration connections and mappings, step-level sync records, external references, reconciliation and explicit `UNKNOWN_COMMIT` states are implemented.
- The generic connector supports configured create, lookup and Final PDF upload operations. Endpoint paths, methods, idempotency header, request mappings, response paths and required reference rules are configuration-driven.
- Credentials are referenced indirectly (for example `env:...`); plaintext credentials and raw ERP responses are not persisted in application logs.
- Sync starts only for a completed Document with a matching Final Artifact and pinned integration mapping.
- The worker maps the locked canonical Form snapshot, performs network calls outside database transactions, parses the pinned response mapping, and atomically persists step results plus external references.
- Canonical shortcuts `external_document_id` and `external_document_number` are derived from configured references. `EPICOR_ID`, `PO_NUMBER`, `ERP_DOCUMENT_NUMBER` and custom keys remain versioned key/value references.
- Required reference absence after a successful response enters reconciliation instead of blind create retry. A different value never silently overwrites an existing reference.
- Timeout/reset after create enters `UNKNOWN_COMMIT`; retry performs configured lookup before another create. Final PDF upload can consume saved external references.
- Admin UI exposes connection/mapping configuration. Document detail exposes ACL-protected structured data, generation evidence, Condition evidence and ERP step/reference status with sensitive fields masked.
- Generic ERP reference-data cache supports configured paginated sources, allowlisted key/label/attributes, active/deactivated history, source/config hashes, tenant/release-pinned resolution and stale-cache evidence. Dynamic Form selectors send only the external key; the backend stores the canonical reference snapshot.
- Transactional outbox intents now deliver `form.instance_created`, `document.generated`, `document.generation_failed`, `erp.sync_completed`, `erp.sync_failed` and `erp.references_updated` webhooks. Permanent generation failure and new correction revision also create owner notifications; ERP operator notification remains policy-dependent rather than guessing an operator recipient.
- Tenant-scoped operational diagnostics expose Form draft count, generation queue/status/stale leases, Condition evaluation/failure counts, ERP status/reconciliation/`UNKNOWN_COMMIT`, completed Documents missing sync, external Documents missing Final PDF, reference-cache freshness and pending capability events. The endpoint returns counts/ages only and never exposes ERP reference values or error payloads; SLA thresholds remain deployment policy rather than hard-coded business rules.

## API additions verified at this checkpoint

- Release aggregate: validate, publish and clone.
- Generation: preview/official request, authenticated artifact read and failed-run retry.
- Template test: release-pinned, side-effect-free watermarked PDF preview from sample data.
- Form lifecycle: attachments, cancel, materialize, release-migration preview/apply and revision creation.
- Form Workflow Plan: create/update, compile, test and dependency/resolution evidence.
- Pre-submit assignments: read and update on draft sign packages.
- Integration: mapping read/write/validate, connection activation, Document integration status and operator retry/reconcile.
- Operator diagnostics: `GET /integration-sync-records/diagnostics` under classified ERP-reference read permission.

## Verification evidence

- Backend TypeScript build passed.
- Frontend TypeScript check, focused ESLint and production Next.js build passed.
- Backend, outbox-worker and frontend production Docker images built successfully.
- Latest focused Dynamic Form, DOCX, generation, materialization, Condition, ERP, reference-data, diagnostics, capability gating and outbox/webhook suite passed: 66/66.
- Focused attachment/materialization regression gate passed: 11/11.
- Fresh isolated PostgreSQL accepted all 51 migrations.
- Phase 1A aggregate-publish/optimistic-lock PostgreSQL integration passed.
- Draft release-migration PostgreSQL integration passed current-release validation, deterministic preview, canonical reprojection, optimistic apply and stale-lock idempotent replay.
- Operational-diagnostics PostgreSQL integration passed the tenant-scoped aggregate and raw reconciliation queries on a clean migrated database.
- ERP PostgreSQL integration passed create → persist references → upload Final PDF → duplicate-event no-op.
- Template-first/Form-preview PostgreSQL integration passed idempotent draft creation, `NEEDS_REVIEW` compile blocking, tenant isolation and side-effect-free preview after review.
- Generation reconciler PostgreSQL integration passed expired Preview cleanup, official-artifact preservation, stale-lease requeue, Form Instance READY recovery and deterministic Preview refresh.
- The latest isolated PostgreSQL gate passed Template-first/Form preview, generation reconciliation and ERP create → references → Final PDF upload together: 3/3.
- Runtime schema contract confirms no Condition/branch/gateway state was added to Runtime V2 tables.
- Browser smoke with isolated API fixtures verified authenticated Configuration Studio, Release Studio, release-scoped Condition/ERP reference-data surfaces, and the release-pinned Template sample/PDF-preview panel including client-side invalid-JSON rejection. No primary backend or database was changed.
- Final browser capability smoke verified OFF shows the stable disabled state and ON exposes Dynamic Form, DOCX, Workflow Condition and ERP tabs. Evidence is under `output/playwright/.playwright-cli/`.
- The stale Document Type authorization assertion now verifies the centralized status-group catalog and its component integration. The final broad backend gate passes 344 tests with 17 environment-gated skips and zero failures (361 total).
- The final isolated PostgreSQL gate passes all Dynamic Form/Template/generation/reference-data/ERP tests plus Runtime V2 schema invariants and six parallel/concurrency scenarios.
- All 17 PostgreSQL tests skipped by the default no-database command were rerun with `RUN_POSTGRES_INTEGRATION=1` on clean isolated PostgreSQL databases and passed. This includes approval Runtime, lifecycle/archive, USB Token finalization, webhook persistence and sequential Runtime V2 in addition to the feature-specific gates above.

## Feature flags and activation

The following flags default to OFF:

- `DYNAMIC_FORMS_ENABLED`
- `DOCX_TEMPLATE_ENABLED`
- `FORM_WORKFLOW_CONDITIONS_ENABLED`
- `ERP_INTEGRATION_ENABLED`

When a capability is disabled, new durable events remain pending/paused and are not acknowledged as completed. Rollout requires an explicit tenant capability plan and worker drain/recovery runbook.

The authenticated capability contract keeps frontend entry points hidden or read-only while flags are OFF: Document Type configuration action, User Form intake/draft routes, and the DOCX/Condition/ERP tabs. Existing upload/signing routes remain available.

## Known remaining specification gaps

These items are not claimed complete by this checkpoint and require implementation or stronger evidence before the full objective can be marked complete:

- ERP operator notifications still require a confirmed operator/maker-checker recipient policy.

## Business configuration deliberately not invented

Production Epicor activation still requires the real module/API, sandbox, authentication/credential reference, idempotency/lookup contract, request/response samples, required-reference combination and operator maker-checker policy.

Payment Request configuration remains unseeded until Finance/BA confirms Accounting Date ownership, difference sign/display, invoice/accounting-line cardinality, revision attachment policy, retired-release draft behavior, generation SLA, actual thresholds/approvers, and Condition/reference evidence visibility.
