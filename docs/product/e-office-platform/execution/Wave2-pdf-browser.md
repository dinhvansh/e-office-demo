# Wave 2 · PDF browser regression

Branch fix/w2-pdf-webpack from 829bf17. Browser testing with a disposable tenant exposed a client error inside pdfjs-dist/build/pdf.mjs when using Next dev with Webpack. The editor crashed before its toolbar mounted. Use the packaged minified entry for that bundler in development only. The exact alias leaves the local worker asset path and production bundle configuration intact. No changes to UI layout, API, schema, permissions, USB Token handling or cryptography.

The Golden Path browser spec now checks the Vietnamese page input and page count plus the rendered canvas. It selects the assigned signature field and saves the typed signature before the explicit final confirmation. It checks the newly created workflow and type by exact label. The fixture uses synthetic employee accounts and the test database only.

For reproduction run the dev server with --webpack, an isolated API and outbox worker, then golden-path-browser.spec.ts with test identities. Never run this data-creating suite against live records. Revert the entry alias independently if upstream packaging changes. Real USB Token signing, ERP and real DOCX conversion are outside this test.

## Sequential signing regression

The second Runtime V2 signer reached a rejected in_progress to in_progress transition. The electronic signing command now checks whether the same tenant, document and request are already in the signing phase. If so, retain that phase while completing the locked task. All other transitions still pass through the existing policy. No global self-transition was introduced. Keep the pending-signer conditional write, audit and outbox in the same transaction. The runtime alone schedules the final artifact for task-bound signers.

The unit regression exercises the second signature and duplicate submission. Browser coverage must observe the redirect to My Tasks, wait for asynchronous completion and inspect the downloaded PDF prefix. On Windows the test worker uses PDF_UNICODE_FONT_PATH and PDF_UNICODE_BOLD_FONT_PATH pointing to installed fonts. Production Linux fonts are unchanged. Reverting the command restores the second-signer failure. Reconcile test or affected workflows through the normal task lifecycle.

A second fault was reproduced after the signing-phase fix. The first signature had already produced a progressive PDF with a path and hash. Runtime finalization treated that partial file as final. Preserve the existing exact-byte USB branch and queue a single final PDF job for electronic signatures, even when a progressive file exists. Coverage includes both outcomes and the original runtime deduplication key. No new event type or migration.

Local verification uses the combined draft tree for #24 through #34 plus this patch, with PostgreSQL 16, Redis 7 and Node 24. A separate run without #26 exposed the known stale assignRoles assertion in organizationStructure.contract.test.ts. The correction lives in #26. Frontend production build, lint and typecheck passed. This branch changes the dev-only Webpack path. Tests use electronic signatures only.

Final combined results on 2026-12-15. All three Chromium scenarios passed using a real local API, queue and database. Both flows returned PDF downloads after completion. Default backend suite had 369 passing, 39 opt-in or platform skips and zero failures. Browser console still reported PDF worker cancellation during navigation. No hardware or external service used.
