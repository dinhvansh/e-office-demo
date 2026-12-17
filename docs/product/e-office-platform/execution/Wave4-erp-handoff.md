# EX09 · M4.06 and M4.07 · Verified ERP handoff and recovery

Baseline a61a3b7eb63bdad7f8d0868ac0657c91dc0c5385, feat/wave4-integration-acceptance. Scope is the sandbox worker, existing operator commands and isolated tests. EX05 outbox guarantees and EX08 completed documents remain prerequisites. Review against AGENTS.md, authorization-v2 AT36/AT37 and the dynamic form ERP specification.

## Impact map

The worker must pin an approved tenant, release, mapping and active destination to an existing completed document and verify the signed PDF bytes. A duplicate delivery or lost reply must not generate another external document. Use existing sync records, steps, request hashes, timestamps, audit and outbox keys. No database migration, signing, runtime, storage writes, new permissions or API routes. External requests stay outside transactions. Existing retry and reconcile permissions stay separate from mapping and secret custody. Only safe status fields leave the operator command. Keep ERP disabled by default and test against loopback only.

## Contract and recovery

- Transactional enqueue uses one tenant/document/mapping key. A conditional claim uses the existing next_attempt_at as a ten-minute deadline only in PROCESSING. A second delivery cannot claim the live worker. The scheduler requeues expired claims. State changes check the claim in the same transaction as audit and outbox writes.
- Activation and the worker both require write methods for create/upload and a GET lookup path containing {idempotency_key}. Connector reads stop above 5 MiB, including chunked responses. Before external creation the worker checks the release, published mapping hash, completed document, actual signed PDF SHA-256 and an idempotency-keyed GET lookup. The create step saves its request hash before sending. Binary and Base64 attachment requests carry a separate stable key derived from that document operation and the verified SHA-256.
- A lost response, create 5xx or uncertain commit requires a read keyed by the original idempotency key. An unavailable lookup preserves uncertainty. A 404 without stronger proof of absence stops at RECONCILIATION_REQUIRED. A missing required reference also waits for reconciliation. Both cases prohibit automatic re-creation. A successful lookup persists the mapped references atomically and resumes upload. Upload retry never repeats creation.
- The existing retry and reconcile commands accept only their allowed states. They atomically enqueue a single intent per attempt, record actor and previous status, and return only id and status. No raw connector or database response is returned.

## Local evidence

Windows, Node, migrated private PostgreSQL schema on 127.0.0.1:55477, synthetic HTTP server bound to loopback. Set RUN_POSTGRES_INTEGRATION=1 and ERP_INTEGRATION_ENABLED=true only in the isolated test process. No real ERP credentials or traffic.

```sh
cd backend
node node_modules/prisma/build/index.js migrate deploy
node node_modules/typescript/bin/tsc -p tsconfig.tests.json --noEmit
node --env-file=tests/.env.test.example -r ts-node/register/transpile-only --test --test-concurrency=1 tests/integrationConnector.contract.test.ts tests/integrationSync.postgres.integration.test.ts tests/integrationConnection.policy.test.ts tests/referenceData.postgres.integration.test.ts tests/integrationMapping.compiler.test.ts tests/referenceData.compiler.test.ts tests/integrationOperations.test.ts tests/integrationMapping.postgres.integration.test.ts
```

Typecheck passed. 34 tests passed, zero skipped. Coverage includes unbounded chunked and oversized declared responses, invalid operation configuration, concurrent enqueue, duplicate deliveries, changed mapping hash, different PDF bytes, tenant isolation, dropped create response followed by 503 and 404 lookup, delayed resolution, missing reference, stale worker, unkeyed lookup rejection, binary/Base64 upload hashes and audited concurrent operator commands. The provider must honor idempotency keys for attachment retries. Provider behavior has not been verified outside the sandbox.

Status IN_REVIEW. Exact-commit CI, owner acceptance and release evidence belong to the parent batch. Revert the scoped changes with ERP workers disabled. Drain and review pending or uncertain operations before enabling a previous version.

An explicit HTTP 429 on create permits a retry with the identical request hash and idempotency key. A 429 during lookup leaves the result uncertain and cannot permit a second create. Both paths passed in the isolated ten-scenario PostgreSQL suite.
