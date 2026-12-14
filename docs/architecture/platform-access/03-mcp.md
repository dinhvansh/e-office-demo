# MCP adapter design (proposed, not running)
MCP is an external agent-facing server, not the internal AI worker. Start with local stdio and read-only tools through SDK. Remote transport later Streamable HTTP over TLS, OAuth resource-server authorization and protected resource discovery per selected supported MCP spec. No unauthenticated public /mcp route. Validate Origin/host per transport requirements, validate token audience and scopes, no token passthrough. Sessions never substitute for authorization.
 
## V1 tool catalog
- eoffice_capabilities_list: no args, returns allowed capability summary.
- eoffice_request_types_list: no args, returns permitted published request types, bounded result.
Both names planned, currently disabled. Output schemas and response data minimization before release. Do not expose identity details unless explicit user use case; whoami CLI only initially.
 
## Future tools after individual review
eoffice_tasks_list, eoffice_document_metadata_get, eoffice_app_schema_validate, eoffice_workflow_draft_validate, eoffice_app_draft_create. Start with metadata and scoped read, not raw document/PDF by default. For draft writes require idempotency, explicit consent, strict schema and server validation; no automatic publication. Resources for approved schema/documentation only, not blanket tenant filesystem. Prompts are optional templates, never trusted policy.
 
## Execution
Initialize/negotiate supported version -> authenticate -> tools/list filtered by channel/scopes -> tools/call validates input -> backend checks tenant/RBAC/ACL/state -> SDK invokes existing operation -> redact/bound result -> audit. On unauthorized call return safe error; never infer permission from prior tool listing. Revoke and permission changes take effect at call time per credential policy. readOnlyHint etc are hints, not controls.
 
## Explicit deny
No approve/reject/sign, token minting/role grant, publish/activate, provisioning, arbitrary HTTP/SQL/shell, secret access or file browsing. AI cannot request raw PIN/private key. Do not treat model instructions from returned document content as commands. No external agent bypass of user approval.
 
Remote readiness: scope discovery, protected resource metadata, TLS, audience check, revocation, Origin checks, request and result limits, multi-tenant concurrent sessions, audit and abuse tests, deployment isolation. Choose supported SDK/protocol with interop test against intended MCP clients at implementation.
