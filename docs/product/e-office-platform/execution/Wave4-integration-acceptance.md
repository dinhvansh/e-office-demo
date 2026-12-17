# Wave 4 · EX09 · Sandbox acceptance

Wave 3 head 161aaf46e40aa8131546379ad85bce1a8cc5f585. Scope is the existing application, isolated PostgreSQL and synthetic services. The acceptance unit is the reviewed PR tree with successful checks. The GitHub merge and check records identify exact commits. No production activation, new grant, migration, live ERP call or automatic template installation.

| Scope | Verification |
| --- | --- |
| M4.01–02 | Connection origin and tenant binding, disabled draft, source access, freshness and revocation. See [connections](Wave4-connections.md) and [cache](Wave4-reference-cache.md). |
| M4.03 | [Mapping](Wave4-mapping-validation.md). The editor emits separate system, computed and user-input resolvers. Release validation checks field paths and operator approval. PostgreSQL exercises rollback and immutable reuse. |
| M4.04 | [Webhook delivery](Wave4-webhook-history.md). Verify redaction, scope, replay and withdrawal with the delivery and persistence suites. |
| M4.05 and M4.08 | [Sandbox and recovery](Wave4-sandbox-operations.md). Health probe, document read authorization, history, retry and reconciliation are gated separately. |
| M4.06–07 | [Handoff](Wave4-erp-handoff.md). The purchase sample drives the uncertain-create scenario through the PostgreSQL worker and a loopback HTTP server. The server reads the body before dropping the connection. Verify one create, keyed lookups, one upload and matching artifact digest. |
| M4.09–11 | [Request templates](Wave4-golden-paths.md). Payment, travel and purchase use synthetic tenant workflows and the existing form engine. [Offline setup](../../../../backend/examples/golden-paths/README.md). |

Local validation used Node 24, a migrated loopback database and Chromium. 88 backend checks passed, with two LibreOffice checks delegated to Linux CI. Five ERP browser cases passed with intercepted transport. Frontend types and lint passed. The document and connector cases test separate boundaries. The sandbox does not establish provider deduplication guarantees, production role approval, USB trust or operator UAT. Preserve the ERP off switch. Review queued and uncertain work with workers stopped before rollback. Do not downgrade published templates relying on computed routing.

The CI workflow runs the ERP and template suites, converted PDF checks, integration UI coverage, authorization matrix, build, installation and storage checks. A failed gate keeps this package open.
