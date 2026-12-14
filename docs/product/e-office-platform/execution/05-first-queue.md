# 05 — First execution queue (as observed at f1f9f39c0cecd2be0d24381e0f9460851f50e3ae)
PR #3 is still draft, not merged. main baseline e3951f3. Previous full CI at 28e6e7a passed; latest run 49183362943 failed in Frontend Foundation Gate, prototype access/responsive test selector for Vai trò timed out. Request Picker 5/5 and prototype 2/3 passed, other builds/Authorization Matrix/Planning Contract/Docker E2E/Installation Smoke passed. See https://github.com/dinhvansh/e-office-demo/actions/runs/49183362943. Candidate fix in this change adds explicit accessible select labels; latest exact-SHA CI must pass. No test weakened.
 
| Sequence | Task | Deliverable | Gate / status |
|---|---|---|---|
| Q00 EX00 | fix prototype failure and review current PR | explicit select label, evidence, scope review | candidate only; exact SHA and owner approval pending |
| Q01 EX01 | dependency graph and transport inventory | actual callers and import graph, CSS/build/test consumers | after accepted base; read-only work may be separately approved |
| Q02 EX04 | reproduce P0 grant/tenant/token risks | isolated negative tests, route/guard trace | separate security PR, no broad bypass |
| Q03 EX02 | Form Builder C0-C2 | characterization tests and pure/leaf extraction | preserve payload; no layout redesign |
| Q04 EX02 | Workflow Studio D0-D2 | characterization and leaf extraction | preserve ordered block and assignment |
| Q05 EX06 | UX baseline & review | current authenticated screenshots + approved Golden Path | actual account/UAT required; no mock claim |
| Q06 EX05 | scoped secret/egress and worker safety | scoped security PR and sandbox negatives | connector stays disabled until gate |
| Q07 EX02 | remaining C3-C8/D3-D7 | small PRs and regression | dependencies accepted |
| Q08 EX07 | Workspace shell and request journey | approved UI with role-aware real sandbox tests | after UX and security gates |
| Q09 EX08/09 | supported business Core pilot | 3 Golden Paths where supported | hardware, integration and release gates |
 
This queue is a proposed start order, not an authorization to merge or launch any task without scope. EX01/EX04/EX06 can proceed concurrently after accepted baseline or explicit independent read-only approval. Each work item records its own readiness. No timeline promises; progress measured by accepted evidence.
