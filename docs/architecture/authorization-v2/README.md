# Authorization V2 — security & access control master specification
Status: TARGET DESIGN / REVIEW REQUIRED / NOT IMPLEMENTED.
Baseline 067842b77e6433f135448fbc7df20bc003a6cc83; main e3951f3. Owner decision required for material policy or schema changes. Current production permissions, endpoints and workflow behavior remain unchanged in this documentation PR.
This specification is mandatory input for each feature PRD, not permission to silently change current access. All new access surfaces (Web, REST, worker, CLI, MCP, AI, reporting, search, storage) need explicit policy and negative tests before activation.

## Read order
1. [Current evidence and gap register](01-current-audit.md)
2. [Policy architecture and decision semantics](02-policy-engine.md)
3. [Roles, permissions and scopes](03-role-permission-matrix.md)
4. [Data, records, fields and workflow](04-data-workflow-security.md)
5. [Administration UX and lifecycle](05-admin-ux.md)
6. [API, persistence and migration](06-contracts-migration.md)
7. [Cross-channel and module coverage](07-channel-module-coverage.md)
8. [Test matrix and delivery gates](08-verification.md)
9. [Existing permission catalog snapshot](current-permissions.json)
10. [Proposed role profiles](target-role-profiles.json)

## Relationship with product roadmap
M1 is the authorization foundation; M2-M11 inherit it. M5 dynamic records, M6 application designers, M7 AI and M8 external channels add their own resource-specific policies. Each of the 133 feature items and 20 Kyta gap packages needs a permission impact map before implementation. No new capability is accepted merely because a menu hides it.
No global super-admin business bypass in the target design. Existing tenant super_admin behavior is a compatibility risk to migrate and verify, not something to remove in an undocumented refactor.
