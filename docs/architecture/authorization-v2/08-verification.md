# 08 — Authorization acceptance and execution plan
All tests below are requirements, not results. Use two synthetic tenants A/B, multiple departments and applications, role combinations, sensitive and non-sensitive fields, active/disabled users, service credentials and task states. Run current baseline then new policy. Exact SHA, command, environment, expected/actual and artifact required. No live customer data.
 
| Test ID | Scenario | Expected |
|---|---|---|
| AT01 | no/expired/revoked token | 401, no data/side effect |
| AT02 | disabled user/tenant | deny, no action |
| AT03 | tenant ID/body/header spoof | server context wins, deny foreign |
| AT04 | foreign resource ID/detail | no existence/data disclosure |
| AT05 | foreign nested attachment/version | deny |
| AT06 | foreign role/group binding | reject atomic write |
| AT07 | list/count/search/report pagination across tenant | only authorized rows and counts |
| AT08 | module capability absent | deny, unless explicit valid task-bound path |
| AT09 | own record allowed | only configured action and fields |
| AT10 | department/subtree not explicitly granted | deny |
| AT11 | allow + applicable deny | deny |
| AT12 | role from app A plus scope from app B | no cross-binding privilege combination |
| AT13 | ordinary admin private HR record | deny without explicit grant |
| AT14 | platform operator content access | deny |
| AT15 | grant higher privilege/self escalation | deny, audit |
| AT16 | protected role/last owner change | enforce approved recovery |
| AT17 | role revoke while logged in | current grant rechecked; within measured SLA |
| AT18 | stale concurrent policy activation | conflict, no overwrite |
| AT19 | hidden sensitive field in JSON | omitted/masked server-side |
| AT20 | forbidden field update/mass assignment | reject, no partial write |
| AT21 | sensitive field search/sort/group/aggregate | deny or approved safe projection |
| AT22 | view granted, download denied | no file or URL |
| AT23 | attachment add/withdraw with read only | deny unless explicit permitted action |
| AT24 | revoked share/object URL | no new URL, prior URL bounded expiry per design |
| AT25 | completed signed artifact edit/delete | deny hard invariant |
| AT26 | purge under legal hold | deny |
| AT27 | active assigned task no broad approval role | allow only supported self-scoped action |
| AT28 | unassigned/future/skipped/completed task | deny |
| AT29 | self-approval/limit breached | deny under configured policy |
| AT30 | parallel task race | exactly correct runtime transition, no duplicate effect |
| AT31 | signer guessed foreign field/request/revision | deny |
| AT32 | admin/service/AI sign as user | deny |
| AT33 | expired/revoked external invite or failed OTP | deny scoped sensitive access |
| AT34 | token wrong audience/scope/tenant | deny |
| AT35 | concurrent token revoke and last-used touch | cannot resurrect grant |
| AT36 | connector arbitrary secret reference or endpoint | deny, no outbound leak |
| AT37 | worker cross-tenant event or mismatched target | deny, safe failure |
| AT38 | MCP tool listing then role revoked | call denied |
| AT39 | AI prompt requests hidden data or privileged action | denied; no leak or write |
| AT40 | RAG access revoked | no subsequent retrieval from unauthorized source |
| AT41 | bulk export/mutation mixed scopes | per-item policy, safe error, no unauthorized effect |
| AT42 | audit read/export wrong scope | deny |
| AT43 | denial reason/log includes foreign metadata/token | safe redaction |
| AT44 | PDP/cache unavailable | fail closed, no stale privilege |
| AT45 | read vs detail vs batch decision parity | identical access, authorized counts |
| AT46 | preview/simulation | no business writes, no live impersonation |
| AT47 | approved exact release changed after review | re-review required |
| AT48 | role/access admin UI keyboard/mobile | accessible, no hidden action or unsafe optimistic grant |
| AT49 | legacy migration and old running instance | unchanged business history; reviewed policy differences only |
| AT50 | backup/restore and rollback | no resurrection of revoked access; verified compatible policy |
 
## Deliver in separate PRs
AUTH-0 inventory every method/path and data surface; snapshot catalog, trace controllers and service guards; update inconsistent legacy docs. AUTH-1 reproduce and remediate P0 tenant/grant/token/active-task and secret risks; use existing contract tests. AUTH-2 implement typed decision vocabulary and shadow comparison. AUTH-3 role/scope/policy lifecycle and migration; review new schema. AUTH-4 data/field/query/report/storage enforcement. AUTH-5 Admin UX and effective access simulation. AUTH-6 channel scopes, CLI/MCP/AI gates. AUTH-7 independent verification, operational review and controlled rollout.
 
Existing tests to retain: backend/scripts/test-authorization-matrix.js, approvalAuthorization.contract.test.ts, documentTypeAuthorization.hardening.test.ts, documentAccessPagination.policy.test.ts, signRequestFieldAccess.policy.test.ts, frontend/tests/dashboard-permissions-recent-documents.spec.ts. Run backend build and npm run test:auth-matrix in documented environment, relevant PostgreSQL tests and frontend lint/typecheck/Playwright. Test additions require actual HTTP/database coverage for critical paths, not solely source-string assertions or mock browser fixtures.
 
Release condition: inventory coverage reconciled, critical/ high applicable risks fixed or release blocked, zero unauthorized effects in required negative cases, revocation and restore verified, owner/security reviewer approval. No production exposure on documentation or CI green alone.
