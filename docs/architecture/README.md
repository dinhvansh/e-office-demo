# Architecture index

- [System overview](system-overview.md) — components, topology, flows and boundaries
- [Workflow Runtime V2](workflow-runtime-v2.md) — templates, snapshots, tasks, policy and compatibility
- [Signing flow](signing-flow.md) — internal, USB Token, external, Agent/DSS and failure handling
- [External USB Token signing plan](external-usb-token-signing-plan.md) — workflow-mandated USB signing for external participants
- [Database model](database-model.md) — domain model table and migration risk
- [Full current database model](database/CURRENT_DATABASE_MODEL.md) — 43-table field, key, relation and constraint catalog with editable ERD
- [Test strategy](test-strategy.md) — suites and change-to-gate matrix
- [Migration policy](migration-policy.md) — safe schema/data evolution

Generated, source-derived inventories:

- [File tree](../generated/file-tree.md)
- [Frontend routes](../generated/frontend-routes.md)
- [Backend modules](../generated/backend-modules.md)
- [Prisma models](../generated/prisma-models.md)
- [Test inventory](../generated/test-inventory.md)
- [Docker services](../generated/docker-services.md)

Regenerate with `npm run docs:codebase-map`. Generated files contain no timestamps, environment values or machine-local paths.
