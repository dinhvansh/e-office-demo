# Wave 4 · EX09 · M4.03 · Mapping validation

Baseline 5556605117b7191cb6494094c28854abcdeeb473. The existing mapping compiler checks source paths, flag types and classifications before publication. Rendering reads own JSON fields only. Existing mapping hashes and pinned data are not rewritten. Review invalid historical mappings before enabling an integration. No new route, grant, secret, migration or external write.

Five compiler tests passed locally, including invalid metadata and inherited values. Schema-specific field existence and end-to-end publish acceptance remain separate.

## Release validation follow-up

Base 161aaf4. At preview and publish, check request paths against the selected schema and response references. Confirm the active, operator-bound tenant connection. A published mapping may only be reused with its original hash and publication metadata. Validate draft version ownership and lock inside the existing publication transaction. Failed checks must leave the current release and mapping untouched. No route, permission, schema, runtime, storage or external traffic changes. Exercise invalid sources, failed publication, retry and immutable reuse on isolated PostgreSQL.
