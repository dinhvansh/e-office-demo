# EX09 · M4.09–11 · Three demo request templates

Baseline `a61a3b7eb63bdad7f8d0868ac0657c91dc0c5385`, branch `feat/wave4-integration-acceptance`. Shared implementation under review. See [offline setup](../../../../backend/examples/golden-paths/README.md), [acceptance scope](../02-golden-path.md), EX05 and EX08. The examples retain the existing document type, form version, release, locked workflow blocks and owner draft model.

| Scope | Supported demo behavior | Local evidence |
| --- | --- | --- |
| M4.09 | Vendor, payment lines, staged evidence, manager and Finance. CEO added above VND 100 million. | Negative and empty amounts, unknown vendor, forged total, exact boundary and one VND above. |
| M4.10 | Trip dates, expense rows in one declared currency, decimal total, manager and Finance. | Impossible and reversed dates, unsupported currency, decimal sum, two review blocks. |
| M4.11 | Synthetic vendor and item selections, positive quantity, entered line subtotals, budget reference and extra approval above VND 50 million. | Zero and negative quantity, both sides of the threshold, schema-bound sandbox mapping and missing external ID. See the ERP handoff record for recovery. |

## Impact and compatibility

The offline examples emit existing form and plan metadata and blank Word templates. Existing authorized builders bind workflow block IDs and publish through current APIs. Assignment names never grant access. The local PostgreSQL fixture creates separate actors and exercises service-layer publish, draft ownership, stale writes, actual block ID resolution and generation request deduplication. It uses synthetic attachment metadata and no running converter, ERP or worker.

Only new schema compilations mark known numeric expression results eligible for numeric conditions. Untyped expressions and existing catalogs retain the previous routing restrictions. The form engine now enforces declared computed validation and rejects normalized impossible ISO calendar dates. Existing forms with invalid computed bounds or dates can therefore surface validation errors. No historical row is rewritten.

Official generation requires a clean, active, materializable attachment on the same tenant and instance for each required top-level FILE field. A general upload can satisfy a single file slot. Multiple slots require explicit field keys. Withdrawal checks draft status in the same transaction and conflicts with concurrent generation. Existing artifact hash verification and atomic outbox enqueue remain in place. No schema migration, new permissions, external write, automatic publishing or default flag changes.

## Verification

Windows, Node 24.11, isolated migrated loopback PostgreSQL schema `wave4golden`. Run from `backend` with `RUN_POSTGRES_INTEGRATION=1`, test-only conditions enabled, ERP enabled with an empty binding list for the CI-like run, and a local test database.

```sh
node node_modules/prisma/build/index.js migrate deploy
node node_modules/typescript/bin/tsc -p tsconfig.tests.json --outDir .golden-wave4 --pretty false
node --env-file=tests/.env.test.example --test --test-concurrency=1 .golden-wave4/tests/goldenPathTemplates.test.js .golden-wave4/tests/formWorkflowPlan.compiler.test.js .golden-wave4/tests/formRuntime.engine.test.js .golden-wave4/tests/goldenPaths.postgres.integration.test.js .golden-wave4/tests/documentGeneration.contract.test.js .golden-wave4/tests/dynamicFormFoundation.postgres.integration.test.js
```

31 passed, 0 failed, 2 skipped. Both optional LibreOffice conversion tests were disabled locally. With RUN_DOCX_CONVERSION=1 the three sample PDFs are checked for title, amounts, totals, page count and unresolved markers. Every generated DOCX passed ZIP inspection, placeholder validation and actual two-row merge. The release test pins template metadata. No end-user sign-off, external posting, mixed-currency conversion, production finance masking review or signed PDF acceptance is inferred. Exact PR SHA, CI, release and acceptance remain with the parent package. Roll back the examples and narrow compiler/runtime changes together before publishing templates that rely on the new typed totals.
