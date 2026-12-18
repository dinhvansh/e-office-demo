# EX11–12 · Application manifest compiler

IN_PROGRESS · M5.02, M5.04, M5.07, M5.09–10, K05, M6.01–05 and M6.09–12. Baseline main b4fea299a743b3fa01d19a717d87c3eb2efd3035, equal to origin/main. EX10 design inputs are 06, 07, 08, 13 and 14, Authorization V2 and the platform access rules.

## Impact

A bounded, pure compiler accepts draft JSON from the application service and Studio. The input model follows the 0.1 design seed with an explicit 1.0 contract. It does not accept tenant, environment, principal, records, execution state, raw grants, absolute endpoints or credentials. Existing document releases are referred to by one immutable release ID. The authenticated service must resolve all references for the current scope, verify policy, pin resolved hashes, enforce optimistic locking and maker/checker separation, and emit transactional audit evidence. Metadata alone cannot confer access.

Reuse the existing canonical JSON helper and form schema compiler for deterministic fingerprints, numeric dependency checks and cycle detection. This unit does not add migrations, DB queries, API routes, Runtime V2 transitions, storage writes, outbox effects, UI routes or network activity. Removal requires reverting application integration with the compiler while preserving pinned manifests. Check strict input, imports, stale or invalid dependencies, sensitivity, layout, backward compatibility and SHA-256 stability locally and in CI. Acceptance remains with the parent package.

## Compiler contract

The metadata parser accepts schemaVersion 1.0 with a stable uppercase code, name, policyRef owner, entities, forms and optional views. The seed version is rejected because an implicit conversion would lose policy and currency decisions. TypeScript exports ApplicationManifest, Entity, Field and View from backend/src/modules/applications/manifest.ts. Canonical JSON uses UTF-8, sorted object keys, ordered arrays and SHA-256. Bounds are 1 MiB, depth 20, 10,000 JSON nodes, 20 entities, 100 fields per entity and one array level of up to 100 rows. References use local entity keys. Release references use release:<positive integer>. Syntactic acceptance never authorizes a reference. Candidate resolution binds document dependencies to a verified tenant and digest.

Import accepts either an object or serialized JSON and returns a fresh compiled object. Structural and semantic errors include a field path and a safe diagnostic. Export returns only validated metadata. Diff reports paths and change kinds without field values. Stable key removal, new mandatory fields, incompatible formula/type/relation changes, visibility or sensitivity changes and narrowed value constraints block publication. A compatible rollback restores the prior layout as a new candidate and retains optional fields added since that version. No existing record is rewritten.

## Record interface impact

Under EX11 and EX12 the existing application workspace hosts the record interface for USER and STEWARD with published metadata. Reuse shared controls, the requests list/board pattern, scoped queries, accessible dialogs and status components. Only allow query keys and report columns supported by the active manifest. Master import, inactivation and activation are STEWARD actions. Server authorization, not role presentation, determines access. REST paths and rollback are in Wave5-records.md. Check scopes, stale writes, confirmation, keyboard return, pagination, reporting and responsive overlays with mocked transport.


## Verification

- From backend, `node --env-file=tests/.env.test.example -r ts-node/register/transpile-only --test tests/applicationManifest.test.ts` passed all 7 compiler cases. Scoped compilation passed.
- From frontend, `node node_modules/typescript/bin/tsc --noEmit` and scoped ESLint passed. With a running local Next server and Chrome, `node node_modules/@playwright/test/cli.js test application-records --workers=1` passed 12 tests using fixture HTTP responses. Cases cover drill-down, keyboard return, hidden fields, history, typed filters, cursor reset on conflict, board, partial report, conditional submission, stale writes, unsaved changes, archive confirmation and master permissions.
- Checked list and dialog widths at 360, 390, 430, 768, 1366, 1648 and 1920 px. Screenshots at [390 px](../../../ux/evidence/application-records/app-records-list-390.png) and [1366 px](../../../ux/evidence/application-records/app-records-list-1366.png) include matching [mobile](../../../ux/evidence/application-records/app-records-detail-390.png) and [desktop](../../../ux/evidence/application-records/app-records-detail-1366.png) detail dialogs. Set RECORD_UI_EVIDENCE=1 to regenerate.
- Browser fixtures exercise the UI contract only. Live database, release, permissions and migration verification belong to integration suites. Board groups cover only the visible page. Reports use server-side aggregates. No production approval or deployment is implied.
