# Platform access foundation — REST, SDK, CLI, MCP
Status: DESIGN CONTRACT / NO RUNTIME EXPOSURE. Baseline b9a64f3cf40ece295fda372b345a44c68115976b.
This is an additive platform architecture decision, not an implemented MCP server or released CLI. The existing browser and REST API remain unchanged.

## Architecture
Web -> existing REST; future CLI and MCP -> shared typed SDK -> same versioned REST/domain commands -> backend policy -> Core. An MCP adapter may use an internal typed command port only if it enforces exactly the same actor, scope, tenant, validation and audit policies; never import Prisma or bypass the API service boundary.
Proposed packages (create only when implemented): packages/contracts, packages/sdk, apps/cli, apps/mcp-server. TypeScript/Node is a candidate because the current system uses it; do not add workspace tooling or dependencies until a separate implementation PR approves compatibility with Node 24 and deployment.
REST contracts via OpenAPI 3.1 initially for ecosystem compatibility; pin exact revision/toolchain in implementation. Use JSON Schema for capability inputs/outputs and stable operationId. Start from existing route/controller/test contracts, not invented response schemas. OpenAPI is an interface description, not an authorization source.
One operation can have multiple adapters. No generic auto-exposure of every REST endpoint to MCP. No generated CLI/MCP command automatically becomes enabled.

## Machine-readable seed
[capabilities.v1.json](capabilities.v1.json) lists four source-verified REST method/path candidates, proposed scopes, input schemas and planned adapter names. All disabled, default deny. These are proposals, not existing OAuth scopes or callable tools. Output schemas, error examples, cursor semantics, data classification and contract tests must be completed before activation. A draft write is CLI-only candidate until idempotency and confirmation are accepted. No production token is used.

## Release gates
A0: inventory route/permission/DTO/feature flags; design OpenAPI + registry with drift validation. A1: service account and scoped token/OAuth security, atomic revoke, tenant tests. A2: typed SDK + mock contract test. A3: local CLI read-only; A4: local stdio MCP read-only; A5: remote Streamable HTTP with OAuth resource-server controls; A6: restricted draft writes after explicit acceptance. Publication/signing/approval/role changes excluded from MVP. Stages require independent PRs and tests.
Read [access rules](01-access-rules.md), [CLI design](02-cli.md), [MCP design](03-mcp.md), [acceptance](04-acceptance.md).
References: https://spec.openapis.org/oas/v3.1 ; https://ts.sdk.modelcontextprotocol.io/ ; https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization . Select supported MCP protocol/SDK version at implementation, not an assumed latest release.

[Authorization V2](../authorization-v2/README.md) defines shared tenant, resource, field and action policy across channels. Proposed access profile and registry entries do not grant runtime access.

## Source-derived contract seed
[API contract inventory](05-api-contract-seed.md) and [OpenAPI existing subset](openapi-existing-seed.v0.json) document 8 existing operations, with minimum response projections. Full contract validation and scoped auth remain blockers. No CLI/MCP exposure.

[Source route inventory](06-route-inventory.md) is the endpoint audit queue, not verified authorization or a complete API specification.
