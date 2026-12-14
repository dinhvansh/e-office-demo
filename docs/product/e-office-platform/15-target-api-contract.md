# 15 — Target application API contract (candidate)
Status: PROPOSED / NOT IMPLEMENTED. Existing /api/v1 remains authoritative. Use a new version or additive namespace after API ADR; proposed /api/v2 below is not a live route. Shared SDK/CLI/MCP may call only individually accepted operations. No automatic endpoint exposure.
 
## Common contract
Bearer actor verified server-side; tenant never trusted from body. app/env IDs resolved within membership and scoped policy. JSON writes strict schema; unknown fields rejected. Server-owned computed/system/state rejected. Response proposed {success,data,request_id}; error {success:false,error:{code,message,field_issues?},request_id}; distinguish 401, 403/404 safe resource denial, 409 stale/conflict, 422 validation, 429 limit, 503 unavailable. Do not change existing v1 envelope. Field issues redact inaccessible names/values. Pagination cursor opaque signed/validated or server-managed, bounded limit and stable sort tie-breaker; bind to filter/context, no total count leakage. Writes requiring idempotency bind key to tenant/principal/operation/body digest; only same digest returns prior outcome. If ambiguous network result, inspect by safe operation status; never blind retry. 
## Candidate operations
| Operation ID | Method / path (under /api/v2) | Input / success minimum | Required target capability and scope |
|---|---|---|---|
| apps.list | GET /apps | cursor, limit -> allowed app summaries | app:list; tenant/app visibility |
| apps.create | POST /apps | code,name -> app ID/version | app:create; tenant, idempotency |
| apps.get | GET /apps/{appId} | app summary + permitted environments | app:read; app scope |
| drafts.create | POST /apps/{appId}/envs/{env}/drafts | optional base release -> draft ID/lock_version | app:update_draft; env |
| drafts.update | PUT /drafts/{draftId} | expected_lock_version, metadata -> version/digest | app:update_draft; strict schema |
| drafts.validate | POST /drafts/{draftId}/validate | expected_lock_version -> issues/digest | release:validate; side-effect-free business data |
| drafts.simulate | POST /drafts/{draftId}/simulate | synthetic input/role -> projection/route/issues | release:validate; no live impersonation |
| releases.review | POST /drafts/{draftId}/reviews | expected version,digest,decision -> review ref | release:review; separation of duties |
| releases.publish | POST /drafts/{draftId}/publish | expected version,digest,idempotency -> release ref | release:publish; production explicit, reviewed candidate |
| releases.list | GET /apps/{appId}/envs/{env}/releases | cursor -> immutable versions | app:read; env |
| packages.export | GET /releases/{releaseId}/package | metadata package, no record/secret | app:read + export capability |
| packages.import | POST /apps/{appId}/envs/{env}/imports | package, idempotency -> draft/issues | app:update_draft; remap deps, no inherited grants |
| records.list | GET /apps/{appId}/envs/{env}/entities/{entity}/records | bounded filters/cursor -> projected rows | record:list; row/field policy before paging |
| records.create | POST same records path | user_input, idempotency -> record/version | record:create; current release |
| records.get | GET /records/{recordId} | authorized projection and allowed_actions hints | record:read; parent/field scope |
| records.update | PATCH /records/{recordId} | expected_row_version,user_input -> record/version | record:update; state and field write mask |
| records.archive | POST /records/{recordId}/archive | expected version,idempotency -> status | record:archive; retention/state |
| records.submit | POST /records/{recordId}/submit | expected version,idempotency -> process ref | task/start capability + record scope; adapter ADR BLOCKED |
| exports.create | POST /entities/{entityId}/exports | authorized selection, fields, format -> job | record:export; row/field, quota, async |
| exports.status | GET /exports/{jobId} | scoped job state, authorized short-lived link | record:export; recheck current grants |
| access.evaluate | POST /access/evaluate | subject/resource/action/draft policy -> safe decision | policy:simulate; delegated admin scope, no writes |
| ai.draft.generate | POST /drafts/{draftId}/ai-jobs | brief, expected version, context refs -> job | ai_draft:generate; budget, metadata scope |
| ai.job.get | GET /ai-jobs/{jobId} | status, proposal/issues and provenance | ai:use; owning draft and ACL |
| ai.proposal.apply | POST /ai-jobs/{jobId}/apply | approved op IDs, expected version -> draft | app:update_draft; compiler, no publish |
 
## Proposed payload example
```json
{"expected_lock_version":3,"metadata":{"schemaVersion":"0.1-draft","code":"PAYMENT_REQUEST","name":"Synthetic payment","entities":[],"forms":[],"policyRef":"sandbox.policy"}}
```
Illustrates envelope only; empty entities fails metadata seed schema. Full schema is linked in 07. Example does not imply a live route or valid application.
## Acceptance matrix
Contract test per operation: valid/invalid input, missing credential, wrong tenant/env, wrong scope, state conflict, field masking, error/redaction, concurrent operation/retry; mutation audit and no unauthorized side effect; SDK/CLI/MCP contract parity only where exposed. Record response projection and query scope explicitly; no universal admin bypass. Implement v2 API only after DB/ADR and scoped access acceptance. Full OpenAPI (input/output/error examples) and actual existing 286-route controller/service audit remain open.
