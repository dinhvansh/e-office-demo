# Test strategy

## Current suites

| Suite | Location / command | Protects |
| --- | --- | --- |
| Backend unit/contract | `backend/tests/*.test.ts`; `cd backend && npm test` | Policies, services, source contracts, auth, signing, outbox |
| PostgreSQL integration | `*.postgres.integration.test.ts` within backend test command, gated by test DB env | Runtime/schema/lifecycle/USB transactional behavior |
| Playwright | `frontend/tests/*.spec.ts`; `cd frontend && npm run test:e2e` | App routes, workflow/signing UX, accessibility and lifecycle |
| Agent | `dotnet test agent/FlowDocker.EOffice.Agent.Tests` | Loopback protocol, state, certificate, URI, temp-file and installer contracts |
| DSS | Maven projects in `agent/dss-bridge` and `backend/dss-validator`; Agent integration script | PAdES bridge/validator behavior and integration |
| Docker storage E2E | `npm run e2e:docker`; `npm run e2e:s3` | Compose services, local/S3-compatible storage and full stack |
| Installation smoke | `npm run smoke:install` | Clean install/package/bootstrap assumptions |

The generated [test inventory](../generated/test-inventory.md) is the current file-level list.

## Change-to-gate matrix

| Changed area | Required gates |
| --- | --- |
| Pure backend policy/service | Focused test, then `cd backend && npm test`; lint/build when types/imports change |
| Prisma/migration/runtime/outbox | Backend tests plus PostgreSQL integration on a production-like DB; migration deploy rehearsal |
| Workflow/signing API | Backend suite, relevant Runtime V2/signing PostgreSQL tests, focused Playwright happy/failure path |
| Frontend route/component | `npm run lint`, `npm run typecheck`, focused Playwright; responsive/accessibility checks |
| Agent/loopback/USB | Agent test project, backend USB tests, integration PAdES script where environment supports it |
| DSS/PAdES | Maven tests/build, backend validation tests, USB integration path |
| Storage/Compose | Docker local E2E; S3 E2E when storage path changes |
| Installer/package/bootstrap | Installation smoke plus platform-specific installer checks |
| Docs/code-map only | Run generator twice, link/path checks, `git diff --check`; lint/typecheck because package script changed |
