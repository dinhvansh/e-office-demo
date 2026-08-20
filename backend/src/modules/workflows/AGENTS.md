# Workflow module rules

- Workflow Runtime V2 (`workflow_instances`, instance steps, snapshotted participants and tasks) is the orchestration source of truth.
- An active, tenant-scoped runtime task determines whether an actor and action are valid. Do not authorize from document/sign-request status alone.
- Resolve template assignments at submission and snapshot participant identity/role into the instance. Later org/template edits must not silently rewrite a running instance.
- Approval details, signers, sign requests and USB sessions must bind to the applicable runtime task. Handler step type must match task step type.
- Task completion is idempotent through `completion_key`; repeat completion must return the completed task without advancing twice.
- Document and sign-request status are business lifecycle fields/projections. They may mirror runtime progress but must not orchestrate a Runtime V2 instance.
- Keep network side effects outside transactions. Write deduplicated outbox events in the same transaction as state changes; let the worker deliver them.
- Every read/write must be tenant scoped, including related actor, document, workflow, participant and sign-request lookups.
- Current execution policy: ordered blocks run sequentially; all steps in an active block run in parallel; block and participant policies support `ALL`, `ANY` and `MINIMUM_N` for four explicit step types. Losing branches become `SKIPPED`; after the final block, finalize runtime and enqueue artifact work where required.
- Deferred policy: free-form graphs, conditional routing, delegation, escalation, runtime reassignment, custom reject policy and richer deadline policy. Do not expose these as supported until schema, runtime, API and tests implement them together.
