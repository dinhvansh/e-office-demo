# Workflow Runtime V2

## Model and lifecycle

- **Template:** `workflows` owns ordered `workflow_steps`; typed `workflow_step_assignments` describe user, manager, department, position or external-placeholder resolution. Template CRUD currently accepts sequential mode only.
- **Instance snapshot:** submission creates a numbered `workflow_instances` run for a document and copies step name/type/order/policy fields into `workflow_instance_steps`. Running state is independent of later template edits.
- **Participant:** assignments resolve at submission. Active users or external name/email/organization are snapshotted into `workflow_instance_participants`, retaining `source_assignment_id` for traceability.
- **Task:** one task per instance-step/participant is created. Only first-step tasks start active; later tasks are pending. Signing tasks hold the sign-request binding.
- **Assignment resolution:** `USER` resolves the configured active user; `MANAGER` resolves the submitter's manager; `DEPARTMENT` resolves its manager; `POSITION` resolves active users in that position; `EXTERNAL_PLACEHOLDER` requires submitted external identity. Empty/invalid resolution fails submission.
- **Approval:** `document_approvals` binds one-to-one to its workflow task. Actor and tenant must match the active task/participant before completion or rejection.
- **Signing:** internal electronic, USB Token and external signer rows bind to the matching typed task. A runtime task—not UI or legacy status—defines method and eligibility.
- **Completion:** a completion marks the task, then completes a step only after all tasks in it complete. It activates the next ordered step or completes the instance. Signing-step activation is emitted through outbox; final artifact work is requested only at actual runtime completion.

## Invariants

- `completion_key` makes task completion idempotent; retries cannot advance a step twice.
- All runtime commands and participant/actor lookups are tenant scoped. Composite tenant-aware keys/indexes support the boundary; callers must still include tenant predicates.
- Network side effects never participate in the runtime transaction. Deduplicated outbox rows are committed atomically and delivered at least once.
- Document and sign-request statuses remain business lifecycle fields or projections. Runtime-bound execution never uses them as orchestration authority.

## Current capability and roadmap

Current policy is a linear, sequential flow with completion mode `ALL` and four types: `APPROVAL`, `INTERNAL_ELECTRONIC_SIGN`, `USB_TOKEN_SIGN`, `EXTERNAL_SIGN`. Runtime snapshots coexist with legacy `workflow_instances.status`, document statuses, sign-request/signer statuses, legacy assignment columns on steps, and legacy non-runtime sign requests for compatibility and history. Those fields remain supported where current services/tests use them, but must not supersede Runtime V2 for a bound execution.

Deferred policy includes parallel paths, conditional branching, any-one/min-N/quorum completion, delegation, escalation, dynamic reassignment and richer timeout/expiry behavior. Shipping one requires coordinated schema, API, runtime, migration/backfill, UI and PostgreSQL integration coverage.
