# E-Office Frontend V2 — Foundation & UX transformation
Status: PROPOSED TARGET / PHASE 1 STARTED / NOT RELEASED
Baseline: main@e3951f3c519145b4792865d1e4c88c83bef1a4da, 2026-12-13. Owner: E-Office maintainer.
Branch: refactor/frontend-foundation-v2.

## Objective
Reduce operator friction and code coupling, then enable AI/low-code without rewriting Core. This is an incremental migration of Next.js App Router, not a new frontend or a backend rewrite.
The current UI contract in ../../ux/e-office-ui-design-system.md and frontend/AGENTS.md remains mandatory until an explicitly approved replacement is committed. Draft V2 screens are not implementation authority.

## Baseline evidence
- 303 frontend tracked files, 44 app files, 95 components, 74 test files (not test cases).
- document-types/[id]/configure/page.tsx: 3304 lines, 18 useState declarations, 4 useQuery, 5 useMutation, 12 fetchJson call occurrences.
- workflows/[id]/configure/page.tsx: 2352 lines, 20 useState, 6 useQuery, 6 useMutation, 17 fetchJson call occurrences.
- App Router layout has pathname-based special studio shell selection; auth-provider supplies fetchJson/fetchMedia; lib/api.ts provides a separate Axios client reading localStorage.
- Next 16, React 19, Tailwind 3, Radix primitives, TanStack Query 5, Zod, existing VI/EN i18n, Playwright. React runtime/types major-version mismatch deserves a separate dependency review, not an opportunistic upgrade.
- Existing backend owns permissions, tenant context, release validation, workflow task eligibility and signing truth. Preserve them.
- GitHub CI/CD success at baseline is historical; this branch must pass independently.
- Static review only, no local clone or live authenticated browser in this session. Counts are source observations, not performance measurements.

## Read order
1. [Target architecture and migration boundaries](01-architecture.md)
2. [UX and screen inventory](02-ux-blueprint.md)
3. [Technical flows and security](03-technical-flows.md)
4. [Delivery backlog, verification and rollback](04-delivery.md)
5. [Phase 1 pilot evidence](05-pilot.md)
6. [Mandatory engineering rules (rule IDs)](06-engineering-rules.md)
7. [Refactoring cookbook (step-by-step)](07-refactoring-cookbook.md)
8. [Detailed UX implementation specification (proposed)](08-ux-implementation-spec.md)
9. [Work item / PR template and migration ledger](09-work-item-template.md)

## Non-goals
No API, DB, schema migration, workflow engine, agent, signature coordinate, permission semantics, Redis or production deployment changes in the first frontend-only PR. No blanket deletion of legacy files. No new UI library. No AI runtime privileges. No merge until independent checks and user acceptance.

## Cross-channel platform access
See [REST/SDK/CLI/MCP foundation](../platform-access/README.md) for the separate access architecture, rule IDs, registry and rollout gates. Frontend-only PRs must preserve the existing API; no MCP or CLI runtime activation in this branch.

See [Authorization V2](../authorization-v2/README.md) for role/scope/field policy and admin UX specifications. Existing backend authorization remains authoritative until approved migration.

## Pilot CI follow-up
See [10-pilot-ci-followup.md](10-pilot-ci-followup.md) for the failed browser gate and candidate fixture/config fix. The prior build success is not browser acceptance.
