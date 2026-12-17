# EX09 · M4.05 and M4.08 · Sandbox and document recovery

Baseline a61a3b7eb63bdad7f8d0868ac0657c91dc0c5385. Dependencies EX05 and EX08. Review alongside M4.06–07. No automatic ERP activation, grant, schema, template, signing, artifact or worker change in this slice.

## Impact and access

An authenticated mapping manager can POST an empty object to /integration-connections/:id/test-sandbox. Require an active tenant connection and an exact operator binding with sandbox set to true. The probe sends only HEAD /health to the approved origin, with the approved header, no redirects, body or user-defined path. The timeout is five seconds. Audit the actor and outcome without response content. No form, outbox, sync or ERP business write. Existing bindings default to no probe.

Document readers with integration_reference:read_all and object access retain GET /documents/:id/integration-status and /external-references. Bound history and step counts, omit raw error text and identifiers, mask sensitive references before transport. Only display retry or reconcile for the matching server state and existing integration_operation permission, and confirm each POST. Keep endpoint /integration-sync-records/:id/{retry,reconcile} and empty body. The service owns atomic replay checks. The flow and configuration screens reuse the existing dashboard controls.

Test disabled, foreign, unapproved, redirected and failed probes, redaction, stale status, permission denial, no automatic POST and mobile recovery. Revert frontend and backend together. Remove sandbox from operator bindings before rolling back strict registry parsing. No deployment or real ERP calls in these tests.

## Implementation and verification

The connection summary exposes only the derived sandbox_available flag for the probe. Authorization is checked again when invoked. Operators must mark a dedicated test origin with `"sandbox": true` in ERP_CONNECTION_BINDINGS and provide HEAD /health. HTTP success means the health endpoint responded. This does not establish that mappings or business operations will succeed.

GET status includes the latest record and up to nine older runs, ten ordered steps and one hundred references. The projection excludes transport hashes, raw failure text, upstream document credentials and deduplication keys. Read access to the associated document is checked before each retry and reconcile in addition to the existing operation permission. Missing and inaccessible jobs receive the same response. A stale or denied command triggers a status reload. No automatic command is submitted.

Local verification on the EX09 worktree used PostgreSQL on the loopback interface in isolated schema wave4ops with migrations applied. From backend, `node --env-file=tests/.env.test.example -r ts-node/register/transpile-only --test tests/integrationOperations.test.ts tests/integrationConnection.policy.test.ts` with RUN_POSTGRES_INTEGRATION=1 passed 9/9. The sandbox test verifies the only persisted effect is the audit outcome. `node node_modules/typescript/bin/tsc -p tsconfig.tests.json --noEmit` passed.

From frontend, `node node_modules/@playwright/test/cli.js test integration-operations --workers=1 --trace off` passed 4/4 on Chrome against Next on 3211 with intercepted API responses. The checks cover all seven required widths, a read-only actor, separate retry and reconcile, keyboard, dialog cancellation and focus restoration, redaction and reloading after failure. [Desktop and mobile snapshots](../../../ux/evidence/integration-operations/) use synthetic records. Set ERP_UI_EVIDENCE=1 to regenerate. Browser tests use fixtures and the backend probe uses a local HTTP server. No production ERP was contacted. Full frontend gates and exact merge revision are tracked with the parent EX09 batch.
