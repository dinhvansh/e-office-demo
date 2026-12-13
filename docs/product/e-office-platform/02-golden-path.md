# 02 — Golden Path product acceptance (proposed)
## GP-01 Payment Request
Use synthetic company and records, never production ERP or employer data. Roles requester, manager, Finance reviewer, CEO, tenant admin, outsider/other tenant. Example threshold > VND 100,000,000 adds CEO; actual rule customer-configured and validated before submit. Example amounts 15m, 100m, 100m+1, invalid negative/empty. No claim this exact real customer workflow exists.
1. Builder defines request schema, repeating line items, computed total, vendor reference, required attachments and workflow. Current Document Type/Release context retained until Application ADR.
2. Validate typed schema, conditional plan and release dependencies; preview with sample data; authorize publish and preserve old version.
3. Employee starts from a clear create entry, selects allowed published type, enters information, saves draft, sees validation and preview; no technical release jargon in employee target UI.
4. Server resolves conditional plan from locked snapshot; user reviews assigned route; submit activates Runtime V2 exactly once.
5. Manager and Finance act on current assigned tasks; CEO included only when resolved rule requires. UI does not infer authority. Reject/cancel/skip behavior follows existing domain rules.
6. If configured and required, generate official PDF and sign using supported explicit method with verified artifact. No claim of certified legal status.
7. ERP sandbox integration only with approved tenant-scoped connection, known mapping and idempotency/reconciliation. Unknown commit must not silently retry a non-idempotent write.
8. Requester tracks status; scoped report shows records, cycle time and bottleneck; audit links to actual server events.

## Acceptance matrix
| ID | Test | Pass criterion |
|---|---|---|
| GP-01-A | Builder create/validate/publish | no code changes for supported configuration; backend rejects malformed schema or missing dependency |
| GP-01-B | Employee valid request | server accepts correct payload, no duplicate record on double-click, persisted draft recoverable |
| GP-01-C | Boundary conditions | 100m and 100m+1 route per configured > rule; server authoritative |
| GP-01-D | Access | unauthorized actor/other tenant cannot list/read/write/approve/sign/export |
| GP-01-E | Concurrency | stale draft conflict explained; concurrent task completion follows Core policy |
| GP-01-F | Versioning | new release does not mutate prior running instance or artifact |
| GP-01-G | Artifact | preview/official distinguished, hashes verified, supported signing acceptance |
| GP-01-H | ERP | sandbox test, failure/retry/reconcile/unknown commit, no duplicate financial record |
| GP-01-I | UX | desktop/mobile/keyboard; users complete without instructions from developer; measure time/errors |
| GP-01-J | Audit | tenant/actor/operation/outcome recorded without secrets |
| GP-01-K | AI later | prompt creates draft metadata only, compiler validates, user approves publish, malicious content cannot elevate permissions |
| GP-01-L | CLI/MCP later | same scoped allowed operations, default deny, no direct DB or signing |

## GP-02 and GP-03
Travel Expense: dates, multiple expense rows, currency and totals, attachments, policy routing, Finance review. Purchase Request: item/vendor references, quantity, amount, budget threshold, approval and ERP sandbox handoff. Build from supported metadata, not a custom route per customer. Any missing general-purpose data capabilities require Application/Data Engine ADR; do not pretend current document-centric schema covers all.
Pass differentiation when three configured apps work without custom business code for agreed supported functionality. Record any unsupported capability rather than working around permissions or compiler.
