# 06 — REST surface inventory and audit queue
EX11 adds 20 session-only endpoints under /api/v1/applications, disabled by default. The original baseline was 7b9d90b. Wave 4 adds an authenticated, operator-bound sandbox health probe under integration_mapping:manage. Wave 3B adds two form instance reads scoped to the authenticated tenant and creator. The original scan missed 16 calls sharing lines with router declarations in integrationAdmin.routes.ts. Two static inventories cover 27 route source files and 318 literal registrations. Public sign mounted separately under /public/sign, internal provisioning under /api/v1/internal/provisioning. These are source hints, not full OpenAPI or authorization verification. No route exposure approved.

- [Part 1: identity, docs, forms and integrations](route-inventory.part1.json) — 180 registrations, 14 source files.
- [Part 2: signing, users, roles, workflows and other modules](route-inventory.part2.json) — 137 registrations, 13 source files.

## Audit per route
Verify actual mount and precedence, middleware and aliases, service/transaction guard, authenticated actor, tenant and nested object, field masking, state, mutation idempotency, request and full response schema, errors, pagination, export/file effects, audit. Check dynamic/chained registration and non-router endpoints (including health) separately. Empty permission hints do not mean public or safe; middleware may be inherited. No external adapter enabled until approved scope/credential policy and tests. Source line locations are approximate starting lines; inspect surrounding source.

## Part 2 coverage
| Source | Literal registrations |
|---|---:|
| backend/src/modules/numbering/numbering.routes.ts | 6 |
| backend/src/modules/positions/positions.routes.ts | 6 |
| backend/src/modules/provisioning/provisioning.routes.ts | 1 |
| backend/src/modules/public/publicSign.routes.ts | 7 |
| backend/src/modules/roles/roles.routes.ts | 9 |
| backend/src/modules/settings/settings.routes.ts | 9 |
| backend/src/modules/signRequests/signRequests.routes.ts | 31 |
| backend/src/modules/signRequests/usbTokenAgent.routes.ts | 6 |
| backend/src/modules/signers/signers.routes.ts | 3 |
| backend/src/modules/tenants/tenants.routes.ts | 5 |
| backend/src/modules/users/users.routes.ts | 21 |
| backend/src/modules/webhooks/webhooks.routes.ts | 12 |
| backend/src/modules/workflows/workflows.routes.ts | 18 |
