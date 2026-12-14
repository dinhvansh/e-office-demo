# E-Office repository guide

## System map

- `frontend/`: Next.js App Router dashboard, public signing pages and browser E2E tests. It calls the versioned backend API; it does not own workflow or signing truth.
- `backend/`: Express/TypeScript API, Prisma persistence, Runtime V2 orchestration, signing commands, storage adapters and the outbox worker.
- `agent/`: Windows desktop USB Token agent. Its loopback API, local certificate selection and DSS bridge support hardware signing; PIN/private-key operations stay local.
- `backend/dss-validator/` and `agent/dss-bridge/`: Java DSS boundaries for PAdES validation/enrichment and agent-side bridge operations.
- PostgreSQL: durable source for tenants, documents, workflow templates/snapshots/tasks, signing state, versions, audit and outbox.
- Redis: cache/rate-limit/runtime infrastructure; never the durable business source of truth.
- Outbox: transactionally records durable work; the separate worker performs artifact generation, notification, email and webhook/network delivery with retry.

## Sources of truth

| Domain | Source of truth |
| --- | --- |
| Database shape and constraints | `backend/prisma/schema.prisma` plus ordered, applied migrations |
| Workflow definition | `workflows`, `workflow_steps`, `workflow_step_assignments` |
| Running orchestration | Runtime V2 instance, instance-step, participant and task rows |
| Actor/action eligibility | Active tenant-scoped runtime task and its snapshotted participant |
| Documents and artifacts | Document/version rows plus immutable storage object and verified hash metadata |
| Signing | Task-bound sign request, signer/field/session rows; Runtime V2 decides overall completion |
| External delivery | `outbox_events`; delivery status is worker state, not workflow truth |
| UI behavior | Current frontend route/component source, `docs/ux/e-office-ui-design-system.md`, and Playwright/browser evidence |

## Change rules

- Git: inspect branch, HEAD, working tree, `origin/main` and divergence before work. Preserve unrelated changes. Do not rewrite shared history, commit, or push without explicit authorization. Keep each phase scoped; hooks require a separate phase.
- Migrations: never edit an applied migration. Prefer additive changes, backfill and validate before constraints, include tenant-aware keys, and rehearse on a production-like PostgreSQL copy. See `docs/architecture/migration-policy.md`.
- Tenant isolation: derive tenant from authenticated context; every business query/update must include `tenant_id` directly or through a demonstrably tenant-scoped relation. IDs alone are insufficient. Cross-tenant foreign-key paths must be impossible or validated before write.
- Transactions/outbox: persist business state, audit and deduplicated outbox intent atomically. Do not perform email, webhook, DSS/TSA or other network calls inside a database transaction. Consumers must be retry-safe and idempotent.
- Quality gates: run the narrow unit/contract tests first, PostgreSQL integration tests for persistence/runtime changes, frontend lint/typecheck and relevant Playwright specs for UI changes, Agent/DSS tests for their boundaries, and Docker/install gates for packaging or topology changes.
- UI fidelity: every frontend change must read and follow `frontend/AGENTS.md` plus `docs/ux/e-office-ui-design-system.md`. Reuse the current shell/primitives and verified patterns; new visual language or dependencies require explicit user approval.
- Runtime V2 uses ordered blocks: blocks run sequentially, steps in one block run in parallel, and block/participant completion policies support `ALL`, `ANY` and `MINIMUM_N`. Supported step types are approval, internal electronic sign, USB Token sign and external sign. Free-form graphs, conditional routing, delegation/escalation and runtime reassignment are deferred.
- Before a large feature change, create an impact map covering API/UI, template and runtime state, tenant keys, transaction/outbox boundaries, storage/artifact effects, migrations/compatibility and required tests.

These rules describe current source. Re-verify implementation and generated maps before relying on them after a change.

## Platform access foundation
- New business features must document stable API contracts and operation semantics so Web, CLI and MCP can reuse Core. Read [platform access rules](docs/architecture/platform-access/01-access-rules.md) before implementing any non-browser adapter.
- CLI/MCP are explicit allowlisted adapters, not alternative authorization or database paths. Registry at docs/architecture/platform-access/capabilities.v1.json is design-only and disabled by default. No public exposure, new runtime credentials or privileged writes until separate security acceptance.

## Authorization V2 design and acceptance
- Read [Authorization V2](docs/architecture/authorization-v2/README.md) and its policy, role/scope, module coverage and verification contracts for every feature touching access. Document principal, action, tenant/resource scope, fields/state, channel, audit and negative tests. Existing runtime policy is unchanged until explicit migration PR approval. Never grant admin or bypass task checks to fix UI. No new feature exposure with unknown access policy.

## Product preparation gate
- Before M5/M6/M7/M8 work, read docs/product/e-office-platform/06-application-data-engine.md, 07-metadata-contract.md, 08-ai-engine.md and relevant Authorization V2/platform-access contracts. These are draft designs; do not create schema/API changes without approved ADR and phase scope. Use feature-register.v1.json for stable IDs, not proof of completion. See 13-preparation-exit.md for blockers.

## Execution flow
- For each implementation task read [execution handbook](docs/product/e-office-platform/execution/README.md), resolve feature ID and work package dependencies, and complete an execution record. No implied approval to merge/deploy or activate privileged features. Failed/missing gates remain BLOCKED, not accepted; exact SHA evidence required.

## Hybrid workspace UI
- Follow the [hybrid UI contract](docs/ux/e-office-ui-design-system.md#hybrid-v2) for scoped V2 work. Preserve module colors, shared tabs and headers. Verify the running Next.js route across all seven viewports. Prototype evidence alone cannot close a product UI gate.
