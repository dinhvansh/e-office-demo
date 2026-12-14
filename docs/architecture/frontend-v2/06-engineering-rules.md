# 06 — Engineering rules (bắt buộc đối với code frontend mới/refactor)

Status: normative for Phase 1 code on this branch; not visual redesign approval.
Read root AGENTS.md, frontend/AGENTS.md and existing domain instructions first. In a conflict, security/business invariants and the existing UI contract win. Stop and record a conflict; never silently choose the easier rule.
MUST = acceptance requirement; SHOULD = justify exception in PR. Existing legacy files are not automatically violations that authorize broad changes.

## A. Code organization
| ID | Rule | Acceptance |
|---|---|---|
| FE-001 | App route only wires layout, params, feature entry. | No new network or business state machine in migrated page.tsx. |
| FE-002 | Group by business capability, not global file type. | requests/api, hooks, model, components, pages; no unrelated imports. |
| FE-003 | UI primitives independent from business. | Shared Button cannot import document/task/ERP modules. |
| FE-004 | Dependency direction app -> features -> platform/shared. | No imports from features into app or from core into features; no cycles. |
| FE-005 | Feature crosses boundary through an explicit public export or documented adapter. | No deep imports into another feature's private state. |
| FE-006 | Prefer pure domain helpers and focused components. | Review files >500 LOC, justify exceptions; never split by line count alone. |
| FE-007 | Avoid new generic abstractions without two proven consumers. | No empty folders, mega barrel files or global stores for local state. |
| FE-008 | Use strict typed DTOs and type-only imports. | No new any, ts-ignore or eslint-disable to hide errors without documented exception. |
| FE-009 | Keep existing alias @/ and consistent naming. | Component PascalCase, hook useX, typed service/model names; do not mass rename. |
| FE-010 | Update build/tooling when moving source. | Tailwind content globs, TS aliases, Docker context, tests, Next route and client boundaries verified. |

### Decision examples
- Render request card: feature component, props only.
- GET/POST request endpoint: feature api module, authenticated transport injected.
- Query cache and draft mutation: hook, never JSX component.
- Formula validation used only for immediate UI feedback: pure model helper. Backend compiler decides validity.
- DatePicker, Button, Dialog: existing components/ui; don't duplicate in features.
- User auth/session: platform provider; don't create separate auth token stores in each feature.
- Client boundary: mark hook/page entry 'use client' when needed; do not make the root application client-only unnecessarily.
- New route must not collide with a route in another Next.js route group (groups don't change URLs).

## B. Transport, state and errors
| ID | Rule | Acceptance |
|---|---|---|
| FE-011 | Reuse current authenticated fetchJson/fetchMedia for Phase 1. | No new axios/raw fetch call sites unless explicit public or special protocol justification. |
| FE-012 | Preserve endpoint, verb, body, query params, envelope and navigation. | Before/after contract table and fixture test for mutations. |
| FE-013 | Backend owns auth, tenant, status, workflow and signing. | UI never assumes hidden buttons enforce access; server 403 is failure. |
| FE-014 | Server cache separate from editable draft and presentation state. | Query via TanStack Query; local interaction state in component/hook. |
| FE-015 | Cache isolation and invalidation explicitly designed. | Query keys/tenant switch/logout assessed; do not silently change existing key in extraction. |
| FE-016 | Mutations are pending/disabled, success/error. | Prevent double-submit, no blind retry of POST/sign/publish. |
| FE-017 | Save uses server lock/version where available. | On conflict, reload/resolve; never silently overwrite newer draft. |
| FE-018 | No secrets in client cache/logs. | No PIN, raw credentials, OTP, invitation token in diagnostics. |
| FE-019 | Keep errors actionable and sanitized. | 401 existing auth recovery; 403 access denied; 409 stale conflict; 422 field feedback if contract supports; network/5xx retry for safe operations. |
| FE-020 | Avoid unbounded reads and accidental N+1. | Existing pagination/filter contracts; measure performance before claiming gains. |

Example endpoint adapter (actual pattern in requests pilot):
```ts
type FetchJson = <T>(path: string, init?: RequestInit) => Promise<T>;
type Draft = { id: number };
export const createDraft = (fetchJson: FetchJson, documentTypeId: number) =>
  fetchJson<Draft>('/form-instances', {
    method: 'POST',
    body: JSON.stringify({ document_type_id: documentTypeId }),
  });
```
The hook owns useMutation/onSuccess navigation and onError feedback. The component receives pending and onCreate props. No token parsing in the component.

## C. UX/UI rules
| ID | Rule | Acceptance |
|---|---|---|
| UX-001 | One obvious primary action for current state. | Disabled state explains missing prerequisite; no competing primary CTA. |
| UX-002 | Work-oriented language for employees. | Proposed changes to labels/routes need UX approval; Phase 1 preserves current labels. |
| UX-003 | Use current UI tokens/primitives. | No new theme, font, icon pack, radius system or custom modal until Design System V2 approved. |
| UX-004 | Handle loading, empty, error/retry, data, pending and success. | Screenshots/test cases for applicable states. |
| UX-005 | Keep user's context and unsaved data. | Cancel/back, validation, reload and conflict behavior explicit. |
| UX-006 | Permission-aware actions. | View/edit/approve/sign/publish mapped to server-authorized capability and state. |
| UX-007 | Use keyboard and mobile alternatives. | Focus, labels, accessible names, drag fallback, no clipped CTA. |
| UX-008 | Keep editor context visible. | Document type, draft/release, readiness, selected item and save state. |
| UX-009 | Respect public signing and editor special layouts. | Do not force global sidebar or shared modal into sensitive signing steps. |
| UX-010 | Do not hide important failure in a toast alone. | Field error near field, page errors with recovery, status announced. |
| UX-011 | Test responsive at 390x844, 768x1024, 1366x768, 1920x1080. | Record actual evidence; no fake screenshots. |
| UX-012 | UX redesign separate from behavior-preserving extraction. | Before/after approved flow and independent regression evidence. |

## D. Security and core invariants
- SEC-R01: authenticated tenant/actor from server; never trust tenant IDs or authorization supplied by browser.
- SEC-R02: no cross-tenant data in query caches, URL state, local storage, telemetry or object links. Cache lifecycle hardening is a separate security PR.
- SEC-R03: no new API token/ERP connector scopes, arbitrary external URL, credential reference or executable metadata in frontend refactor.
- SEC-R04: no workflow task action unless server confirms current active task, correct actor/type/status. Snapshot and completion policy are immutable for an in-flight run.
- SEC-R05: no signature method inferred from labels or visual state; use explicit backend type. PIN stays on Agent; signed artifact revision and PDF coordinates preserved.
- SEC-R06: no direct SQL, shell, arbitrary JS execution or raw secret access for AI; AI drafts validated metadata and an authorized human publishes.
- SEC-R07: no production data, real PII, credentials or private customer documents in fixture/screenshots.
- SEC-R08: no dependency upgrade, schema migration or security configuration change disguised as UI refactor.

## E. Delivery
- DEV-001: git status / HEAD / upstream / divergence first, preserve unrelated work.
- DEV-002: read nested AGENTS and nearest pattern, identify exact scope; record impact map before edits.
- DEV-003: refactor one seam at a time; preserve API/UI behavior; no blanket deletion.
- DEV-004: test baseline and candidate, record exact commands and SHA; NOT RUN is not PASS.
- DEV-005: no production deploy/merge before applicable gates, review and approval. Draft until blockers cleared.
- DEV-006: update source map, docs, migration ledger and test references in same change.
- DEV-007: don't delete legacy scripts, code or tests until dependency/consumer search, runtime/package references and replacement confirmed.
- DEV-008: fix root cause, never weaken assertion to make CI green; if source-string test moves, point to new location and keep equivalent behavior coverage.

Exceptions: state rule ID, why necessary, bounded scope, risk, compensating test, owner decision and expiry. Security/business invariants cannot be waived by coding agent.
