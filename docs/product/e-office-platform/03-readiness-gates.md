# 03 — Preparation and commercialization gates
## Current status
Engineering documents and pilot extraction exist in draft PR #3. No independent local checkout/build/browser acceptance in planning session. Competitor review public-only. No new feature rollout or merge authorized by this document.

| Gate | Required durable outputs | Status |
|---|---|---|
| G0 Product | ICP, competitive evidence, feature priority, three Golden Paths, interview evidence, measurable targets | proposal added; validation pending |
| G1 UX | authenticated current screenshots, task map, approved high-fidelity screens, interactive prototype, state/role/mobile/keyboard matrix, user UAT | blueprint exists; visual approval pending |
| G2 Platform | Application/Release/Record ADR, metadata schema, data ownership & relations, versioning/migration strategy, domain boundaries | partial; detailed contracts missing |
| G3 Runtime | existing block semantics, event/condition limits, idempotency, concurrency, compatibility; ADR for future timers/branching | existing docs; extension spec deferred |
| G4 Access | OpenAPI route inventory, input/output schemas, scopes, SDK, registry CI validation, CLI/MCP threat model | design only; implementation pending |
| G5 AI | model gateway/provider policy, structured output contract, compiler integration, eval dataset, prompt injection tests, human review, quotas/cost | concept; implementation spec missing |
| G6 Security | threat model and trust boundaries, prioritized findings verified/fixed, scoped tokens, secret isolation, tenant tests, SAST/SCA, independent pentest and remediation | static audit only |
| G7 Compliance | legal/data classification and processing inventory, retention/delete/export, vendor agreements, signing method legal review, incident handling | missing; qualified review required |
| G8 Operations | staging/prod isolation, observability, SLO, backup restore evidence, DR, incident runbook, upgrade/rollback, capacity/load | partial; evidence missing |
| G9 Commercial | target interviews, pricing/unit economics, onboarding/migration, support policy/SLA, customer admin docs, pilot agreement | missing |
| G10 Release | three Golden Paths accepted, no open critical release blockers, exact SHA CI and security evidence, pilot feedback | not accepted |

## Mandatory artifacts before each new phase
Feature PRD with actor/problem/non-goals and measurable acceptance; screen specification with every state and permissions; API/data/state transition contracts; threat/impact analysis; migration/compatibility; test plan; rollout and rollback; owner approval. Do not require the entire future product to be designed before starting an isolated P0 refactor. Do require the relevant phase gate before implementation/exposure.
 
## Proposed sequencing
1. Finish frontend foundation gates and security P0 in separate PRs.
2. Current UX capture, approve shell and Golden Path high-fidelity prototype; progressively refactor forms/workflow without contract breakage.
3. Application metadata/Data Builder ADR and exact API contracts; deliver supported P0 apps.
4. Pilot acceptance, operational and legal review; only then expand SaaS exposure.
5. AI structured draft generation and eval; read-only SDK/CLI/MCP in parallel after access security. Draft writes later.
6. Commercial pilot, iterate using measured UX and support cost; expand CLM/other modules only after validated demand.

## Cost and business model worksheet to complete
Monthly cost = infrastructure + storage/backup + bandwidth + signature/identity provider fees + AI input/output usage + security tooling + support/implementation labor + overhead. Split fixed/variable costs; measure per tenant, active user and processed document. Gross margin = (revenue - direct cost)/revenue; break-even tenants = fixed costs / positive contribution per tenant. Include self-host support, upgrade burden, taxes and contract SLA cost separately. No fabricated prices or margins.
 
## Go/no-go policy
No broad public SaaS until verified tenant boundary, scoped credentials, secrets/egress, document processing and incident/restore controls are accepted. No external MCP until auth gates. No AI publication or automated signing in MVP. No certification/legal claim without qualified evidence. No production deploy based solely on CI PASS or mock fixtures. Record open blockers with owner, severity and test. Do not claim competitive superiority without comparable evidence.
