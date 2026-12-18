# EX10 · Application kernel and studio decision record

Baseline b4fea299a743b3fa01d19a717d87c3eb2efd3035. Scope EX11 M5.01–10 plus master data and EX12 M6.01–12. DEC-03 accepted for EX11 and EX12 on 2026-12-18 by the project owner in chat. Merged on main as 6db68ea91da984d1e6370303b562faea66eda7bf after CI 8/8 and automated review with no findings. Store flexible values in PostgreSQL JSONB with selective typed projections, relational constraints and release history. DEC-04 remains document-bound. Generic ProcessSubject is outside this approval. Production deployment and external editors are separate decisions.

## Persistence and compatibility

Use additive PostgreSQL tables with UUID identities. Applications have a stable code unique within a tenant. The environment is part of each subordinate resource identity, including members, reviewed drafts, release pointers, records, typed projections, uniqueness reservations, links and audit events. Separate DEV, TEST and PROD memberships. Do not rely on client-selected IDs as proof of access. Foreign keys include parent scope. Existing form definitions, tasks, document IDs, outbox deliveries, file hashes, signing and connector credentials remain unchanged.

No custom tenant SQL, workflow engine or live editor is introduced. Resolve one optional existing document type release by exact tenant, ID, published state, component presence and immutable hash. Retain the digest in the reviewed candidate. A metadata reference never entitles the actor to open documents, launch workflow, send ERP traffic or sign. The existing document-specific configuration screens own workflow, DOCX and mapping changes. Standalone records do not become tasks. A future generic ProcessSubject requires an explicit Runtime V2 compatibility decision.

## Policy and state

Session only, feature off by default. A currently active tenant owner may create an app and manage assigned membership as its owner. No admin bypass. One scoped role per member per environment. No copying grants, production data, policy bindings or secrets on import. Creator cannot self-assign record access, review or publish. A reviewer must differ from the current maker. Publish requires a third actor and a still valid reviewer. Recheck membership, resources, dependency digests and optimistic locks in the same transaction as the change. No side effects for synthetic preview. Reject arbitrary actor and tenant input.

- OWNER and BUILDER edit drafts, export schema, import a checked draft and prepare compatible rollback. OWNER alone can change membership. Revoke stale review on relevant changes.
- REVIEWER and PUBLISHER may inspect draft metadata. Review pins version and digest. Publish appends an immutable release and switches the pointer atomically. Rollback is a new draft and requires review again.
- USER and STEWARD see released metadata and permitted records only. USER has own-record access and scoped active master lookups. STEWARD manages reference rows. No record access is inherited from a studio role. No confidential field queries, aggregates or writes by default.
- No externally delivered events. Append tenant and environment scoped audit metadata in the same transaction. Do not persist raw inputs, secrets or response bodies in logs.

## Migration, impact and tests

Deploy additive schema before opt-in code. No update of existing business rows. Benchmark synthetic keyset and projection queries, rehearse on an isolated database with legacy fixtures, verify unrelated records and signed artifact references, and test clean restore before any production rollout. Keep the switch off on failure. Roll back the application while retaining new tables and history. Do not drop tenant data. Rehearse additive schema evolution on a separate candidate with explicit approval. Reject destructive differences and ambiguous dependencies. Preserve older records with their original release.

Checks include manifest limits, unknown references, cross-environment and cross-tenant reads, stale writes, privilege changes between review and publish, masking and aggregate leakage, master data cycles, duplicate codes, indexed fields, released version pinning, real browser draft and record work, seven viewports and CI. Scope exclusions remain visible in execution records.

## Local rehearsal evidence

PostgreSQL 16.16 on loopback, synthetic rows generated for each query, five runs per mode. Run `node scripts/application-projection-rehearsal.cjs` from backend with an isolated local DATABASE_URL. The two projections returned identical ordered pages for tenant, environment and owner filters.

| Generated rows | Typed median (ms) | JSONB extraction median (ms) |
| --- | ---: | ---: |
| 10,000 | 1.93 | 1.79 |
| 100,000 | 19.66 | 18.00 |
| 1,000,000 | 149.90 | 160.67 |

This read-only experiment measures generated expressions. It cannot establish index selection, disk consumption, write amplification, restore safety or production capacity. The separate physical run below measures one indexed access pattern.

From backend, compile with `npx tsc -p tsconfig.tests.json`, then run `node --env-file=tests/.env.test.example --test .test-dist/tests/application*.test.js` and `node --env-file=tests/.env.test.example ../scripts/check-application-starters.cjs`. The starter check consumes the frontend template factory, section reorder and input projection, then exercises the backend compiler, reviewer and publisher separation, synthetic preview, calculations and isolated record updates with a memory fixture.

## Browser and rollout boundary

Keep APPLICATIONS_ENABLED unset by default. To opt in on an isolated stack, deploy the additive migration first, enable the switch on the backend and at Next build and runtime. The server route returns 404 with the switch off. The sidebar requires a visible application or permission to create one. Every API operation checks a live user session and scoped membership independently.

For the local cross-layer check, start Next in development with APPLICATIONS_ENABLED=true and both public API URLs set to http://127.0.0.1:3211/api/v1 on port 3211. From backend after compiling the tests, run `node --env-file=tests/.env.test.example ../scripts/check-application-browser.cjs` with Playwright Chromium installed, or set PLAYWRIGHT_BROWSER_CHANNEL=chrome. Four independent browser contexts create and reorder a payment application, review the saved hash, publish, and create a record. Chrome requests are intercepted and dispatched to the compiled domain services. Session and storage are fixtures. This check exercises UI payloads and returned values without starting a backend HTTP listener.

## Physical storage and application checks

Local run on 2026-12-18, PostgreSQL 16.16. Schema wave5check had four synthetic users and one Tenant Owner before migration 20261218090000_application_kernel. Schema wave5bench was created from scratch. Prisma validate, generate and migrate deploy passed. No legacy table was rewritten. Foreign keys briefly lock referenced tables. A five-second lock timeout aborts the migration transaction on contention. Roll back the application and disable the switch while retaining the new tables and audit history.

Run `node scripts/application-storage-rehearsal.cjs` in backend on an empty, migrated loopback schema wave5bench. Seven queries per mode, one owner, one numeric field, amount >= 50 ordered by amount and UUID with LIMIT 25. Both methods returned identical IDs and the plan selected platform_lookup_decimal. Measurements include local Prisma round trips. The test intentionally rolls back and leaves allocated disk pages. Use a fresh schema for space comparisons.

| Rows | JSONB median ms | Typed median ms | Record table with indexes, bytes | Projection table with indexes, bytes |
| ---: | ---: | ---: | ---: | ---: |
| 10,000 | 9.17 | 1.86 | 6,455,296 | 2,949,120 |
| 100,000 | 88.38 | 0.46 | 63,504,384 | 29,671,424 |

Bulk insertion took 414 ms for the first 10,000 records plus 210 ms to build projections. The next 90,000 took 3,763 ms plus 1,641 ms for projections. This range query excludes absent values. The application also handles exact filters, missing sort keys and a separate count. No inference about end-to-end page latency, concurrent throughput or production capacity follows from this probe.

- 35 application tests with RUN_POSTGRES_INTEGRATION=1 and APPLICATIONS_ENABLED=true on wave5check passed. Authenticated HTTP tests use a fresh synthetic tenant and verify cross-company and cross-environment denial, revocation, concurrent edits, release pinning and compatible rollback. Three repository tests use isolated transactions. CI uses applications_ci.
- Run `node scripts/check-application-live.cjs` from the repository root with local Next and Express on ports 3211 and 4010, APP_QA_PASSWORD and APP_QA_IDS supplied privately. The four fixture users are the owner, reviewer, publisher and record user, in that order. The three starter applications completed membership, review, publication and creation via authenticated HTTP. Chrome logged in as each actor and verified the catalog. An additional browser-only flow created a new application, reordered a field, saved, assigned three roles, reviewed the saved field order, published, created and edited a payment record, and verified persistence after reload. Review corrections bind every draft save to the active release and reject omitted mandatory repeating fields and unconditional required reference cycles.
- After clean shutdown, a cold copy of the local PostgreSQL cluster started separately on 55478. Counts and sorted row digests matched for 12 tables including 23 records and 176 events. This synthetic fixture does not establish production backup readiness or signed artifact recovery.
- Access inventory includes 20 new routes, 310 in total. Generic record workflow, online editing (K01) and production enablement remain separate decisions. Workflow, Word template and ERP configuration use existing document-type tools. Their external effects were not exercised. Final acceptance requires reviewed revision and CI evidence.
