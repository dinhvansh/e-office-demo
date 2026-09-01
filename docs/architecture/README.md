# Architecture index

- [System overview](system-overview.md) — components, topology, flows and boundaries
- [Workflow Runtime V2](workflow-runtime-v2.md) — templates, snapshots, tasks, policy and compatibility
- [Signing flow](signing-flow.md) — internal, USB Token, external, Agent/DSS and failure handling
- [External USB Token signing plan](external-usb-token-signing-plan.md) — workflow-mandated USB signing for external participants
- [Database model](database-model.md) — domain model table and migration risk
- [Full current database model](database/CURRENT_DATABASE_MODEL.md) — 43-table field, key, relation and constraint catalog with editable ERD
- [Test strategy](test-strategy.md) — suites and change-to-gate matrix
- [Migration policy](migration-policy.md) — safe schema/data evolution

- [Dynamic Form + DOCX Phase 0 impact map](dynamic-form-phase-0-impact-map.md) - implementation gate, transaction seams, state/idempotency and rollout path
- [Dynamic Form Phase 1A checkpoint](dynamic-form-phase-1a-checkpoint.md) - additive foundation, verification and next gate
- [Dynamic Form Phases 2–4 backend checkpoint](dynamic-form-phases-2-4-checkpoint.md) - DOCX generation, atomic materialization, Form Workflow Plan and ERP foundation
- [Dynamic Form current status and handoff](dynamic-form-current-status.md) - incomplete snapshot, delivered scope, remaining checkpoints and resume guide

Generated, source-derived inventories:

- [File tree](../generated/file-tree.md)
- [Frontend routes](../generated/frontend-routes.md)
- [Backend modules](../generated/backend-modules.md)
- [Prisma models](../generated/prisma-models.md)
- [Test inventory](../generated/test-inventory.md)
- [Docker services](../generated/docker-services.md)

Regenerate with `npm run docs:codebase-map`. Generated files contain no timestamps, environment values or machine-local paths.
