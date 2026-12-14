# Execution handbook — E-Office Platform
Status: proposed operational plan, not approval to merge/deploy or change production behavior. Baseline f1f9f39c0cecd2be0d24381e0f9460851f50e3ae. This is the missing bridge from 153 requirements to actual delivery. Use master product roadmap for WHAT, this handbook for HOW and WHEN. Current AGENTS, domain invariants, security gates and explicit owner approvals remain authoritative. No broad rewrite or one giant feature PR.

## Read order
- [01 Execution pipeline](01-execution-pipeline.md)
- [02 Dependency-driven work packages](02-work-packages.md) and [machine-readable graph](work-packages.v1.json)
- [03 Technical runtime sequences](03-runtime-sequences.md)
- [04 Agent execution and handover](04-agent-runbook.md)
- [05 First implementation queue](05-first-queue.md)
- [06 Execution record template](06-execution-record.md)

153 feature IDs map once to 19 proposed work packages EX00–EX18 (EX00 is an approval checkpoint, not a feature). A work package is not one PR; split into bounded PRs. Cross-cutting/extension gates still apply to each feature. Do not assume an entire milestone is accepted from a single test. External blockers remain explicit.
