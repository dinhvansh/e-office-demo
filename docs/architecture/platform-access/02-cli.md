# CLI design — eoffice (proposed commands, not runnable yet)
Audience: IT administrator, developer, authorized automation. Cross-platform Windows/macOS/Linux; candidate Node 24 TypeScript binary via npm or packaged executable, decide in implementation. CLI calls SDK only, no direct database access. Stable machine JSON output; logs/progress stderr, data stdout; no secret output. Use --profile and explicit environment; never silently fall back to production.
 
| Command | Stage | Behavior |
|---|---|---|
| eoffice auth login | A3 | Browser PKCE; device code only if supported |
| eoffice auth logout | A3 | Remove local credential; revoke session where supported |
| eoffice whoami --json | A3 | Current authorized user/workspace summary |
| eoffice capabilities list --json | A3 | Allowed capabilities with feature state |
| eoffice requests types --json | A3 | Allowed published request types |
| eoffice requests create-draft --type-id 7 | A6 | Explicit draft write only after idempotency gate |
| eoffice apps export --id 12 | Future | Scoped versioned metadata export; no secret or business data by default |
| eoffice apps validate ./app.json | Future | Real deterministic schema/compiler validation, no publish |
| eoffice apps plan ./app.json | Future | Server-backed diff/no side effects |
| eoffice apps apply --draft ./app.json | Future | Authorized versioned draft only; not publish |
 
Proposed profile config: API origin, non-secret profile name, expected workspace identity. Secret store holds credential separately. Use HTTPS and explicit trusted origin; local sandbox exception only loopback. Credential never in command example. Verify tenant returned by whoami before writes; no arbitrary --tenant override.
Exit codes proposed: 0 success; 2 invalid input; 3 unauthenticated; 4 forbidden; 5 conflict; 6 network/temporary; 1 other. Map backend codes, preserve correlation ID. --json stable envelope; noninteractive mode fails closed for required confirmation. No --force to bypass Core. Installation signing/checksum, version compatibility and shell completion evaluated later.
