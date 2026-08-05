# Database model map

This is an architectural index, not a copy of the Prisma schema.

| Model/group | Purpose | Tenant key | Main relations | Invariant | Migration risk |
| --- | --- | --- | --- | --- | --- |
| `tenants` | Isolation root | `id` | All tenant-owned domains | Tenant identity is stable | Very high: global blast radius |
| `users`, roles, departments, positions | Identity/RBAC/org assignment | `tenant_id` | Tenant, workflow assignments/participants | Actor and resolved org member belong to tenant | High: assignment/backfill ambiguity |
| `documents` | Document lifecycle and artifact pointer | `tenant_id` | versions, request, workflow instances | Tenant-scoped identity; revision history is not overwrite | High: storage/status compatibility |
| `document_versions` | Immutable file revisions/signature evidence | Via document | document, signer/request/session | Unique version number; hashes bind bytes | High: existing storage reconciliation |
| `sign_requests`, `signers`, fields | Signing business lifecycle | `tenant_id` on request; children via request | document, task, sessions | Method/task/order bindings cannot drift | High: legacy non-runtime rows |
| `workflows`, `workflow_steps` | Reusable template | `tenant_id` on workflow | assignments, instances | Step order unique per workflow | High: active templates and snapshots |
| `workflow_step_assignments` | Typed assignment source | `tenant_id` | template step and org/user target | Type has the matching target; tenant consistent | High: unclear legacy mapping must fail |
| `workflow_instances` | Numbered execution snapshot root | `tenant_id` | document, steps, participants, tasks | One active execution per document; run number unique | Very high: orchestration history |
| `workflow_instance_steps` | Immutable ordered step snapshot | `tenant_id` | instance, participants, tasks | Type/order/policy fixed for run | Very high: state-machine compatibility |
| `workflow_instance_participants` | Resolved actor snapshot | `tenant_id` | instance step, user/source assignment | Internal or external identity is complete | High: duplicates/null semantics |
| `workflow_tasks` | Actor action and execution state | `tenant_id` | participant, approval, sign request | One participant task per step; idempotent completion | Very high: authorization/orchestration |
| `document_approvals` | Approval business detail | Via document/instance; validate tenant through parent | task, participant/user | Runtime approval binds to one task | High: historical approvals retained |
| `usb_token_signing_sessions` | Agent protocol/import state | `tenant_id` | task, signer, field, version | Scoped token/source hash; one safe import result | Very high: evidence/idempotency |
| `outbox_events` | Durable side-effect intent/retry | `tenant_id` where required | Aggregate ID/type | Dedup key + idempotent consumer | High: duplicate external effects |
| audit/notifications/webhooks/settings | Evidence and tenant services | `tenant_id` or tenant parent | User/document/webhook | Never cross tenant; audit is append-oriented | Medium-high |

Any new tenant-owned relation should use a tenant-aware foreign-key strategy or an explicit validated parent path. See [migration policy](migration-policy.md).
