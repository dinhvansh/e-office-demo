# 16 — Threat model, verification and release evidence plan
Status: planning, no pentest/certification performed. Current findings in Authorization V2 and frontend-v2/03. Threat model extends them to new platform; no claim of exhaustive risk coverage.
 
## Assets and boundaries
Identity/session/credentials; tenant metadata/business records and private fields; workflow task/authority snapshots; signed PDF/hash/certificates; connector endpoints and secret bindings; AI prompts/results/retrieval index; backups and audit. Trust boundaries: browser/API, tenant/env, public invitation, Agent loopback/DSS, converter sandbox/object store, ERP/identity/sign provider, AI provider, CLI/MCP transport, worker/DB and operator/support.
| Threat | Required prevention | Verification/evidence |
|---|---|---|
| Tenant/object authorization bypass | Composite context keys and policy before query/field projection | Two-tenant HTTP/DB/storage/export/worker tests; no existence leakage |
| Role escalation / stale grant | Grant ceiling, separation, version and per-call checks | Concurrent revoke, self-grant, last owner, stale review tests |
| Session/token theft or replay | Secure transport/storage, rotation, expiry, scopes, redaction | Replay, revoked token, audience, browser session tests |
| Connector credential/egress misuse | Tenant secret IDs, approved destinations, no arbitrary URL/env | Denied reference/destination and safe redirect tests; no external leak |
| Malicious document/template | Type/size/ZIP validation, isolation, malware policy, no network | Controlled malformed fixtures and sandbox timeout/resource tests |
| Signature substitution / stale artifact | Task/field/session/source revision/hash binding, local PIN | Wrong actor/task/field/hash; hardware acceptance, timestamp/trust verification |
| Outbox duplicate or lost intent | Atomic persistence, lease/fence, bounded retry/reconcile | Crash/restart, long job, duplicate and unknown commit tests |
| AI injection and data exfiltration | Scope before retrieval/provider, strict draft ops, no secrets/tools beyond grants | Adversarial eval, hidden field, revoked knowledge, stale proposal and quota tests |
| Bulk export/report leakage | Authorized rows/fields before paging/aggregation, short-lived result | Mixed scope, filtered counts, signed URL expiry tests |
| Insider/operator access | Separate platform and tenant roles, ticket-bound emergency, audit | Privilege boundary and break-glass review |
| Supply chain / packaging | Pin dependency/tooling, SCA/SAST/secret/image scan, SBOM | Exact SHA scan report, triage, allowlisted runtime packaging |
| Recovery / backup leak | Encrypt, restrict, test restore, revoke replay protection | Isolated restore and incident drill; no production destructive test |
 
## Test suites and exit
T0 static contracts/metadata and planning gate; T1 unit/compile; T2 PostgreSQL service + migration; T3 HTTP negative auth & concurrency; T4 browser mock; T5 authenticated browser real sandbox/role/responsive; T6 Agent/DSS hardware/provider; T7 connector sandbox/reconciliation; T8 AI evaluation; T9 load/fault/DR; T10 independent security review/pentest and remediation; T11 customer UAT. Owner assigns each feature to relevant suites; not every low-risk change needs every suite, but release gate requires complete applicable evidence.
Each result: exact SHA, environment/version, test ID, command, fixture, expected/actual, PASS/FAIL/NOT RUN, artifact link, issue and reviewer. No fabricated screenshots/metrics. Penetration tests require authorization, isolated scope and qualified tester; do not probe real third-party systems. No critical unresolved relevant security blocker; no public SaaS/MCP until accepted. 
## Incident response plan
Detection -> triage -> isolate affected tenant/connector/channel -> preserve evidence -> rotate/revoke -> restore verified state -> review notification obligations with qualified owner -> remediation and postmortem. Assign severity, owner, contact, escalation and timeline before launch. Backup/restore RPO/RTO set and measured with pilot. 
