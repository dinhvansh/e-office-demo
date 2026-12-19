# Wave 8 · EX14 local interoperability and EX15 offline review

IN_PROGRESS. Baseline eebdf291866422d74b3c346e9d1d772382bb80fe on wave7-ai-center, origin/main 90b0b48be330e0b92c24e7cdb406362772797c66. Uncommitted EX13 changes include one additional literal route. EX01 inventory, EX04 Core guards and EX11 manifest compiler remain authoritative. DEC-07 and remote or write activation remain pending.

## Impact map before implementation

M8.01–03 use scripts/check-route-inventory.mjs, the disabled capability registry and OpenAPI seed. Check literal method, mount, permission, effect, scope and explicit channel names. Generate a local OpenAPI inventory with unique operation IDs. Uncharacterized routes are inventory only. Node and TypeScript use the existing backend lockfile.

M8.04–05 and M8.07 use an isolated SDK and injected test principals under backend/tools/access. Only the local test harness can bind loopback HTTP to ephemeral synthetic sessions. No credential input, server listener, automatic login, deployment dependency or new REST endpoint in shipped builds. Use a fixed sandbox profile and explicit CLI commands. No user identity tool in MCP. Recheck actor, tenant, expiration, audience, revocation, exact channel, scopes and feature state on every read. Only bounded fields leave the SDK. Audit identifiers, channel, decision, timing and correlation without payloads.

| Core operation | Controller and response projection | Access |
| --- | --- | --- |
| GET /auth/me | auth.controller.me, user.id and tenant.id | Authenticated actor, CLI only |
| GET /dynamic-form-capabilities | dynamicFormCapabilities.routes, four boolean flags | Authenticated actor |
| GET /form-instances/available-document-types | dynamicFormsAdmin.controller.availableFormDocumentTypes, id, code, name, creation_mode, release_version | Tenant feature and documents:create, published types only |

M8.06 and M8.11 exercise offline synthetic metadata with the existing compiler and stable-key diff. No filesystem input through MCP. M8.08 and M8.10 require separate remote and mutation gates. M8.09 stays limited to existing resource guards until its operation contract is reviewed. No UI, migration, workflow, signing, file storage, outbox or production permission change. Rollback removes test tooling and CI checks.

Test drift, duplicate and unknown names, unauthorized tools, wrong workspace, changed grants, oversized or malformed results, safe error codes, protocol state, real HTTP against disposable PostgreSQL and side-effect-free metadata comparisons. Require separate release evidence for any activation.

### Resource characterization before M8.09

Exercise GET /approvals/my-tasks?page=N&limit=20 through approvals.controller.getMyCombinedTasks and GET /documents/{id} via documents.controller.getById. Test-only SDK reduces the authenticated user's tasks to type, task and document IDs, status and pagination. Document output is restricted to id, status and version after documents:read and document ACL. No CLI or MCP registration. The sandbox never receives a document URL, path, signer data or content. Test wrong tenant, missing scope, ID mismatch and pagination bounds.

### EX15 restricted draft rehearsal

M8.10 uses the existing makeDraft and resolveCandidate functions on a synthetic TEST state only. Bind human confirmation to actor, app, version, candidate digest and expiration. A replay with the same operation and payload returns the original receipt. Refuse changed payloads, stale state, wrong environment, unbound dependencies and lost edit access. There is no write transport or registry enablement. In-memory receipts are test evidence only. Durable transactional idempotency and a reviewed server intent are required before exposing a write.

### M8.04 and M8.08 test boundaries

Exercise S256 proof generation and state binding without contacting an issuer. A browser callback must match the exact registered redirect and state, with single use and bounded lifetime. Service principals cannot be substituted for users. A Request-to-Response test harness uses a reserved .invalid hostname, checks the exact HTTPS target and browser origin, and accepts an independently verified per-request binding. No HTTP listener, credential minting, bearer passthrough, provider selection or public endpoint. Remote deployment still requires DEC-07, grant persistence, OAuth metadata, interoperability and security review.
