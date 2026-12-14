# 18 — Decision and blocker log
Design proposals are explicit, not silently accepted. Resolve before affected phase.
| ID | Decision candidate | Required approval/evidence |
|---|---|---|
| DEC-01 | Feature-first Next.js refactor, preserve API/routes | M0 pilot exact SHA green + code review |
| DEC-02 | New workspace/studio/admin shell | high-fidelity owner approval + live task baseline |
| DEC-03 | PostgreSQL metadata/JSONB + typed projections | schema ADR + benchmark + migration rehearsal |
| DEC-04 | Generic record workflow adapter | Runtime V2 compatibility ADR and tests |
| DEC-05 | Separate legal entity/authority scopes | customer BA rules, authorization review |
| DEC-06 | RBAC/ACL/ABAC/ReBAC/field scope hybrid | grant matrix and shadow decision parity |
| DEC-07 | Scoped service accounts and OAuth | credential lifecycle/tenant/revocation tests |
| DEC-08 | AI provider and retention | model policy, security, legal and eval |
| DEC-09 | Online editor/provider | license, sandbox, version/ACL compatibility |
| DEC-10 | Remote signing/eKYC/CeCA partners | qualified provider/contract and legal review |
| DEC-11 | Self-host/private/SaaS support | deployment packaging and measured cost |
| DEC-12 | Advanced runtime graph | demand and state-machine ADR; not implicit in V2 |
| DEC-13 | Analytics/IOC integration | demand and external data platform assessment; do not duplicate ETL |
| DEC-14 | Commercial pricing, SLA, RPO/RTO | measured workload and customer agreement |
 
External blockers: no authenticated Kyta trial, no live E-Office browser/real user UAT in connector-only session, no sanitized DB or hardware environment, no qualified legal/security acceptance, no pilot interviews or cost measurements. Record owner/status/evidence for each before release. These cannot be closed by documentation alone.
