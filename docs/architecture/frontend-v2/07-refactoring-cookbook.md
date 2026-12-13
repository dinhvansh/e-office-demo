# 07 — Refactoring cookbook (step-by-step)
## 0. Every task
1. From actual local checkout (if available): git status --short --branch; git fetch origin; git rev-parse HEAD; git rev-list --left-right --count HEAD...origin/main. Never discard unrelated modifications. If connector-only, record remote baseline/branch and explicitly mark local status unavailable.
2. Read root AGENTS, frontend AGENTS, nested domain AGENTS, current UI design system, feature docs and relevant test files.
3. Name one objective and non-goals. For structure-only change, no visual, endpoint, DB or policy change.
4. Identify all route entries, imports, API calls, DTOs, state, selectors, storage, feature flags, permissions, async states, CSS classes and tests. Record table before/after.
5. Establish baseline with narrow tests and screenshots where relevant. If blocked, keep draft and do not claim acceptance.
6. Extract leaf/pure code, then API and hooks, then compose page. Maintain compilable small commits. Never move all folders in one step.
7. Search old and new imports, update tooling and source-based contracts. Verify Next client boundaries and CSS scan.
8. Run lint/typecheck/build and targeted behavior tests; verify desktop/mobile/keyboard where changed. Review diff for unintended semantics.
9. Record migration map, exact results, remaining defects, rollback. Open/update draft PR; no merge/deploy until approved.

## 1. Pilot template: requests
Route /requests/create -> features/requests/pages/CreateRequestPage.tsx -> hook -> api -> current auth provider. RequestTypeCard receives DTO and callbacks. Preserve capability, query key, POST body, URL and fallback.
Current baseline: feature off/empty -> Upload PDF; published -> form choice and optional PDF; POST success -> drafts/id; POST error -> toast and stay; no draft on GET.
Known deferred concerns: query tenant scope, unified create entry, capability error vs disabled, type handoff on PDF fallback. Do not fix them in structure-only PR.
Before moving component classes, inspect tailwind.config.js; Phase 1 now adds features/**/*.{ts,tsx}. Other directories must be added when introduced.

## 2. Form Builder extraction — PR 01C sequence
Source: app/(dashboard)/document-types/[id]/configure/page.tsx (3304 baseline lines). Do not move the entire page unchanged and call it done.
| Step | Extract | Keep invariant | Test before/after |
|---|---|---|---|
| C0 | Inventory types, helper functions, imports, effects and all source-string tests | map literal assertions to actual relocated files | existing dynamic form contracts, palette, mobile visual, feature toggle |
| C1 | Field types, empty definition/field, machine key, choice parsing, pattern helpers to model | exact Vietnamese normalization, stable key, options parsing and empty defaults | pure unit fixtures for diacritics, empty, repeated/invalid choices |
| C2 | DesignerFieldPreview and ArrayColumnsEditor to components | same field/table layout and accessibility labels | existing mobile UX and admin columns tests |
| C3 | Component palette and search | same field availability, icons and filtering | palette/keyboard behavior |
| C4 | Canvas/section and selected item properties | retain ordering, stable IDs, undo and keyboard reorder | reorder, select, copy, delete, undo |
| C5 | Form field/array properties and formula editor | required/read-only/sensitive, numeric/date precision, advanced settings | schema payload equality + preview |
| C6 | Query/API hooks and draft state | exact endpoint/payload, stale lock and autosave order | pending, conflict, failed autosave, no double writes |
| C7 | Preview/release and integration composition | current document type/release dependencies and backend compile authority | draft/compile/preview/publish, DOCX/ERP gates |
| C8 | Route cleanup | no duplicate logic or orphan path | full focused regression and source scan |

For C1, write tests for helpers before extraction. For C2+, move components with props that describe intent; don't pass the entire page state object to every child. For C6, audit useEffect dependencies and debounce cancellation on unmount/release switch; no implicit save after navigating away unless existing contract. Server response is canonical, not local preview.
Existing source-string tests (e.g. dynamic-form-mobile-ux.contract.spec.ts) currently read the old route. Relocate assertions to the correct file or replace with equivalent semantic assertions and demonstrate coverage. Never remove because they fail after move.

## 3. Workflow Studio — PR 01D
Source: app/(dashboard)/workflows/[id]/configure/page.tsx (2352 baseline lines).
D0 baseline tests: workflow-layout-mode, workflow-studio-reorder, workflow-parallel-blocks, workflow-document-type-policy, workflow-list-flow, workflow-preview-localization, uat-workflow-configuration and nested AGENTS.
D1 isolate pure step/block types and validation; preserve ALL/ANY/MINIMUM_N and four step types.
D2 extract user/participant selector and avatar, retain search/error behavior.
D3 extract canvas geometry and interaction (pan, zoom, drag/reorder, keyboard) from persisted workflow definition; no graph data model change.
D4 split property/assignment/completion panels, keep external placeholders and assignment validation.
D5 move API/query/mutation logic, preserve explicit workflow type, payload and activation confirmation.
D6 compose three-step wizard: information -> design -> review/apply/activate. Preserve dirty draft handling and exact release condition context.
D7 test: sequential, parallel, minimum count invalid/valid, cancel/confirm activation, step reorder, preview, mobile no overflow; compare payloads with baseline.
Stop on any different workflow definition or active instance behavior. No free-form BPMN or dynamic runtime branching in this phase.

## 4. Documents and signing (later PR, higher risk)
Inventory document list/detail, PDF viewer, editor, task action, public signing, USB Agent. Isolate view-only card/list first; signing command and coordinate logic last. Keep existing source revision, hash and page rotation transforms, OTP expiry, task eligibility, Agent origin/protocol and field requirements. Test synthetic PDFs with rotation/zoom/page count and fixture signatures; run real approved USB hardware acceptance before release. No PIN or private keys in logs.
Do not collapse external and internal routes into one implementation just because labels match.

## 5. API consolidation — PR 01B before migration
Inventory lib/api.ts, useAuth().fetchJson, fetchMedia and raw fetch. For each caller record method, response envelope, headers/auth, body, retry, abort, download URL handling, query key, errors, permission. Choose single transport only after tests for 401 refresh/concurrent refresh, logout, multipart/binary, 403/409, safe retries. Keep auth hardening separate. Delete Axios wrapper only if all runtime/test callers gone and build verified.

## 6. Dead code cleanup procedure
Do not use filename age or LOC as evidence. Search static/dynamic imports, route discovery, package scripts, Docker COPY/entrypoint, CI, docs, runtime filesystem references, test fixtures, public URLs. Classify KEEP / MIGRATE / QUARANTINE / REMOVE with evidence. For removals capture old SHA, replacement, test and revert plan. Production backend scripts are a separate packaging/security PR, not frontend cleanup.

## 7. Verification commands
Node 24/npm 11. From frontend:
```sh
npm ci
npm run lint
npm run typecheck
npm run build
npx playwright install --with-deps chromium
PLAYWRIGHT_BASE_URL=http://127.0.0.1:3211 PLAYWRIGHT_MANAGED_SERVER=1 npx playwright test tests/request-picker.spec.ts
```
Read each special Playwright config before other suites. Use isolated DB/synthetic fixtures; no production. Record baseline and candidate exact SHA, commands, exit, artifacts, browser/viewport, known gaps. Build PASS alone is not a usability or security pass.
