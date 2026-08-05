# Executive Summary

**Overall hygiene score: 78/100 after the hygiene phase.** The repository has strong Runtime V2 tests, explicit architecture rules, shared PDF primitives, and a functioning outbox boundary. The confirmed low-risk UI, code-map, dependency, and stale-document cleanup items have been completed. The remaining risks are deliberately deferred because they affect tenant isolation, Runtime compatibility, Workflow editor behavior, signing trust boundaries, or case-sensitive import paths.

**Top risks**

1. Tenant-aware identifiers exist, but several workflow/outbox lookups still query globally by numeric `id`.
2. Runtime V2 coexists with a substantial Runtime V1 compatibility surface; removing it without migration evidence would break active creation/signing flows.
3. The Workflow Dashboard contains an older modal step editor as well as the dedicated three-step Runtime V2 wizard, creating policy drift risk.

**Top cleanup opportunities**

1. Harden tenant predicates and add cross-tenant regression tests.
2. Retire one Workflow editing UI after route/usage telemetry and E2E migration.
3. Plan staged Runtime V1 compatibility retirement with persisted-data evidence.
4. Define a signing-domain responsibility map before any boundary refactor.
5. Remediate module naming only through case-safe, isolated import-path changes.

---

# Findings

## HYG-001 — Tenant-scoping gaps in workflow and outbox lookups

**Status:** Deferred — Security/Tenant hardening follow-up.

**Severity:** High
**Confidence:** High
**Files:** `backend/src/modules/workflows/workflows.service.ts`, `backend/src/workers/outbox.worker.ts`, `AGENTS.md`, `backend/src/modules/workflows/AGENTS.md`

**Description:** Some workflow display/resolution queries and an outbox task lookup use a global numeric ID without a tenant predicate, contrary to the repository and workflow-scoped AGENTS rules.

**Evidence:** `workflows.service.ts` uses `users.findUnique({ where: { id } })`, `roles.findUnique({ where: { id } })`, `departments.findUnique({ where: { id } })`, and `user_roles.findFirst({ where: { role_id } })` in assignment display/resolution paths. `outbox.worker.ts` resolves `payload.taskId` with `workflow_tasks.findUnique({ where: { id } })` even though `event.tenant_id` is available. Runtime V2 paths elsewhere consistently use `tenant_id`.

**Verified references:** Workflow service call sites at lines 122–163 and 528–595; outbox lookup at lines 41–44; tenant rules in root and workflow `AGENTS.md`; Prisma exposes tenant-aware runtime keys/indexes.

**Risk if removed:** These lookups cannot simply be deleted: workflow previews, assignment labels, manager resolution, and outbox notification routing depend on them. Removal would cause missing actors or notifications.

**Recommendation:** Replace global-ID reads with tenant-scoped `findFirst`/relation predicates or tenant-aware composite keys. Validate related role/user/department ownership and add cross-tenant tests for preview and outbox payloads.

**Suggested Cleanup PR:** PR1 — Harden workflow/outbox tenant isolation without changing orchestration policy.

---

## HYG-002 — Two live Workflow editing experiences

**Status:** Deferred — Workflow editor refactor follow-up.

**Severity:** Medium
**Confidence:** High
**Files:** `frontend/app/(dashboard)/workflows/page.tsx`, `frontend/app/(dashboard)/workflows/[id]/configure/page.tsx`, `frontend/app/(dashboard)/workflows/AGENTS.md`

**Description:** The Workflow Dashboard route contains modal create/edit, step-management, add-step, reorder, and delete UI, while `/workflows/[id]/configure` implements the dedicated three-step Runtime V2 wizard for the same template/step responsibility.

**Evidence:** The dashboard has reachable state/mutations and dialogs around “Chỉnh sửa quy trình”, “Cấu hình bước xử lý”, and “Thêm bước xử lý”; it also routes newly created workflows to `/workflows/{id}/configure`. The configure route separately edits template information, adds/edits/deletes typed steps, reviews, and activates.

**Verified references:** Dashboard create-to-configure navigation at line 335; dashboard legacy editor dialogs around lines 900–1180; configure route uses all four Runtime V2 step types and three wizard tabs; Playwright inventory includes workflow configuration and approval-mode UI suites.

**Risk if removed:** Removing either surface immediately could strand existing edit/reorder entry points or invalidate Playwright expectations and user workflows.

**Recommendation:** Decide one canonical editor, instrument/verify all entry points, migrate tests, then remove the duplicate surface. Keep the three-choice create modal if it remains product policy.

**Suggested Cleanup PR:** PR2 — Consolidate Workflow editing onto the Runtime V2 wizard.

---

## HYG-003 — Runtime V1 compatibility surface remains broad but active

**Status:** Deferred — Runtime compatibility retirement follow-up.

**Severity:** Medium
**Confidence:** High
**Files:** `backend/prisma/schema.prisma`, `backend/src/modules/workflows/workflows.service.ts`, `backend/src/modules/workflows/workflowStepAssignment.ts`, `backend/src/modules/documents/documentWorkflowOrchestrator.service.ts`, `backend/src/modules/signRequests/signRequests.service.ts`

**Description:** Typed Runtime V2 assignments/tasks coexist with legacy step columns (`approver_*`, `assignee_*`, `participant_role`, `signature_method`), legacy lifecycle statuses, and a document workflow orchestrator that prepares draft snapshots/signers before starting Runtime V2.

**Evidence:** Workflow CRUD writes typed `workflow_step_assignments` and mirrors legacy fields. `documentWorkflowOrchestratorService` is imported by documents and sign-request services; it prepares draft packages, validates requirements, and starts runtime flow. Tests directly cover this bridge and historical behavior.

**Verified references:** Production imports in `documents.service.ts` and `signRequests.service.ts`; Runtime V2 submission in approvals service; tests `documentCreation.atomicity`, `signRequestDocumentTypeRequirements`, `documentApprovalOnlyFlow`, and `workflowApprovalMode`.

**Risk if removed:** High. Draft creation, signer seeding, document-type requirements, resubmission/history compatibility, and legacy non-runtime sign requests can break or lose history.

**Recommendation:** Treat as an explicit compatibility layer. Before retirement, inventory persisted legacy rows, add migration telemetry/queries, define cutover invariants, backfill typed assignments/task bindings, and remove fields only in staged migrations.

**Suggested Cleanup PR:** PR3 — Document and measure the Runtime V1 compatibility boundary; no deletion in the first PR.

---

## HYG-004 — Confirmed unreferenced frontend components

**Status:** Resolved — removed in `bb42b44` (`chore(hygiene): remove dead UI files and filter code map artifacts`).

**Severity:** Low
**Confidence:** High
**Files:** `frontend/components/approvals/ApprovalActionDialog.tsx`, `frontend/components/workflow/InternalSignersSection.tsx`

**Description:** Both components export UI but have no repository reference outside their own declaration.

**Evidence:** Repository-wide symbol search, excluding generated maps and `node_modules`, found only the defining file for each symbol. No static import, dynamic import, Next route registration, package script, CI workflow, or test reference was found.

**Verified references:** Frontend routes map; full symbol search for `ApprovalActionDialog` and `InternalSignersSection`; related active approval/signing routes use other components.

**Risk if removed:** Low, but Storybook/external consumers are not present in this repository. A final build and focused Playwright run are still required.

**Recommendation:** Remove each component in an isolated PR after confirming no unpublished downstream package consumes repository internals.

**Suggested Cleanup PR:** PR4 — Remove confirmed unreferenced frontend components.

---

## HYG-005 — Tracked source backup beside an active Next.js route

**Status:** Resolved — removed in `bb42b44` (`chore(hygiene): remove dead UI files and filter code map artifacts`).

**Severity:** Low
**Confidence:** High
**Files:** `frontend/app/(dashboard)/approvals/page.tsx.back`, `frontend/app/(dashboard)/approvals/page.tsx`

**Description:** A `.tsx.back` copy is committed beside the active approvals route. Next.js does not register it as a page, but text search and AI tools can confuse it with current implementation.

**Evidence:** `git ls-files` confirms the backup is tracked. The frontend route map registers only `page.tsx`; no import, dynamic import, script, CI, or test references `.tsx.back`.

**Verified references:** Git index, frontend routes map, repository reference search.

**Risk if removed:** Low. The only risk is losing ad-hoc historical content that should instead be recoverable from Git history.

**Recommendation:** Compare once with Git history/current route, then delete the backup and add a narrow ignore rule for `*.back` if the team agrees.

**Suggested Cleanup PR:** PR5 — Remove tracked editor backup files.

---

## HYG-006 — Generated file tree includes ignored local artifacts

**Status:** Resolved — generator filtering and regenerated map committed in `bb42b44` (`chore(hygiene): remove dead UI files and filter code map artifacts`); local graph data is separately ignored in `989692f`.

**Severity:** Medium
**Confidence:** High
**Files:** `scripts/generate-codebase-map.mjs`, `docs/generated/file-tree.md`, `.gitignore`

**Description:** The “tracked-style source inventory” walks the working directory rather than the Git index and does not ignore several artifact roots, so it lists local Playwright traces, packaged Agent runtimes, database dumps, temp certificates/signatures, output evidence, and TypeScript build info.

**Evidence:** The map lists `.playwright-cli/**`, `agent/artifacts/**`, `backups/*.dump`, `tmp/**`, `output/**`, and `frontend/tsconfig.tsbuildinfo`. `git check-ignore -v` confirms all are ignored, and `git ls-files` confirms they are not tracked. The generator ignore set omits `.playwright-cli`, `agent/artifacts`, `backups`, `tmp`, `output`, and `*.tsbuildinfo` handling.

**Verified references:** Generated file tree, `.gitignore`, `git check-ignore`, Git index query, generator source.

**Risk if removed:** Do not delete the local artifacts as part of a map fix; some are developer evidence, signing fixtures, local backups, or packaged runtimes. Filtering them from documentation is safe.

**Recommendation:** Build the inventory from `git ls-files` plus intentional untracked source candidates, or align exclusions with `.gitignore`. Keep secret/binary/local evidence out of generated navigation.

**Suggested Cleanup PR:** PR6 — Make code-map inventory Git-aware and regenerate maps.

---

## HYG-007 — Likely unused direct frontend dependencies

**Status:** Resolved — the verified unused `react-pdf` direct dependency was removed in `727561f` (`chore(hygiene): remove unused react-pdf dependency`). `prop-types` and `react-is` were retained after peer-dependency verification; they are not cleanup candidates under this finding.

**Severity:** Low
**Confidence:** Medium
**Files:** `frontend/package.json`, `frontend/package-lock.json`

**Description:** `prop-types`, `react-is`, and `react-pdf` are declared as direct dependencies but have no source, test, config, script, dynamic-import, or require reference. PDF rendering uses `pdfjs-dist` through the shared `PDFCoreViewer` family instead of `react-pdf`.

**Evidence:** Repository-wide package-name search (excluding lockfiles and `node_modules`) found only declarations for these three packages. Active PDF components import `PDFCoreViewer`; `PDFCoreViewer` uses the current PDF implementation.

**Verified references:** Frontend package manifest; `PDFCoreViewer`, `PDFCanvasViewer`, `PDFSigningViewer`, `SimplePDFViewer`; route/component reference search. Backend `axios` and `node-fetch` are not unused: registered and ad-hoc backend scripts require them.

**Risk if removed:** Medium until a clean install/build is tested; packages might have been pinned to satisfy a peer dependency even without direct imports.

**Recommendation:** Use `npm explain`/peer-dependency inspection, remove one dependency group at a time, regenerate the lockfile, then run clean install, lint, typecheck, build, and PDF/signing Playwright tests.

**Suggested Cleanup PR:** PR7 — Remove verified unused frontend direct dependencies.

---

## HYG-008 — Documentation authority is fragmented and some “current” guidance is stale

**Status:** Resolved for the confirmed stale authority conflict — `docs/NEW-DOCUMENTATION-SYSTEM.md` was removed and the map regenerated in `963fc91` (`docs(hygiene): remove stale documentation system plan`). Broader archival/classification remains a future documentation-governance activity, not a hygiene deletion task.

**Severity:** Medium
**Confidence:** High
**Files:** `docs/README.md`, `docs/NEW-DOCUMENTATION-SYSTEM.md`, `docs/architecture/README.md`, multiple `*PLAN*`, `*REPORT*`, `*SUMMARY*`, `*AUDIT*`, `PROGRESS.md`, and `SPEC-*` files

**Description:** The repository tracks 229 documentation files. The current docs index labels several directories as phase-era references, while `NEW-DOCUMENTATION-SYSTEM.md` declares mandatory files such as `docs/dev/LESSONS-LEARNED.md` and `docs/dev/INDEX.md` that are absent from the generated tree. Architecture now has a separate canonical index, but historical plans/reports are not consistently marked archived or superseded.

**Evidence:** `docs/README.md` explicitly says `dev/`, `setup/`, `setup-and-backup/`, `docker/`, and `specs/` contain old phase references and source wins on conflicts. `NEW-DOCUMENTATION-SYSTEM.md` reports a 2025 migration plan and missing files as already created/mandatory. Git lists many phase artifacts by naming convention.

**Verified references:** Git docs count; docs index; new documentation system file; generated file tree; architecture index.

**Risk if removed:** High if bulk-deleted: deployment history, acceptance evidence, legal/security context, and migration rationale may still be valuable.

**Recommendation:** Add front matter/status labels (`current`, `historical`, `superseded-by`) and a curated archive index before moving or deleting anything. Resolve broken “mandatory” references first.

**Suggested Cleanup PR:** PR8 — Classify and index historical documentation without content deletion.

---

## HYG-009 — Actionable TODOs remain in production UI/signing code

**Status:** Deferred — Security/Tenant hardening and signing-boundary follow-up.

**Severity:** Medium
**Confidence:** High
**Files:** `frontend/app/(dashboard)/settings/tenant/page.tsx`, `backend/src/modules/signRequests/signRequests.service.ts`

**Description:** Production code contains two unresolved TODOs: tenant license activation UI and persistence of all field signatures.

**Evidence:** Tenant settings line 74 says “TODO: Implement license activation”. Sign request service line 971 says “TODO: Store all field signatures properly”. No FIXME/HACK markers were found in the targeted production paths.

**Verified references:** Targeted TODO/FIXME/HACK search across backend, frontend, Agent, license server, scripts and docs; license service/module and signing test inventory exist, so both TODOs touch established domains.

**Risk if removed:** Deleting comments hides known gaps; implementing either casually can alter licensing or signature evidence behavior.

**Recommendation:** Convert each TODO into a tracked issue with acceptance criteria, security/data implications and owning tests; replace the comment with an issue reference or implement in a dedicated feature PR.

**Suggested Cleanup PR:** PR9 — Triage production TODOs into scoped issues; no opportunistic implementation.

---

## HYG-010 — Module and domain naming is inconsistent

**Status:** Deferred — case-sensitive naming/import-path remediation follow-up.

**Severity:** Low
**Confidence:** High
**Files:** `backend/src/modules/documentFlow/`, `backend/src/modules/documentTypes/`, `backend/src/modules/signRequests/`, `backend/src/modules/external-orgs/`, `backend/src/modules/signing/`

**Description:** Backend module directories mix camelCase and kebab-case, while the new `signing/` boundary currently contains only `AGENTS.md` and implementation remains under `signRequests/` and `public/`. This slows predictable navigation and can make the empty boundary look like a duplicate module.

**Evidence:** Backend modules map shows `documentFlow`, `documentTypes`, `signRequests`, `external-orgs`, and `signing`. Production imports point to the first four; no production import points to `modules/signing`.

**Verified references:** Backend modules map, file tree, production import search, signing AGENTS text explaining the current implementation locations.

**Risk if removed:** Renaming module directories can break case-sensitive Linux builds, import paths, tests, source contracts and Git history. Removing `signing/AGENTS.md` would discard a deliberate scoped boundary.

**Recommendation:** Adopt a naming convention for new modules now. Handle existing renames only as isolated, case-safe PRs with build/test verification. Keep the signing AGENTS boundary until code is intentionally reorganized.

**Suggested Cleanup PR:** PR10 — Normalize one backend module name at a time, or document grandfathered names.

---

## HYG-011 — Signing responsibility is distributed, but shared primitives prevent a simple deduplication

**Status:** Deferred — signing-boundary refactor follow-up.

**Severity:** Low
**Confidence:** High
**Files:** `backend/src/modules/signRequests/`, `backend/src/modules/public/`, `frontend/app/sign/[token]/page.tsx`, `frontend/app/(dashboard)/sign-requests/[id]/internal-sign/page.tsx`, `frontend/components/pdf/*`

**Description:** Internal electronic, public external, USB Token, artifact and validation flows span several services/routes and two signing pages. This is a navigation cost, but it is not confirmed duplicate dead logic: distinct trust boundaries exist and all PDF variants compose the same `PDFCoreViewer`.

**Evidence:** Public and authenticated routes have separate token/auth policies; USB has Agent/session/finalize services; artifact generation is worker-driven. `PDFCanvasViewer`, `PDFSigningViewer`, and `SimplePDFViewer` all import `PDFCoreViewer`, and all are referenced by active routes.

**Verified references:** Signing architecture map, component import search, frontend routes map, signing and USB test inventory, outbox worker registration.

**Risk if removed:** High. Combining or deleting flows can collapse authentication boundaries, expose token/PIN/document data, or break PAdES evidence and public signing.

**Recommendation:** Improve a domain index/facade and common policy extraction only when identical invariants are proven by tests. Do not merge public, internal and USB command handlers merely because they all “sign”.

**Suggested Cleanup PR:** PR11 — Add a signing module index and responsibility map before any refactor.

---

# Cleanup Backlog

## PR1 — Harden tenant isolation

Scope tenant-unscoped workflow/outbox reads, add cross-tenant tests, and preserve behavior.

## PR2 — Consolidate Workflow UI

Choose the wizard as canonical only after mapping all edit/reorder entry points and migrating Playwright coverage.

## PR3 — Measure Runtime V1 compatibility

Add inventory queries/telemetry and a written cutover plan; retain compatibility code.

## PR4 — Remove confirmed unused frontend components

Delete `ApprovalActionDialog` and `InternalSignersSection`, then run frontend quality gates.

## PR5 — Remove tracked backup source

Review and delete `approvals/page.tsx.back`; optionally ignore future `*.back` files.

## PR6 — Correct generated code-map scope

Use Git-aware inventory or `.gitignore`-aligned exclusions and regenerate all maps deterministically.

## PR7 — Remove unused dependencies

Validate peer requirements, remove `prop-types`, `react-is`, and `react-pdf` if clean-install/build gates pass.

## PR8 — Archive obsolete documentation

Classify docs, fix broken canonical references, and add supersession markers before moving content.

## PR9 — Triage TODOs

Create dedicated licensing and signature-field evidence issues with acceptance tests.

## PR10 — Normalize naming

Document the convention and rename at most one module per case-safe PR.

## PR11 — Improve signing navigation/boundaries

Add an implementation index/facade map; extract only policies proven identical across trust boundaries.

---

# Safe To Keep

- `documentWorkflowOrchestratorService`: actively used for atomic draft preparation, document-type validation, signer seeding and Runtime V2 startup; covered by production call sites and tests.
- Legacy workflow columns and lifecycle statuses: compatibility/projection data still read and written by current CRUD, draft, signing and history flows. Remove only after measured migration.
- `workflow_step_assignments` plus snapshotted participants/tasks: these are Runtime V2 truth, not duplicates of legacy columns.
- `signRequests/`, `public/`, USB Agent/session services and DSS boundaries: they represent different authentication and cryptographic responsibilities.
- `PDFCoreViewer`, `PDFCanvasViewer`, `PDFSigningViewer`, and `SimplePDFViewer`: all are referenced; the latter three are role-specific wrappers over a shared core.
- Outbox worker and Compose `outbox-worker` service: both are registered through package scripts and Docker services and own asynchronous network/artifact work.
- Backend `axios` and `node-fetch`: not used by production runtime, but are required by tracked backend operational/E2E scripts; do not remove until those scripts are retired or migrated.
- `backend/src/modules/signing/AGENTS.md`: the directory currently defines a deliberate future boundary and explicitly points to active implementation locations; it is not a duplicate production module.
- Ignored local `.playwright-cli`, `output`, `tmp`, `backups`, `agent/artifacts`, and `*.tsbuildinfo`: keep them out of Git and generated navigation, but do not treat local copies as repository dead code.

---

# Hygiene Phase Summary

This phase completed only confirmed, low-risk cleanup and documentation/tooling work. It did not alter production behavior, tenant isolation, Runtime V2 orchestration, signing trust boundaries, Prisma, migrations, Docker, CI, or hooks.

## Resolved Findings

| Finding | Resolution | Commit |
| --- | --- | --- |
| HYG-004 | Removed two confirmed unreferenced frontend components. | `bb42b44` |
| HYG-005 | Removed the tracked approvals route backup. | `bb42b44` |
| HYG-006 | Filtered local artifacts from the code-map generator and regenerated the affected map; added the local graph-data ignore separately. | `bb42b44`, `989692f` |
| HYG-007 | Removed the verified unused `react-pdf` direct dependency after clean-install, lint, typecheck, production-build, and Docker-build checks. | `727561f` |
| HYG-008 | Removed the confirmed stale documentation-system plan and regenerated the affected map. | `963fc91` |

## Deferred Findings

| Finding | Classification | Why deferred |
| --- | --- | --- |
| HYG-001 | Security/Tenant hardening | Tenant predicates require cross-tenant regression coverage and careful production-data validation. |
| HYG-002 | Workflow editor refactor | Both editors remain reachable; consolidation needs entry-point migration and E2E coverage. |
| HYG-003 | Runtime compatibility retirement | Legacy fields and orchestration bridges remain active compatibility paths. |
| HYG-009 | Security/Tenant hardening and signing-boundary follow-up | The TODOs concern tenant licensing and signature-evidence persistence; removing or implementing them opportunistically would change behavior. |
| HYG-010 | Case-sensitive naming/import-path remediation | Directory renames can break Linux/case-sensitive imports, tests, source contracts, and history. |
| HYG-011 | Signing boundary refactor | Public, internal, USB, Agent, DSS, artifact, and validation paths have distinct trust responsibilities. |

## Recommended Next Phases

1. **Security/Tenant hardening:** tenant-scope workflow/outbox lookups and add cross-tenant tests for assignment and notification paths.
2. **Workflow editor refactor:** use the editor-consolidation plan to select a canonical editor, migrate entry points and tests, then remove the secondary UI.
3. **Runtime compatibility retirement:** inventory persisted legacy data, define cutover invariants, backfill safely, and retire fields only through staged migrations.
4. **Signing boundary refactor:** add a responsibility index and prove shared policy invariants before extracting any common logic.
5. **Case-sensitive naming/import-path remediation:** document the naming convention; migrate at most one module per isolated, case-safe PR.

## Verification Summary

- Batch 1: static/dynamic-import, route, registry, test, script, and CI checks for removed UI files; frontend lint, typecheck, production build, Docker frontend build, and service HTTP/log checks passed.
- Batch 2: clean install, frontend lint, typecheck, production build, and Docker production build passed after `react-pdf` removal.
- Batch 3: reference checks for the stale documentation removal, deterministic code-map generation, Markdown-link validation, and `git diff --check` passed.
- Batch 4: graph build and targeted route/import/test analysis completed; editor consolidation was documented without refactoring.
- Tooling: `code-review-graph` local data is ignored; the graph is available for future impact mapping and context reduction.
