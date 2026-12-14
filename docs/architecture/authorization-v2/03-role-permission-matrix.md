# 03 — Roles, capabilities and scope catalog
Target role templates, not automatic grants or existing roles. A role can be bound to tenant, explicit department subtree, application/environment or individual record as supported. Multiple role bindings must not combine capability from one app with data scope of another. Same principal may hold multiple compatible roles; sensitive maker/checker conflicts checked separately.

| Role profile | Allowed by default within binding | Explicit exclusions |
|---|---|---|
| Platform operator | provisioning, infrastructure health, license service | tenant records, signing, tenant secrets |
| Tenant owner | tenant administration, designated admin assignment | implicit content, self-grant beyond ceiling |
| Security admin | roles, policies, review/revoke access, security audit | content, approve/sign, unrestricted self-grant |
| Organization admin | users/departments/positions, approved membership management | role policy editing, private content |
| App owner | app metadata, assign bounded builder roles, app lifecycle | blanket record read, self-publish when separation required |
| App builder | draft form/data/workflow/template configuration, validate | publish, production business data by default, connector secrets |
| Release reviewer | review diff, test evidence | edit approved candidate, unilateral production publish if checker required |
| Publisher | publish reviewed exact immutable candidate | business approvals, arbitrary role/secret changes |
| Requester | create allowed type, own draft/edit/submit, own permitted records | approve own request by default, other records, signed edit |
| Department lead | scoped team overview if granted | blanket subordinate private data, unassigned approval |
| Assigned approver/reviewer | current task read/approve/reject/request-info per task type | other tasks, modify original inputs, sign unless separately assigned |
| Assigned signer | current sign task, authorized fields and artifact | other signer fields, substitute identity, approve by role alone |
| Document custodian | scoped library/retention/versions, authorized archive | immutable signed overwrite, unlimited purge |
| Finance reviewer | scoped accounting fields/records and assigned review tasks | HR/Legal records or approval outside assignment |
| Legal reviewer | scoped contracts/clauses and assigned review | Finance/HR data by default, sign without assignment |
| Auditor | scoped read-only audit/evidence; export separate | all mutations and secret read |
| Integration admin | approved connection metadata/mapping and controlled test | read raw secrets, arbitrary URLs, business record approval |
| Secret custodian | create/rotate/revoke scoped secret binding, masked status | mapping/publish by default, plaintext retrieval |
| Integration operator | scoped run/retry/reconcile and redacted logs | secret management, mapping edits, arbitrary replays |
| AI operator | approved model config/quotas and evaluation | raw tenant content without grant, automatic approval/sign |
| External collaborator | invitation-bound record/version and allowed comment/review | tenant directory/list/search, other documents |
| External signer | invitation-bound sign/decline and permitted view | other fields/records, generic tenant access |
| Service account | explicitly assigned operation scopes/resources | user impersonation, human sign/approve, default admin |
 
## Capability namespace (target; map existing keys rather than rename blindly)
| Domain | Proposed action granularity |
|---|---|
| identity/org | user:list/read/invite/update/disable, membership:assign/revoke, department:manage, group:manage |
| access | role:read/create/update/delete, permission:grant/revoke, policy:simulate/review/activate, access:review, emergency:request/approve/use |
| applications | app:list/read/create/update_draft/clone/archive, app:grant, release:validate/review/publish/retire |
| dynamic data | entity:read/manage_schema, record:list/read/create/update/delete/restore, field:read/write, record:export/import/bulk |
| form/workflow | form:design/validate/preview, flow:design/validate/simulate, task:read/claim/approve/reject/request_info/delegate/reassign/cancel (only supported actions enabled) |
| documents | document:metadata_read/view/download/create/edit/share/revoke_share/archive/restore/purge/export, attachment:add/view/download/withdraw, version:create/read |
| signing | sign_request:prepare/submit/cancel, sign_task:execute/decline, signature:verify, certificate:metadata_read |
| contracts | contract:read/draft/review/negotiate/publish/archive, clause:manage, obligation:assign/update |
| integrations | connection:read/create/update/test, credential:bind/rotate/revoke, mapping:edit/review/publish, sync:run/retry/reconcile |
| AI | ai:use/model_config/quota_manage, ai_tool:invoke, ai_draft:generate/review, knowledge:ingest/query |
| reporting | report:design/read/run/export/share, dashboard:read/publish |
| developer | api_client:manage, token:issue/revoke, capability:discover, cli/mcp:connect (not sufficient for resource access) |
| operations | audit:read/export, settings:read/update, billing:read/manage, backup:manage/restore, tenant:provision |
 
## Scope definitions
SELF/OWN = verified owner or creator relation, not request parameter; ASSIGNED = active task or explicit assignment; DEPARTMENT = exact bound department; SUBTREE = approved organizational tree relation; APPLICATION = exact app and environment; RECORD = explicit resource ACL; TENANT = explicitly granted tenant-wide operation; EXTERNAL = invitation and allowed record/action/expiry. For app/record access, tenant boundary always required. No wildcard ALL_TENANTS in business roles.
 
## Grant ceiling
Role editor cannot grant a permission/scope exceeding actor's delegated grant authority, cannot edit protected roles or own privilege to escalate. Grant authority separate from use authority; grant only approved catalog IDs; no self-approval for privileged grant. Validate tenant on role, user, group, department, app and parent relations; audit before/after and expiry. Last-owner recovery with controlled process, not bypass. Revoke active sessions/scopes as policy requires.
