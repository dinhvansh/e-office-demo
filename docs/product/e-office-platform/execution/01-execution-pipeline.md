# 01 — Execution pipeline and decision gates
Every feature goes through this lifecycle; no auto-merge, no auto-publish, no unattended production actions.

```mermaid
flowchart TD
 A[Pick eligible feature ID] --> B[Check repo and dependencies]
 B --> C{Ready and scoped?}
 C -->|No| X[BLOCKED: record missing evidence]
 C -->|Yes| D[Read rules and characterize baseline]
 D --> E[PRD UX API DB policy test impact map]
 E --> F{Material decision approved?}
 F -->|No| X
 F -->|Yes or not applicable| G[Create scoped branch and tests]
 G --> H[Implement smallest safe slice]
 H --> I[Local tests and review diff]
 I --> J{Checks pass?}
 J -->|No| K[Diagnose and fix root cause]
 K --> H
 J -->|Yes| L[Draft PR and exact SHA CI]
 L --> M{CI review and acceptance pass?}
 M -->|No| K
 M -->|Yes| N[Owner approves merge]
 N --> O[Staging and migration rehearsal if needed]
 O --> P{Release gate accepted?}
 P -->|No| X
 P -->|Yes| Q[Explicit release approval]
 Q --> R[Deploy exact approved artifact and smoke]
 R --> S{Health and business smoke pass?}
 S -->|No| T[Stop rollout and approved rollback]
 S -->|Yes| U[Record evidence and close]
```

## Status definitions
BACKLOG: known scope; READY: dependencies accepted and explicit scope, contract and tests reviewed; IN_PROGRESS: bounded branch with owner; BLOCKED: missing access/evidence/decision or failed gate; IN_REVIEW: draft/ready PR with exact-SHA evidence; ACCEPTED: reviewed implementation and all applicable acceptance criteria pass; RELEASED: separate release evidence and explicit deployment approval. A code commit or CI PASS alone is not acceptance. Never move status forward based on expectation. Reopen if regression.

## Gates and artifact outputs
| Gate | Input | Output / stop |
|---|---|---|
| E0 selection | feature/work package ID, predecessors | dependency evidence and allowed scope; unresolved -> BLOCKED |
| E1 discovery | branch/HEAD/upstream/dirty state, source, nested AGENTS | baseline SHA, affected files, existing tests, current UI evidence |
| E2 design | work card, actor/state, API/DB/tenant/field policy | impact map, exact acceptance and rollback; material ADR/UX change requires approval |
| E3 implementation | approved scope and characterization tests | small reversible diff, no unrelated cleanup; no weakening tests |
| E4 verification | candidate SHA and fixtures | lint/types/build, relevant unit/DB/browser/security/hardware tests; FAIL/NOT RUN -> not accepted |
| E5 review | PR and evidence | independent review where required; owner approval before merge |
| E6 staging | merged exact SHA artifact, compatible migration, secrets, sandbox | smoke and recovery evidence; owner release approval |
| E7 rollout | approved immutable image, backup, feature flag plan | bounded rollout, health/business smoke; rollback if failure |
| E8 closure | actual test/rollout results | update ledger, docs, changelog, known gaps and next eligible work |

If no local checkout, report remote-only status and use connector compare; never claim local clean/tests. Feature docs do not override current source. All production tenant data prohibited in fixtures. Separate behavior-preserving refactor from security, schema, UX or feature changes. No direct pushes to main, forced update, deployment or credentials without explicit authorization. Do not mark blocked work as completed; eligible independent work may proceed under approved scope.
