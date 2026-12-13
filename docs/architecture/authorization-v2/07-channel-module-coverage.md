# 07 — Cross-channel and product coverage
Each feature PR must fill its authorization contract: feature ID; actor/principal; operation/action; resource and parent tenant; scope; conditions/state; allowed fields; channel; audit; negative tests. Default deny when unknown. This register covers product families, not proof of every endpoint. Complete route-level matrix in M1 before enforcement cutover.
 
| Product area / roadmap | Required policy boundaries |
|---|---|
| M0 engineering | no auth behavior changes hidden in refactor; source/build/fixtures only |
| M1 Identity/security | tenant membership, grant ceiling, role lifecycle, secret and audit separation |
| M2 Workspace | scoped nav, task/record counts, list/search/notifications, per-action server grant |
| M3 Docs/Sign/Workflow | type policy, view/download/share/attachment/version, task assignment/state, signature binding |
| M4 Integrations | connection vs credential vs mapping vs run/reconcile, egress, minimum fields and service account |
| M5 Application/Data | app/env, entity, row, field, schema and release, export/import |
| M6 Studio | builder draft vs reviewer vs publisher; preview synthetic; template dependency permissions |
| M7 AI | initiating actor, model policy, tool allowlist, per-call authorization, data minimization and quotas |
| M8 API/SDK/CLI/MCP | credential scopes intersect Core; explicit operation allowlist; no privileged write by default |
| M9 SaaS/ops | platform vs tenant admin, entitlement not authorization, backup access, support ticket-bound access |
| M10 CLM | contract parties, restricted clauses, negotiations, obligations, signed version, partner provider |
| M11 Smart Office/analytics/eGRC | task/project membership, calendars/rooms, knowledge ACL, attendance privacy, reports/risk evidence |
 
## Kyta gap packages K01-K20
| Gap | Authorization requirement |
|---|---|
| K01 online editor | view/edit separate; lock/version; signed immutable |
| K02 collaboration | explicit participant ACL, comments/track changes, external expiry |
| K03 views/bulk | same row/field policy on filters/counts; per-item actions |
| K04 trigger/subflow | authorized operation identity, bounded scope/parameters, no arbitrary execution |
| K05 master data | steward vs consumer vs publish, reference scopes |
| K06 bulk signing | prepare vs send vs sign; per-record/recipient verification |
| K07 lifecycle | retention/hold/archive/restore/purge separation |
| K08 trust | verify authorized artifact; key/credential custodian separation |
| K09 CeCA | authorized partner and evidence access; minimal data |
| K10 eKYC | consent/authorized provider, identity data minimization and retention |
| K11 loan | restricted financial case data, maker/checker and regulated domain approval |
| K12 attendance | own/team explicit scope, corrections, payroll export separately granted |
| K13 correspondence | classification, routing, registry/dispatch authority |
| K14 newsfeed | audience-targeted publication, moderation and read scope |
| K15 AI validation | draft rules only, deterministic compiler and reviewer |
| K16 AI recommendation | advisory, no decision authority, policy context scoped |
| K17 OCR | document ACL and extraction field permissions, review before write |
| K18 RAG/wiki | document/section ACL at retrieval and output, revocation |
| K19 IOC/data | row/field policy at source/mart/report, no unscoped aggregates or exports |
| K20 eGRC | restricted risk/control/evidence access, assessor vs approver, audit |
 
## Channels
Web: backend allowed-actions hints for UX only; no localStorage permission authority. REST: authenticate per request, operation registration, scoped credential and resource guard. CLI: explicit profile, approved origin, no token in argv, machine-readable safe errors. MCP: allowlisted tools, per-call policy, bounded inputs/results, read-only MVP; discovery never authorizes call. AI: no raw SQL/shell/secret or implicit service identity; retrieve only as verified caller, human review and deterministic validation. Worker: persisted bounded intent, service scope, tenant and idempotency checks. Search/BI/storage: enforce policy before counts, retrieval and URL issuance; revoke/expire access. External: invitation-scoped, no generic tenant identity. 
