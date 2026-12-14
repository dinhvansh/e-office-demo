# 04 — Coding agent execution runbook
Use one session per scoped task; multiple agents may work on disjoint approved branches, never edit shared files concurrently without coordination. Agent cannot grant itself approval, commit/push/merge/deploy beyond explicit scope, alter security constraints or expand feature scope.

## Input contract
Feature ID + work package + user objective + accepted prerequisites + branch/baseline + allowed file/domain scope + reference docs/AGENTS + acceptance and non-goals. If no approved implementation scope, produce impact map/draft only. If blocked, report and select another explicitly eligible task within authorized scope.
## Standard prompt for Codex/Claude/developer
Read root and nested AGENTS; check git status/HEAD/upstream/divergence before edits. Resolve feature ID and work package graph. Inspect current source, tests, routes and UI evidence. Provide impact map with API/DB/tenant/state/signature/outbox/UX and rollback. Preserve existing contracts unless separate approved ADR. Add characterization/negative tests, implement smallest slice, run required gates, inspect diff, update docs and execution record. Report actual SHA, commands, PASS/FAIL/NOT RUN, artifacts, blockers, scope decisions and next eligible work. No weakening tests, fake evidence, hidden schema changes, real credentials, unrelated cleanup, automatic merge/deploy. Stop at required owner review.
## Git and PR protocol
- Check local working tree and fetch upstream only when actual local checkout available. Connector-only: compare main and branch remote SHA; note local status unavailable.
- Branch convention proposed: refactor/<id>-<slug>, security/<id>-<slug>, feat/<id>-<slug>, docs/<id>-<slug>; one concern. Branch off accepted base; do not build independent security PR on unmerged prototype unless deliberate dependency recorded.
- Commit small and reversible, preserve unrelated changes. PR title includes work package and feature IDs. Draft first; link exact sources, tests, risk, screenshots and rollback.
- If upstream moved: inspect divergence, conflict impact and retest exact new SHA; do not force push or auto-resolve security logic.
- CI fail: capture failing job/step/log/trace; reproduce, fix actual cause, rerun. Do not hide test or use stale green SHA. If environment missing, record blocker. No claim of success until result returns.
## Review ownership
Product owner approves scope/business rules and UX; architect approves material API/DB/runtime ADR; security reviewer approves auth/tenant/secret changes; QA verifies evidence; operator accepts staging/recovery; qualified legal/provider owner accepts regulated service. One human may hold multiple roles in small team, but sensitive maker/checker separation remains mandatory when configured. AI is not independent approval. 
