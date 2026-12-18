# EX11 · M5.03–05, M5.08 and K05 · Record engine

Baseline b4fea299a743b3fa01d19a717d87c3eb2efd3035. Dependencies are EX04, EX10 and the manifest compiler. Implementation scope is the default-off application pilot. The parent package owns approval, release and app-environment access checks, additive migrations, authenticated Web/API registration and app-level row locks. No legacy workflow, signature, outbox delivery, document or artifact change. No generic transition creates a task, file or external operation.

## Impact and proposed operation contract

Under the authenticated application environment, use GET /records/:entityKey and GET /records/:entityKey/:id, POST {values}, PUT {row_version,values}, DELETE {row_version}. Query limit, cursor, indexed sort, direction, equality filter with value and includeInactive apply after row authorization. The item contains id, entity_key, release_id, state, row_version, values, created_at and updated_at. A list returns items, total and nextCursor. The server merges visible inputs and recalculated fields, rejects unknown or protected writes and treats null as removal of an optional value. Server-bound decimal strings and exact UTC dates avoid float or locale conversion in the stored payload. Currency is pinned by metadata. A request without a document has no signing effects.

Only authenticated USER and STEWARD roles in the exact tenant, app and environment can read their own ordinary rows and consume active master data. Only STEWARD may change master data, import a bounded batch, inspect inactive rows or reactivate a master. GET /records/:entityKey/report groups permitted indexed fields and optionally sums a numeric projection. No sensitive fields may be queried, assigned or exported. A permission to design or publish metadata has no implicit record access. The release defines entity semantics. A synthetic preview has no database access, does not resolve reference IDs and is never accepted as a write authorization.

Require an optimistic version for each update, archive or activation. Server-side history records operation, actor, release and version in the same transaction as the row, typed projections, reference links and uniqueness reservations. Never log values or return raw database errors. No physical delete or destructive migration. Restrict references to live, same-context, typed and readable targets. Prevent cycles in single-master hierarchies, reject orphaning changes and retain code history across inactivity.

## Verification plan

Exercise APP-01, APP-03–09 and AT02–05, AT07–13 with two contexts, hidden fields, invalid types, hierarchy cycles, stale writes, unauthorized group/count, schema evolution, replay, and master activation. Keep the switch off and preserve pinned data on rollback. Evidence follows the backend package and exact-commit CI.

## Local evidence and remaining gates

All 12 focused tests passed locally. The scoped TypeScript check also passed. Reproduce from `backend` with

```sh
node --env-file=tests/.env.test.example -r ts-node/register/transpile-only --test tests/applicationRecord.*.test.ts
node node_modules/typescript/bin/tsc --noEmit --esModuleInterop --target ES2020 --module CommonJS --skipLibCheck tests/applicationRecord.service.test.ts tests/applicationRecord.query.test.ts tests/applicationRecord.validation.test.ts
```

The tests exercise the domain service with a test-only in-memory repository. They cover owner filtering, cursor binding, masking, audit projection, stale versions, master hierarchy constraints, validation and decimal calculations. They do not verify database isolation or HTTP access. See [EX11 database and HTTP verification](Wave5-6-architecture.md#physical-storage-and-application-checks) for the separate PostgreSQL implementation and integration results.
