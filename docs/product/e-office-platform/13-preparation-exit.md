# 13 — Preparation exit gate and next work
Status: planning baseline expanded; NOT product-ready. All proposed artifacts require owner review; no implementation authorization beyond scoped existing draft PR.
| Gate | Current durable output | Still required |
|---|---|---|
| G0 Product | 153 tracked items, public evidence and three Golden Paths | interviews, competitor authorized trial, actual prioritization approval |
| G1 UX | 39 actual routes, UX concepts and access admin screen spec | current authenticated capture, high-fidelity prototype, UAT |
| G2 Platform | application/data ADR, structural manifest seed + example | compiler semantic contract, approved DB migration/benchmark, generic runtime adapter |
| G3 Runtime | current V2 docs and evolution plan | supported checkpoint completion; new runtime ADR only when needed |
| G4 Access | scope/registry and seed API contract | complete endpoint inventory/DTO parity, scoped credentials, SDK and adapter tests |
| G5 AI | Builder/Assistant architecture, threat/eval cases | model policy review, implementation, evaluation evidence |
| G6 Security | current findings, 23 role profiles, 50 negative test requirements | reproduce/fix, complete route authorization and independent security review |
| G7 Compliance | legal checklist | qualified legal/data review and provider contracts |
| G8 Ops | runbook requirements, existing backup docs | restore/DR, network, load/SLO and incident drills |
| G9 Commercial | pilot and cost worksheet | verified pricing and cost, customer support agreement, actual pilot |
| G10 Release | gates and test evidence requirements | exact SHA green, accepted scope, owner approval |
## Immediate next phase
1. Candidate browser fix passed 5/5 at 7206b93; verify latest exact SHA, inspect retained trace if regression, never bypass check. Review diff and owner acceptance of pilot.
2. Complete dependency and route guard inventories, baseline browser evidence; do not add large features into PR #3.
3. Open separate security PR for scoped credentials, secret/egress, grant ceiling and tenant negatives; keep ERP/external access disabled until gates.
4. Split Form Builder C0-C8 and Workflow D0-D7 through characterization tests. Approve high-fidelity Golden Path before redesign.
5. Review M5 ADR and process subject adapter, explicit migration/rollback, then M6/M7/M8. 
## Stop rule
Planning is sufficient for a scoped task only when PRD, source evidence, UX/state, API/data, policy, tests, rollout/rollback are present and approved for that task. Product-wide preparation is not "complete" merely because all work IDs have documents. Do not block safe M0 tasks waiting for M11 detail; future modules need phase-specific PRDs. Unverified real-world claims remain blockers. No background work promise, deployment or merge implied.

## Automated planning consistency
Run node scripts/validate-platform-plan.mjs from repo root. This checks register IDs/parents, exact permission catalog snapshot, disabled adapter seeds and sample references. Not full JSON Schema/OpenAPI validation, not proof of implementation or security.

## Expanded preparation artifacts
All 153 backlog IDs have draft work cards (actor, function, policy, acceptance); 286 static route registrations in 26 source files have inventory records. Physical data design, 24 target operations, threat model/QA, decision log and commercial workbook added. Prototype has 23 representative concepts; current authenticated screenshots and owner approval still pending. Existing route DTO/guard audit, migration rehearsal and runtime acceptance are not complete. Planning consistency gate checks feature and route inventories, not full contracts.
