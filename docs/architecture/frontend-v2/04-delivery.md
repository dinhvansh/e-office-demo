# 04 — Delivery plan and gates
## Work packages
| PR | Scope | Acceptance / stop condition |
|---|---|---|
| 01A | Architecture docs, request picker pilot | route/labels/endpoints unchanged; lint/typecheck; mock browser tests; no backend changes |
| 01B | Dependency graph and transport inventory | classify actual call sites, detect cycles, preserve behavior; no auth rewrite |
| 01C | Extract Form Builder incrementally | pure helpers then palette/preview, state/hooks, inspector; existing contract tests mapped; same schema payload and publish |
| 01D | Extract Workflow Studio | canvas/pan/zoom, assignments, policies, activation; ordered block payload unchanged |
| 02 | Approved Design System V2 | visual approval and responsive/keyboard evidence; update frontend/AGENTS and UI contract together |
| 03 | Shell + navigation | preserve routes, role-aware links, special public/editor layouts, deep links and mobile behavior |
| 04 | Workspace journeys | one clear create entry, inbox, records, error/empty/loading, user UAT |
| 05 | Signing/document screens | real hardware acceptance and PDF geometry regression; no signing protocol change |
| 06 | Studio and Administration | context, readiness, permission tests, same backend contract |
| 07 | Full acceptance | all required tests, security gate review, staging smoke and rollback drill |
| 08 | Application platform/AI | separate architecture decision and migration plan; feature flags off by default |

Do not batch all work into one unreviewable PR. Track old-to-new paths and remove legacy implementations only after consumer search and regression tests. Keep commits small and reversible. No production merge/deploy from this draft.

## Required test commands (from frontend/)
- npm ci (Node 24 / npm 11 per package engines)
- npm run lint
- npm run typecheck
- npm run build
- PLAYWRIGHT_BASE_URL=http://127.0.0.1:3211 PLAYWRIGHT_MANAGED_SERVER=1 npx playwright test tests/request-picker.spec.ts
- Relevant existing dynamic form, navigation, signing, workflow and UX suites. Some use special config files; read each before run. Run all unaffected contract tests and relevant integration suites before merge; record exact SHA, command, result, environment, artifacts.
- Backend tests only where contract/regression requires; full CI and Docker E2E must pass at merge candidate. No test PASS claimed from baseline alone.

## Test matrix
Picker: feature disabled, loading, empty, fetch failure/retry, published options, create pending/success/failure, allowed PDF fallback, mobile/no overflow. Mocked UI tests do not validate backend authorization.
Form: repeating rows, computed values, references, attachments, autosave, stale revision, generation/publish.
Workflow: sequential/parallel, ALL/ANY/MINIMUM_N, invalid assignee, condition preview and immutable running instance.
Signing: electronic, external OTP expired/revoked, USB success/failure/cancel, PDF field position/rotation, immutable artifact.
Security: two tenants, least privileged role, expired session, 403/409, no UI bypass, no secrets in logs.
Accessibility: keyboard tab order, dialog focus, labels, live status, drag fallback, contrast; 390x844, tablet, 1366x768, 1920x1080.
Performance: capture JS bundle and interaction timings before/after; no invented improvement.

## Rollback
Frontend-only pilot requires no schema migration. Revert pilot commit/PR if regression; keep prior image by immutable SHA. For later release rollback, preserve application data and runtime snapshots; never blindly revert database migrations. Do not delete source docs/evidence/test artifacts without owner approval.
## Definition of done
PR reviewed, no unrelated diff, CI exact SHA green, relevant tests run and recorded, visual evidence if UI changed, user sign-off for new visual language, staging smoke, release notes and rollback steps. If a gate cannot run, label BLOCKED/NOT RUN, keep draft.

## Parallel platform access workstream
A0-A6 in [Platform Access acceptance](../platform-access/04-acceptance.md) are separate scoped PRs. Start API contract inventory during foundation; scoped identity/security before exposing external adapters; read-only CLI and MCP first, restricted draft writes last. UI refactoring does not depend on remote MCP deployment.
