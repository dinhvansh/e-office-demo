# Dynamic Form + DOCX — Phase 0 impact map

Status: `PHASE 0 COMPLETE / IMPLEMENTATION GATE`

Baseline: `main@a3b1e364df34eada03223042c54900128b496417`

Source: [e-office-dynamic-form-docx-erp-development-spec.md](e-office-dynamic-form-docx-erp-development-spec.md)

## 1. Outcome and success path

Phase 0 changes no production code. It locks this permanent delivery seam:

```text
Published Document Type Release
→ immutable Form Schema + DOCX Template + optional Form Workflow Plan
→ canonical Form snapshot + verified official PDF
→ atomic materialization
→ resolved/base linear Workflow clone + draft Sign Request
→ existing submit activates Runtime V2
→ existing signing creates document_versions v1+
→ terminal Final Artifact can trigger ERP
```

Delivery order:

```text
Phase 1A data/release foundation
→ Phase 1B Admin Form Builder
→ Phase 1C User Form Runtime
→ Phase 2 DOCX/PDF + materialization
→ Phase 3 Form Workflow Plan CONDITION
→ Phase 4 ERP foundation
→ Phase 5 Epicor golden path
```

`FORM_ONLY` and the Form branch of `UPLOAD_OR_FORM` must not become current before Phase 2 can produce and verify an official PDF.

## 2. Repository gate

| Check | Result |
| --- | --- |
| Branch / HEAD | `main` / `a3b1e364df34eada03223042c54900128b496417` |
| `origin/main` divergence | `0 ahead / 0 behind` |
| Conflict | None |
| Production code changed in Phase 0 | No |
| User work | Preserved; no commit, push or deploy |

Repeat this gate before every phase. Stop when HEAD, divergence or conflicts change until the impact map is revalidated.

## 3. Findings

### Critical

1. `createDocument()` is not an atomic materialization boundary. It stores/reads the object, allocates a number, creates Document, ACL, draft package, attachments, audit and outbox across separate calls, then compensates on failure. Evidence: `backend/src/modules/documents/documents.service.ts:695`, `:819`, `:937`, `:1001`, `:1078`, `:1108`; tests: `backend/tests/documentCreation.atomicity.test.ts:95`.
2. Number allocation cannot join a caller transaction. The service delegates to a repository that starts its own `$transaction`: `backend/src/modules/numbering/numbering.service.ts:8`, `backend/src/modules/numbering/numbering.repository.ts:53`.
3. `prepareDraftPackage()` always starts its own transaction: `backend/src/modules/documents/documentWorkflowOrchestrator.service.ts:43`.

Response: add permanent `DbClient`/`Prisma.TransactionClient` primitives for number allocation, Document/ACL/attachment lineage, Workflow cloning and draft-package preparation. Keep the existing upload wrapper backward-compatible.

### High

1. Runtime V2 is linear: ordered blocks, parallel steps within a block, and `ALL`/`ANY`/`MINIMUM_N`; next transition selects the next `block_order`. Evidence: `backend/src/modules/workflows/workflowRuntime.service.ts:161`, `:573`, `:939`; schema: `backend/prisma/schema.prisma:568`.
2. A Runtime `CONDITION`/branch/join model would expand Protected Core. The approved seam is a release-owned Form Workflow Plan compiled at publish and resolved at materialization into one normal linear Workflow clone.
3. Submit is already separate. `sendSignRequest()` calls `beginRuntimeFlow()`, then `submitForApproval()` and Runtime V2: `backend/src/modules/signRequests/signRequests.service.ts:460`, `backend/src/modules/documents/documentWorkflowOrchestrator.service.ts:89`, `backend/src/modules/approvals/approvals.service.ts:250`.
4. The source PDF is version `0`. USB signing calculates `(latest.version_no || 0) + 1`; tests assert source `0`, then `[1, 2]`: `backend/src/modules/signRequests/usbTokenSigningFinalize.service.ts:94`, `:234`; `backend/tests/usbTokenFinalize.postgres.integration.test.ts:308`, `:321`, `:340`.

Response: materialization creates no `document_versions` row and never activates Runtime. Submit accepts only the server-pinned resolved/base clone and activates it idempotently.

### Medium

1. `documents.file_path` is required and dereferenced as a string throughout download, signing, artifact and archive code: `backend/prisma/schema.prisma:159`, `documentFile.service.ts:39`, `pdfGeneration.service.ts:131`, `signedArtifact.worker.ts:36`, `archive.service.ts:77`.
2. Outbox already claims optimistically, reclaims stale locks and retries with bounded attempts, but has no capability-paused state: `backend/src/workers/outbox.worker.ts:258`.
3. `audit_logs` is Document-bound and has no direct tenant field, so pre-materialization release/Form changes need a tenant-owned audit extension: `backend/prisma/schema.prisma:304`.
4. Workflow clone internals accept `DbClient`, but the public draft-package wrapper does not: `documentWorkflowOrchestrator.service.ts:574`, `:43`.

Response: keep `documents.file_path` non-null and point it only to a verified official PDF. Add capability-aware worker dispatch and tenant-owned configuration/Form audit.

## 4. Facts and blocking unknowns

Confirmed:

- one current published release per tenant + Document Type;
- published dependencies immutable; old revisions keep pinned release by default;
- canonical structured JSON is truth; DOCX/PDF is presentation;
- materialization creates a draft package; existing submit activates Runtime;
- Runtime sees a linear Workflow and never evaluates Form Condition;
- Upload documents never execute a Form Workflow Plan;
- conversion/ERP network work stays outside DB transactions;
- source PDF is version `0`; first signed version is `1`.

Accepted design inference:

- existing Workflow Designer is the native UI shell for release-scoped plan editing;
- no-plan release clones the base Workflow unchanged;
- Condition evidence belongs to Form/materialization lineage, not Runtime routing state;
- official object is written/read-back verified before database materialization.

Blocking before the relevant production rollout:

- Finance ownership/timing of Accounting Date and signed-off difference formula;
- exact return/reject state permitting revision;
- attachment copy and draft/preview retention policies;
- whether a retired release can finish an existing draft;
- Epicor module, sandbox schema, lookup/idempotency and required references;
- role/classification visibility of Condition evidence and Epicor references.

These do not block Phase 1A when left configurable/disabled. They block Payment Request or Epicor production activation.

## 5. Additive schema ownership

Detailed fields live in specification section 12. Model boundaries are:

| Group | Invariant |
| --- | --- |
| `document_type_configurations`, `document_type_releases` | aggregate current pointer; one published release |
| `form_definitions`, `form_definition_versions` | stable field identity/version; no competing current pointer |
| `document_templates`, `document_template_versions` | immutable source/binding/generation hashes |
| `form_instances` | revision lineage, four data zones, optimistic lock, one materialized Document |
| `document_generation_runs` | idempotent purpose/key, lease/profile and verified artifact metadata |
| `form_instance_attachments` | scan, copy policy and Document lineage |
| `form_workflow_plan_versions` | typed action tree and pinned Form/base Workflow dependency |
| `form_workflow_plan_resolutions` | immutable hashes, selected branches, resolved Workflow and masked evidence |
| Integration models | pinned mappings, step state, unknown commit and external references |

Every tenant-owned parent exposes unique `(id, tenant_id)` and children use composite tenant-aware foreign keys where possible. Forward SQL migrations add partial uniqueness and immutability guards Prisma cannot express.

Required uniqueness includes:

- configuration and published release per tenant + Document Type;
- identity-local version numbers;
- one Form/Template identity per tenant + Document Type in current scope;
- `(tenant_id, generation_key)`;
- one materialized Document per Form revision and unique lineage revision number;
- one resolution/materialization command result;
- external-reference key within document/connector/scope;
- outbox deduplication key for every state command.

## 6. State contracts

Release:

```text
DRAFT --atomic publish--> PUBLISHED --replace/retire--> RETIRED
```

Only Draft is editable. Publish re-reads and compiles dependencies, verifies lock/hashes, retires old current, publishes new release and switches `current_release_id` in one transaction.

Form Instance:

```text
DRAFT → GENERATION_PENDING → GENERATING → READY → MATERIALIZED
   └──────── failure/retry/supersede ────────┘
MATERIALIZED/returned → new DRAFT revision; old instance immutable
```

Only Draft mutates. Backend recalculates `computed`, resolves `references/system_context`, canonicalizes four zones and hashes them. `READY` requires a verified Official run.

Generation Run:

```text
PENDING → PROCESSING → READY
                    ↘ RETRYABLE_FAILED → PENDING
                    ↘ PERMANENT_FAILED / SUPERSEDED
```

Preview and Official have separate keys/lifecycle. Preview is watermarked/expiring and cannot materialize.

Materialize and submit:

```text
READY Form
→ MATERIALIZED + Document(draft) + draft Sign Request + linear Workflow clone
→ user review/sign-field placement
→ existing submit
→ Runtime V2 active
```

Retry returns an existing result only when tenant, instance, release, data, artifact, plan and resolved-plan hashes match. Otherwise it returns conflict.

## 7. Transaction boundaries

### Official generation

Outside transaction: claim lease, verify source DOCX, merge canonical data, isolated conversion, validate PDF, write immutable object, read back and verify hash/MIME/size/page count.

Short transaction: recheck instance/data/template/profile hashes; mark stale work `SUPERSEDED` or publish run/Form as `READY`; write audit and deduplicated outbox intent.

### `materializeGeneratedDocument()`

One database transaction must:

1. lock/re-read tenant-scoped Form and idempotency key;
2. verify status, expected lock, release, canonical and official artifact hashes;
3. re-resolve server-owned Document Type, owner, ACL and Workflow binding;
4. allocate number using caller transaction;
5. resolve pinned plan when present, otherwise use base Workflow;
6. create a normal linear Workflow clone;
7. create Document pointing to verified PDF, still source version `0`;
8. snapshot ACL and apply explicit policy to clean staged attachments;
9. create draft Sign Request/signers through transaction-aware primitive;
10. link Form/generation/resolution/Document/attachments;
11. mark Form `MATERIALIZED`;
12. persist audit and deduplicated outbox intent.

No conversion/network work, Runtime activation or `document_versions` insert occurs here.

### Existing submit

Submit revalidates Document/Form/resolution hashes, resolved Workflow ownership, draft package and any `SELECT_BEFORE_SUBMIT` assignees. One transaction creates the single Runtime run/snapshot/tasks and commits state, audit and outbox. Runtime stays unaware of Form Conditions.

## 8. Idempotency

| Command | Stable key / conflict check |
| --- | --- |
| Save | instance + expected `lock_version`; stale is `409` |
| Generate | purpose + instance/release + canonical/template/profile hashes |
| Materialize | tenant + Form revision + client key; compare all pinned hashes |
| Submit | Document/Sign Request + key; same active run only for same snapshot |
| Revision | source lineage + key; unique revision number |
| Publish | Document Type + release + key + expected locks/hashes |
| Resolve plan | instance + plan/canonical hashes + materialization key |
| ERP create | sync step + connector key; unknown commit requires lookup first |

Database uniqueness is authoritative; frontend disabling and in-memory locks are not correctness controls.

## 9. Form Workflow Plan

Compile at aggregate publish:

- validate ordered actions against pinned Form Schema/base Workflow;
- type-check fields, operators and operands;
- enforce tenant, depth, row and cost limits;
- prove every possible path yields ordered valid blocks;
- validate completion/participant/assignment policies on every path;
- emit normalized JSON, dependency manifest, compiler version and deterministic hash.

Evaluate/resolve at materialization:

- read only pinned compiled plan and locked canonical snapshot;
- evaluate deterministic true/false with explicit null/error rules;
- select one branch and flatten to ordinary ordered blocks;
- clone with existing Block/Step/assignment/completion semantics;
- store masked evidence, branches, hashes and resolved Workflow ID;
- reject client-supplied result, branch, blocks, Workflow, hash or eligibility.

Else-if is a nested Condition in `IF_NO`. Runtime tables gain no Condition, branch, join or token columns.

## 10. API and file impact map

Route shapes in specification section 15 are provisional and must follow current Express/Zod, permission and `fetchJson` conventions.

| Surface | Current seam | Additive responsibility |
| --- | --- | --- |
| Document Type Admin | `/document-types`, Document Type page | configuration/release entry |
| Workflow Designer | `/workflows/:id/*`, configure page | release-context plan editor/test; base Workflow API unchanged |
| User intake | new `/form-instances/*`, `/requests/*` | draft, validate, preview, generate, materialize |
| Core review | current Sign Request detail/editor | read-only lineage/resolution cards; submit UX retained |
| Integration operator | new integration endpoints | step status, reference ACL, retry/reconcile |

Backend impact:

- `backend/prisma/schema.prisma`, new forward migrations;
- Documents repository/service for transaction-aware materialization primitives;
- Numbering repository/service for `DbClient` variants;
- Document Workflow Orchestrator for caller-transaction draft package/linear clone;
- Sign Requests/Approvals for hash/idempotency preconditions before existing submit;
- Runtime V2 and all signing/artifact services as regression targets, not Condition owners;
- storage for immutable template/generation/staging keys and read-back verification;
- outbox worker for handler registry, retry-safe new handlers and pause/drain;
- permission catalog and tenant-owned pre-Document audit.

Frontend impact:

- `frontend/app/(dashboard)/document-types/page.tsx`;
- `frontend/app/(dashboard)/workflows/[id]/configure/page.tsx`;
- current Sign Request detail/editor;
- `frontend/lib/api.ts` and React Query conflict/polling patterns;
- mandatory `frontend/AGENTS.md` and `docs/ux/e-office-ui-design-system.md`.

Tenant, actor, owner policy, Workflow binding and Document Type always come from authenticated server state. Browser IDs are lookup hints, never authority.

## 11. Test gates

Phase 1A:

- production-like PostgreSQL migration rehearsal;
- partial uniqueness, composite tenant ownership and published immutability;
- concurrent publish and stale lock tests;
- all flags off preserve existing behavior.

Phase 2:

- DOCX POC covers Word run splitting, loops, boolean sections, Unicode and table rows;
- Preview cannot materialize; Official requires complete read-back verification;
- duplicate generation/materialization yields one lineage/Document/package;
- failure injection leaves no partial database package;
- upload flow passes unchanged;
- no Document Version after materialization; first signing creates v1.

Phase 3:

- typed operator, nested group/else-if, invalid dependency and deterministic-hash fixtures;
- every branch compiles to a valid linear Workflow;
- materialization creates no task; ordinary submit creates tasks;
- sequential/parallel `ALL`/`ANY`/`MINIMUM_N` regressions unchanged;
- no-plan and Upload paths unchanged;
- concurrency proves one resolution, clone and Runtime activation.

ERP:

- 2xx missing required reference, 4xx, auth, 429/5xx and timeout-after-commit;
- lookup-before-create retry;
- step result + references atomic;
- mismatch never silently overwrites;
- Document ACL + reference classification controls reads.

Run narrow unit/contract first, PostgreSQL integration for persistence/runtime, backend checks, frontend lint/typecheck and relevant Playwright viewports. Upload, signing and final-artifact regression are release blockers for Phases 2–5.

## 12. Reconciler, rollout and rollback

Reconcile at minimum:

- READY Official run matches Form state/object metadata;
- MATERIALIZED Form has one linked Document/package/resolution;
- stale generation/outbox leases are reclaimable;
- verified orphan objects expire by policy;
- resolved draft hashes still match before submit;
- completed eligible Document eventually gets ERP intent;
- `UNKNOWN_COMMIT`/missing required references never cause blind create retry.

Rollout:

1. additive schema/read-safe code, flags off;
2. Admin drafts for one test tenant;
3. Form intake only after Phase 2 gates;
4. Conditions only after all Phase 3 gates;
5. ERP only for approved tenant/Document Type and confirmed sandbox contract.

Rollback is feature disable plus durable event pause/drain, never data deletion. Disabled consumers retain events with reason/resume path. Pinned drafts and in-flight Runtime instances remain readable/completable.

## 13. Go/no-go

| Checkpoint | Go | No-go |
| --- | --- | --- |
| Start Phase 1A | this contract + Revision 5 accepted; Git gate clean | divergence or changed ownership decisions |
| Publish Form release | Form/template compile and Official generation exists | unavailable generator or hash mismatch |
| Enable Condition | compiler/resolver/Core matrix passes | Runtime schema rewrite or unresolved race |
| Enable Epicor | sandbox, lookup and required references confirmed | blind retry or unknown response ownership |

Phase 0 is complete for this baseline. The next checkpoint is **Phase 1A — additive release/schema foundation**: migrations, repositories/services, tenant constraints, state transitions, audit and PostgreSQL tests only. It excludes Form Builder UI, DOCX conversion, Runtime changes and Epicor calls.
