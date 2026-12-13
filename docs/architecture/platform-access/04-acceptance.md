# Delivery & acceptance matrix
| Stage | Deliverable | Gates |
|---|---|---|
| A0 | Registry seed + full route inventory + OpenAPI | schema validation, route/permission drift, no runtime exposure |
| A1 | auth and policy foundation | scoped token, tenant/ACL, expiration/revoke race, issuer/audience, secret isolation, audit |
| A2 | SDK | contract fixtures, pagination, errors, no automatic mutation retry, typed input/output |
| A3 | CLI reads | Windows/Linux/macOS smoke, keychain, stdout JSON, exit codes, wrong tenant/profile |
| A4 | stdio MCP reads | initialize/list/call, JSON schema, allowlist, stderr-only logs, tool output limits |
| A5 | remote MCP | OAuth discovery, auth challenge, TLS/origin, token audience, no token passthrough, per-call authorization, cross-tenant tests |
| A6 | limited draft write | explicit confirmation/intent, idempotency and ambiguous commit recovery, backend compiler, audit, rollback |
 
Negative matrix: missing token, expired/revoked token, wrong audience, wrong tenant, unauthorized record, missing scope, disabled feature, malformed input, excessive result, unknown tool, concurrent requests, untrusted prompt/tool output, failed API, partial/unknown commit. Assert no side effects for denied calls and no secret leakage.
 
Before implementation: list existing API source/test paths, write OpenAPI input/output definitions, verify source behavior, decide exact dependency versions. Add registry schema validation and CI drift test before generating adapters. Never claim SDK or MCP/CLI works from documentation/manifest alone. All steps require isolated synthetic fixtures; production remains unchanged until explicit release.
